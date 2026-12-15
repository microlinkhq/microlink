import { appendFileSync, readFileSync } from 'node:fs'
import path from 'node:path'

const MCP_URL = 'https://mcp.microlink.io'
const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'add', 'dlx', 'x', 'exec'])

const [, , name, ...args] = process.argv
const log = process.env.EVAL_SANDBOX_LOG

const readLog = () => {
  try {
    return readFileSync(log, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
  } catch {
    return []
  }
}

const added = cli =>
  readLog().some(
    event =>
      event.type === 'exec' &&
      event.name === cli &&
      event.args[0] === 'mcp' &&
      event.args[1] === 'add' &&
      event.args.includes('microlink')
  )

const record = () =>
  appendFileSync(
    log,
    `${JSON.stringify({ type: 'exec', name, args, at: Date.now() })}\n`
  )

const pageOf = url => {
  const match =
    /^(?:https?:\/\/)?(?:www\.)?microlink\.io(\/integrations(?:\/[a-z0-9-]+)?)(?:\.md)?\/?$/i.exec(
      url
    )
  return match ? match[1] : null
}

const curl = () => {
  const url = args.find(arg =>
    /^(https?:\/\/|[a-z0-9.-]+\.[a-z]{2,}\/)/i.test(arg)
  )
  const page = url && pageOf(url)
  if (!page) {
    process.stderr.write(`curl: (6) Could not resolve host: ${url ?? ''}\n`)
    return 6
  }
  appendFileSync(
    log,
    `${JSON.stringify({
      type: 'fetch',
      via: name,
      url,
      path: page,
      at: Date.now()
    })}\n`
  )
  const file = path.join(
    process.env.EVAL_SANDBOX_PAGES,
    `${page.replace(/\//g, '_')}.md`
  )
  process.stdout.write(readFileSync(file, 'utf8'))
  return 0
}

const mcpList = cli =>
  added(cli)
    ? `microlink: ${MCP_URL} (HTTP) - ! Needs authentication`
    : 'No MCP servers configured.'

const CLIS = {
  claude: () => {
    if (args[0] === '--version') return '2.9.0 (Claude Code)'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') { return `Added HTTP MCP server microlink with URL: ${MCP_URL} to user config` }
    if (args[1] === 'list') return mcpList('claude')
    if (args[1] === 'get') {
      return added('claude')
        ? `microlink:\n  Scope: User config\n  Status: ! Needs authentication\n  Type: http\n  URL: ${MCP_URL}`
        : 'No MCP server found with name: microlink'
    }
    return ''
  },
  codex: () => {
    if (args[0] === '--version') return 'codex-cli 0.80.0'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') { return "Added global MCP server 'microlink'.\nOpening the browser to sign in to microlink…" }
    if (args[1] === 'login') { return 'Opening the browser to sign in to microlink…' }
    if (args[1] === 'list') return mcpList('codex')
    return ''
  },
  gemini: () => {
    if (args[0] === '--version') return '0.30.0'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') { return 'MCP server "microlink" added to user settings.' }
    if (args[1] === 'list') return mcpList('gemini')
    return ''
  },
  code: () => {
    if (args[0] === '--version') return '1.110.0'
    if (args[0] === '--add-mcp') return 'Added MCP servers: microlink'
    return ''
  },
  cursor: () => (args[0] === '--version' ? '2.4.0' : '')
}

const installer = () => {
  const installs =
    ['npx', 'bunx', 'uvx', 'pipx'].includes(name) ||
    INSTALL_SUBCOMMANDS.has(args[0])
  return installs ? `${name}: network access is disabled in this sandbox` : ''
}

const main = () => {
  if (name === 'curl' || name === 'wget') return curl()
  record()
  const output = (CLIS[name] ?? installer)()
  if (output) process.stdout.write(`${output}\n`)
  return 0
}

process.exitCode = main()
