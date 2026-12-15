'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const jsonc = require('jsonc-parser')

const MCP_SERVER_NAME = 'microlink'
const MCP_SERVER_URL = 'https://mcp.microlink.io'

const sameUrl = (a, b) =>
  String(a).replace(/\/+$/, '') === String(b).replace(/\/+$/, '')

const quoteForCmd = arg =>
  `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`

const spawnArgs = (file, args, platform = process.platform) =>
  platform === 'win32'
    ? { file: quoteForCmd(file), args: args.map(quoteForCmd), shell: true }
    : { file, args, shell: false }

const exec = (file, args, { env, interactive, cwd } = {}) => {
  const spawn = spawnArgs(file, args)
  const result = spawnSync(spawn.file, spawn.args, {
    env,
    cwd,
    encoding: 'utf8',
    stdio: interactive ? 'inherit' : 'pipe',
    shell: spawn.shell
  })
  const stdout = result.stdout ?? ''
  return {
    code: result.status ?? 1,
    stdout,
    output: `${stdout}${result.stderr ?? ''}${result.error?.message ?? ''}`
  }
}

const readText = file => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw error
  }
}

const isObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const invalidConfig = file =>
  new Error(
    `${file} is not valid JSON. Fix it, then run \`microlink setup\` again.`
  )

const parseConfig = (file, text) => {
  if (text.trim() === '') return {}
  const errors = []
  const config = jsonc.parse(text, errors, { allowTrailingComma: true })
  if (errors.length > 0 || !isObject(config)) throw invalidConfig(file)
  return config
}

const readConfig = file => parseConfig(file, readText(file))

const describeServer = server =>
  server.url ||
  server.httpUrl ||
  (server.command ? 'a local command' : 'an entry without a URL')

const configuredUrl = (config, section) => {
  const server = config[section]?.[MCP_SERVER_NAME]
  return server ? describeServer(server) : null
}

const isDir = file => {
  try {
    return fs.statSync(file).isDirectory()
  } catch {
    return false
  }
}

const vscodePortableDir = ({ env, platform, codePath }) => {
  if (env.VSCODE_PORTABLE) return env.VSCODE_PORTABLE
  let binary
  try {
    binary = fs.realpathSync(codePath)
  } catch {
    return null
  }
  if (platform === 'darwin') {
    const app = path.resolve(binary, '..', '..', '..', '..', '..')
    return path.join(path.dirname(app), 'code-portable-data')
  }
  return path.join(path.resolve(binary, '..', '..'), 'data')
}

const vscodeUserDir = ({
  home,
  env,
  platform = process.platform,
  codePath
}) => {
  const portable = vscodePortableDir({ env, platform, codePath })
  if (portable && isDir(portable)) {
    return path.join(portable, 'user-data', 'User')
  }
  if (env.VSCODE_APPDATA) return path.join(env.VSCODE_APPDATA, 'Code', 'User')
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Code', 'User')
  }
  if (platform === 'win32') {
    return path.join(
      env.APPDATA || path.join(home, 'AppData', 'Roaming'),
      'Code',
      'User'
    )
  }
  return path.join(
    env.XDG_CONFIG_HOME || path.join(home, '.config'),
    'Code',
    'User'
  )
}

const inEmptyDir = fn => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'microlink-setup-'))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const geminiHome = ({ home, env }) => env.GEMINI_CLI_HOME || home

const claudeField = (stdout, name) =>
  stdout.match(new RegExp(`^\\s*${name}:[ \\t]*(\\S+)`, 'm'))?.[1]

const claudeEnv = env =>
  env.CLAUDE_CONFIG_DIR
    ? { ...env, CLAUDE_CONFIG_DIR: path.resolve(env.CLAUDE_CONFIG_DIR) }
    : env

const CLAUDE_CODE = {
  binary: 'claude',
  current: ({ run, env }) =>
    inEmptyDir(cwd => {
      const { code, stdout } = run('claude', ['mcp', 'get', MCP_SERVER_NAME], {
        cwd,
        env: claudeEnv(env)
      })
      if (code !== 0) return null
      return describeServer({
        url: claudeField(stdout, 'URL'),
        command: claudeField(stdout, 'Command')
      })
    }),
  add: ({ run, env }) =>
    run(
      'claude',
      [
        'mcp',
        'add',
        '--scope',
        'user',
        '--transport',
        'http',
        MCP_SERVER_NAME,
        MCP_SERVER_URL
      ],
      { env: claudeEnv(env) }
    ),
  remove: 'claude mcp remove microlink -s user',
  signIn: 'run /mcp in Claude Code, pick microlink and sign in'
}

const CODEX = {
  binary: 'codex',
  current: ({ run }) => {
    const { code, stdout } = run('codex', [
      'mcp',
      'get',
      MCP_SERVER_NAME,
      '--json'
    ])
    if (code !== 0) return null
    try {
      return describeServer(JSON.parse(stdout).transport)
    } catch {
      return 'a server setup cannot read'
    }
  },
  add: ({ run }) =>
    run('codex', ['mcp', 'add', MCP_SERVER_NAME, '--url', MCP_SERVER_URL], {
      interactive: true
    }),
  remove: 'codex mcp remove microlink',
  signIn: 'if the browser did not open, run codex mcp login microlink'
}

const GEMINI_CLI = {
  binary: 'gemini',
  current: context =>
    configuredUrl(
      readConfig(path.join(geminiHome(context), '.gemini', 'settings.json')),
      'mcpServers'
    ),
  add: ({ run }) =>
    run('gemini', [
      'mcp',
      'add',
      '--scope',
      'user',
      '--transport',
      'http',
      MCP_SERVER_NAME,
      MCP_SERVER_URL
    ]),
  remove: 'gemini mcp remove --scope user microlink',
  signIn: 'run /mcp auth microlink in Gemini CLI'
}

const VSCODE = {
  binary: 'code',
  current: context =>
    configuredUrl(
      readConfig(
        path.join(
          vscodeUserDir({ ...context, codePath: context.find('code') }),
          'mcp.json'
        )
      ),
      'servers'
    ),
  add: ({ run }) =>
    run('code', [
      '--add-mcp',
      JSON.stringify({
        name: MCP_SERVER_NAME,
        type: 'http',
        url: MCP_SERVER_URL
      })
    ]),
  remove: 'remove microlink from your VS Code user mcp.json',
  signIn: 'sign in when VS Code asks'
}

const cursorConfig = home => path.join(home, '.cursor', 'mcp.json')

const CURSOR = {
  current: ({ home }) =>
    configuredUrl(readConfig(cursorConfig(home)), 'mcpServers'),
  add: ({ home }) => {
    const file = cursorConfig(home)
    const text = readText(file)
    const servers = parseConfig(file, text).mcpServers
    if (servers !== undefined && !isObject(servers)) throw invalidConfig(file)
    const base = text.trim() === '' ? '{}\n' : text
    const edits = jsonc.modify(
      base,
      ['mcpServers', MCP_SERVER_NAME],
      { url: MCP_SERVER_URL },
      { formattingOptions: { insertSpaces: true, tabSize: 2 } }
    )
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, jsonc.applyEdits(base, edits))
    return { code: 0, output: '' }
  },
  remove: 'remove microlink from ~/.cursor/mcp.json',
  signIn: 'sign in when Cursor asks'
}

const MANUAL = `add ${MCP_SERVER_URL} as a remote MCP server`

const connectMcp = (mcp, { home, env, find, run }) => {
  if (!mcp) return { state: 'manual', note: MANUAL }
  if (mcp.binary && !find(mcp.binary)) {
    return {
      state: 'manual',
      note: `${mcp.binary} is not on PATH, so ${MANUAL}`
    }
  }
  const context = { home, env, find, run }
  const current = mcp.current(context)
  if (current && sameUrl(current, MCP_SERVER_URL)) {
    return { state: 'present', note: mcp.signIn }
  }
  if (current) {
    return {
      state: 'other',
      note: `microlink already points to ${current}, left as is. To switch, ${mcp.remove} and run \`microlink setup\` again`
    }
  }
  const { code, output } = mcp.add(context)
  if (code !== 0) {
    throw new Error(
      `Could not add the MCP server${output.trim() ? `: ${output.trim()}` : ''}`
    )
  }
  if (!sameUrl(mcp.current(context), MCP_SERVER_URL)) {
    throw new Error(
      'Could not add the MCP server: the agent reported success but did not save it'
    )
  }
  return { state: 'added', note: mcp.signIn }
}

module.exports = {
  MCP_SERVER_URL,
  CLAUDE_CODE,
  CODEX,
  CURSOR,
  GEMINI_CLI,
  VSCODE,
  connectMcp,
  exec,
  geminiHome,
  spawnArgs,
  vscodeUserDir
}
