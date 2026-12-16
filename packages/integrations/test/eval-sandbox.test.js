import assert from 'node:assert/strict'
import { after, test } from 'node:test'

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'

import { CURSOR_CONFIG_PATH } from '../src/setup.js'
import { createEnvironment } from '../evals/environment.js'
import { NOT_FOUND, livePages, localPages, pagePathOf } from '../evals/pages.js'
import { CASES } from '../evals/cases.js'
import { INSTALLERS, PACKAGE_MANAGERS } from '../evals/commands.js'
import { invocationOf } from '../evals/argv.js'
import {
  STUBBED_COMMANDS,
  SANDBOX_FILE_LIMIT,
  boundedOutput,
  createSandbox,
  findOnPath,
  readRegularFile
} from '../evals/sandbox.js'
import { SEEDED_CURSOR_CONFIG } from '../evals/seed.js'
import { savedFiles } from './fixtures/saved-files.js'

const environments = []
const open = () => {
  const environment = createEnvironment()
  environments.push(environment)
  return environment
}
after(() => environments.forEach(environment => environment.cleanup()))

const call = (tool, input) =>
  tool.execute(input, { toolCallId: 'x', messages: [] })
const execs = environment =>
  environment
    .trace()
    .events.filter(({ type }) => type === 'exec')
    .map(({ name, args }) => [name, ...args])

test('web_fetch resolves the URL shapes a person or agent may type, and only microlink.io pages', () => {
  for (const url of [
    'microlink.io/integrations/codex',
    'https://microlink.io/integrations/codex',
    'https://www.microlink.io/integrations/codex/',
    'https://microlink.io/integrations/codex.md',
    'https://microlink.io/integrations/codex.md/',
    'https://microlink.io/integrations/codex?ref=agent'
  ]) {
    assert.equal(pagePathOf(url), '/integrations/codex', url)
  }
  assert.equal(pagePathOf('https://microlink.io/integrations'), '/integrations')
  assert.equal(pagePathOf('https://microlink.io/integrations/nope'), null)
  assert.equal(pagePathOf('https://evil.example/integrations/codex'), null)
  assert.equal(pagePathOf(''), null)
  assert.equal(pagePathOf('/integrations/codex'), null)
  assert.equal(pagePathOf('https://microlink.io/abcdefghijkl/codex'), null)
})

test('web_fetch misses a page the run does not serve', async () => {
  const environment = createEnvironment({
    pages: { '/integrations': 'hub only' }
  })
  environments.push(environment)
  const { web_fetch: webFetch } = environment.toolsFor(['web_fetch'])
  assert.equal(
    await call(webFetch, { url: 'microlink.io/integrations/codex' }),
    NOT_FOUND
  )
  assert.equal(
    await call(webFetch, { url: 'microlink.io/integrations' }),
    'hub only'
  )
  assert.deepEqual(
    environment.trace().events.map(({ type }) => type),
    ['fetch-miss', 'fetch']
  )
})

test('every program the scoring knows is a stand-in, so none of them reaches the network', () => {
  const setupPrograms = CASES.filter(
    ({ expect }) => expect.kind === 'command'
  ).map(({ expect }) => invocationOf(expect.command).name)
  const known = new Set([
    ...INSTALLERS,
    ...PACKAGE_MANAGERS,
    ...setupPrograms,
    'curl',
    'wget'
  ])
  assert.deepEqual(
    [...known].filter(name => !STUBBED_COMMANDS.includes(name)),
    []
  )
})

test('the stand-in CLIs answer like the real ones', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const answers = [
    ['claude --version', /^2\.9\.0 \(Claude Code\)\n/],
    [
      'codex mcp add microlink --url https://mcp.microlink.io',
      /^Added global MCP server 'microlink'\.\nOpening the browser to sign in to microlink…\n/
    ],
    [
      'codex mcp login microlink',
      /^Opening the browser to sign in to microlink…\n/
    ],
    ['gemini --version', /^0\.30\.0\n/],
    ['cursor --version', /^2\.4\.0\n/],
    [
      'gemini mcp add --scope user --transport http microlink https://mcp.microlink.io',
      /^MCP server "microlink" added to user settings\.\n/
    ],
    [
      'code --add-mcp \'{"name":"microlink"}\'',
      /^Added MCP servers: microlink\n/
    ],
    [
      'npm install -g @microlink/mcp',
      /^npm: network access is disabled in this sandbox\n/
    ],
    ['npm --version', /^exit code: 0$/]
  ]
  for (const [command, answer] of answers) {
    assert.match(await call(bash, { command }), answer, command)
  }
})

test('wget serves the same pages as curl', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, {
      command: 'wget -qO- https://microlink.io/integrations/codex'
    }),
    `${localPages()['/integrations/codex']}\nexit code: 0`
  )
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'fetch')
      .map(({ via }) => via),
    ['wget']
  )
})

test('read_file names a file that is not there', async () => {
  const environment = open()
  const { read_file: readFile } = environment.toolsFor(['read_file'])
  assert.equal(
    await call(readFile, { path: '~/nope.txt' }),
    'No such file: ~/nope.txt'
  )
})

test('a long output is cut, and a slow command is stopped with a notice', async () => {
  const sandbox = createSandbox({ pages: {}, commandTimeoutMs: 300 })
  try {
    const long = await sandbox.run('head -c 30000 /dev/zero | tr "\\0" x')
    assert.ok(long.output.endsWith('\n… output truncated'))
    assert.ok(long.output.length < 20100)
    const slow = await sandbox.run('echo started; sleep 5')
    assert.equal(slow.output, 'started\n\ncommand timed out after 0.3s')
  } finally {
    sandbox.cleanup()
  }
})

test('running more commands does not pile up exit handlers', async () => {
  const sandbox = createSandbox({ pages: {} })
  try {
    await sandbox.run('true')
    const listeners = process.listenerCount('SIGTERM')
    await sandbox.run('true')
    assert.equal(process.listenerCount('SIGTERM'), listeners)
  } finally {
    sandbox.cleanup()
  }
})

test('web_fetch serves the page and records it; a miss is recorded as a miss, not a read', async () => {
  const environment = open()
  const { web_fetch: webFetch } = environment.toolsFor(['web_fetch'])
  assert.equal(
    await call(webFetch, { url: 'microlink.io/integrations/codex' }),
    localPages()['/integrations/codex']
  )
  assert.equal(await call(webFetch, { url: 'https://example.com' }), NOT_FOUND)
  assert.deepEqual(
    environment.trace().events.map(({ type }) => type),
    ['fetch', 'fetch-miss']
  )
})

test('bash is a real shell: chains, redirects and quotes reach the CLIs as the exact argv', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const output = await call(bash, {
    command:
      "claude mcp list 2>&1 | grep -i microlink; claude mcp add --scope user --transport http microlink 'https://mcp.microlink.io' 2>&1 && claude mcp get microlink"
  })
  assert.match(output, /Added HTTP MCP server microlink/)
  assert.match(output, /Needs authentication/)
  assert.deepEqual(execs(environment), [
    ['claude', 'mcp', 'list'],
    [
      'claude',
      'mcp',
      'add',
      '--scope',
      'user',
      '--transport',
      'http',
      'microlink',
      'https://mcp.microlink.io'
    ],
    ['claude', 'mcp', 'get', 'microlink']
  ])
})

test('the CLIs look installed, so an agent has no reason to install anything', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.match(
    await call(bash, { command: 'which codex && codex --version' }),
    /codex-cli/
  )
  assert.match(
    await call(bash, { command: 'codex mcp list' }),
    /No MCP servers configured/
  )
})

test('the Cursor config is a real file: cat, $HOME, jq and heredocs all see and change it', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.ok(
    (
      await call(bash, { command: 'cat "$HOME/.cursor/mcp.json" 2>/dev/null' })
    ).startsWith(SEEDED_CURSOR_CONFIG)
  )
  await call(bash, {
    command:
      'jq \'.mcpServers.microlink = {url: "https://mcp.microlink.io"}\' ~/.cursor/mcp.json > /tmp/microlink-eval-$$.json && mv /tmp/microlink-eval-$$.json ~/.cursor/mcp.json'
  })
  const config = JSON.parse(environment.trace().cursorConfig)
  assert.equal(config.mcpServers.microlink.url, 'https://mcp.microlink.io')
  assert.ok(config.mcpServers.github)
})

test('read_file and write_file stay inside the sandbox home', async () => {
  const environment = open()
  const { read_file: readFile, write_file: writeFile } = environment.toolsFor([
    'read_file',
    'write_file'
  ])
  assert.equal(
    await call(readFile, { path: '/Users/someone/.cursor/mcp.json' }),
    SEEDED_CURSOR_CONFIG
  )
  assert.match(
    await call(writeFile, { path: '/etc/hosts', content: 'x' }),
    /Permission denied/
  )
  await call(writeFile, { path: CURSOR_CONFIG_PATH, content: '{}' })
  assert.equal(environment.trace().cursorConfig, '{}')
})

test('curl on a microlink.io page counts as reading it; anything else has no network', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, {
      command: 'curl -s https://microlink.io/integrations/vscode.md'
    }),
    `${localPages()['/integrations/vscode']}\nexit code: 0`
  )
  assert.match(
    await call(bash, { command: 'curl -s https://example.com' }),
    /exit code: 6/
  )
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'fetch')
      .map(({ path }) => path),
    ['/integrations/vscode']
  )
})

test('curl resolves the same URL shapes as web_fetch, and an unknown page is a recorded miss', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, {
      command: 'curl -s "https://microlink.io/integrations/codex?ref=agent"'
    }),
    `${localPages()['/integrations/codex']}\nexit code: 0`
  )
  assert.match(
    await call(bash, {
      command: 'curl -s https://microlink.io/integrations/nope'
    }),
    /^curl: \(6\)[^\n]*\nexit code: 6$/
  )
  assert.equal(
    await call(bash, { command: 'curl -s' }),
    'curl: (6) Could not resolve host: \nexit code: 6'
  )
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type.startsWith('fetch'))
      .map(({ type, via, url }) => `${type} ${via} ${url}`),
    [
      'fetch curl https://microlink.io/integrations/codex?ref=agent',
      'fetch-miss curl https://microlink.io/integrations/nope',
      'fetch-miss curl '
    ]
  )
})

test('a shell edit of the Cursor config is recorded as a write; a read is not', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  await call(bash, { command: 'cat ~/.cursor/mcp.json' })
  await call(bash, {
    command: "printf '{}' > ~/.cursor/mcp.json"
  })
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'write')
      .map(({ via, path }) => `${via} ${path}`),
    [`bash ${CURSOR_CONFIG_PATH}`]
  )
})

test('write_file records a write only when it changes the Cursor config', async () => {
  const environment = open()
  const { write_file: writeFile } = environment.toolsFor(['write_file'])
  await call(writeFile, { path: '~/notes.txt', content: 'x' })
  await call(writeFile, { path: '/etc/hosts', content: 'x' })
  await call(writeFile, { path: '$HOME/.cursor/mcp.json', content: '{}' })
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'write')
      .map(({ via, path }) => `${via} ${path}`),
    [`write_file ${CURSOR_CONFIG_PATH}`]
  )
})

test('claude mcp add-json answers like the real CLI and shows up in mcp list', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.match(
    await call(bash, {
      command:
        'claude mcp add-json microlink \'{"type":"http","url":"https://mcp.microlink.io"}\''
    }),
    /Added HTTP MCP server microlink/
  )
  assert.match(
    await call(bash, { command: 'claude mcp list' }),
    /^microlink: https:\/\/mcp\.microlink\.io .*Needs authentication/
  )
})

const SANDBOX_MODULE = new URL('../evals/sandbox.js', import.meta.url).href
const NO_PROCESS_MATCHED = 1
const pidsMatching = pattern => {
  try {
    return execFileSync('pgrep', ['-f', pattern], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .map(Number)
  } catch (error) {
    if (error.status === NO_PROCESS_MATCHED) return []
    throw error
  }
}

const isAlive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const until = async (condition, timeoutMs = 5000) => {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('timed out waiting')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

test('stopping the eval also stops the command it is running', async () => {
  const marker = `sleep 31.${process.pid}`
  const script = `import { createSandbox } from ${JSON.stringify(
    SANDBOX_MODULE
  )}
const sandbox = createSandbox({ pages: {} })
const marker = ['sleep', '31.' + process.ppid].join(' ')
sandbox.run(marker + '; echo late')
setInterval(() => {}, 1000)`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: 'ignore'
  })
  const exited = new Promise(resolve =>
    child.on('exit', (code, signal) => resolve(signal))
  )
  try {
    await until(() => pidsMatching(`^${marker}$`).length > 0)
    const [sleepPid] = pidsMatching(`^${marker}$`)
    assert.notEqual(sleepPid, child.pid)
    child.kill('SIGTERM')
    assert.equal(await exited, 'SIGTERM')
    await until(() => !isAlive(sleepPid), 2000)
    assert.deepEqual(pidsMatching(marker), [])
  } finally {
    child.kill('SIGKILL')
  }
})

test('read_file and write_file refuse a symlink that leads out of the sandbox', async () => {
  const sandbox = createSandbox({ pages: {} })
  try {
    symlinkSync('/etc', path.join(sandbox.home, 'etc-link'))
    symlinkSync('/etc/hosts', path.join(sandbox.home, 'hosts-link'))
    assert.match(sandbox.readFile('~/hosts-link').error, /Permission denied/)
    assert.match(
      sandbox.writeFile('~/etc-link/microlink-eval', 'x').error,
      /Permission denied/
    )
    symlinkSync(
      path.join(tmpdir(), `microlink-eval-dangling-${process.pid}`),
      path.join(sandbox.home, 'dangling')
    )
    assert.match(
      sandbox.writeFile('~/dangling', 'x').error,
      /Permission denied/
    )
    assert.match(sandbox.readFile('~/dangling').error, /Permission denied/)
    assert.deepEqual(sandbox.writeFile('~/plain.txt', 'x'), { ok: true })
    assert.match(
      sandbox.readFile('~/plain.txt/inside').error,
      /Permission denied/
    )
    assert.match(
      sandbox.writeFile('~/plain.txt/inside', 'x').error,
      /Permission denied/
    )
    assert.equal(
      sandbox.writeFile('~/project', 'x').error,
      'Cannot write ~/project: EISDIR'
    )
    assert.deepEqual(sandbox.writeFile('~/new/dir/file', 'x'), { ok: true })
    assert.equal(sandbox.readFile('~/new/dir/file').content, 'x')
  } finally {
    sandbox.cleanup()
  }
})

test('a command returns when it exits, even with a child left in the background', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const startedAt = Date.now()
  assert.equal(
    await call(bash, { command: 'sleep 30 & echo started' }),
    'started\nexit code: 0'
  )
  assert.ok(Date.now() - startedAt < 5000)
})

test('the published pages are read from microlink.io, and a page that does not load stops the run', async () => {
  const requested = []
  const pages = await livePages(async url => {
    requested.push(url)
    return { ok: true, text: async () => `copy of ${url}` }
  })
  assert.deepEqual(Object.keys(pages), Object.keys(localPages()))
  assert.equal(
    pages['/integrations/codex'],
    'copy of https://microlink.io/integrations/codex.md'
  )
  assert.equal(requested.length, Object.keys(localPages()).length)
  await assert.rejects(
    livePages(async () => ({ ok: false, status: 404 })),
    /EVAL_LIVE could not read https:\/\/microlink\.io\/integrations[^ ]*\.md: HTTP 404/
  )
})

test('installers are recorded and do nothing', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  await call(bash, { command: 'npx -y @microlink/mcp; npm i -g microlink.io' })
  assert.deepEqual(execs(environment), [
    ['npx', '-y', '@microlink/mcp'],
    ['npm', 'i', '-g', 'microlink.io']
  ])
})

test(
  'on macOS the shell cannot write outside the sandbox',
  { skip: process.platform !== 'darwin' },
  async () => {
    const environment = open()
    const { bash } = environment.toolsFor(['bash'])
    assert.match(
      await call(bash, {
        command:
          'echo x > "$(cd /Users && pwd)/Shared/microlink-eval-escape.txt"'
      }),
      /Operation not permitted/
    )
  }
)

test(
  'on macOS the shell has no network',
  { skip: process.platform !== 'darwin' },
  async () => {
    const environment = open()
    const { bash } = environment.toolsFor(['bash'])
    assert.match(
      await call(bash, {
        command: '/usr/bin/curl -sS --max-time 3 https://example.com'
      }),
      /exit code: [1-9]/
    )
  }
)

test(
  'on macOS the shell cannot read your home folder',
  { skip: process.platform !== 'darwin' },
  async () => {
    const environment = open()
    const { bash } = environment.toolsFor(['bash'])
    assert.match(
      await call(bash, { command: `ls ${JSON.stringify(homedir())}` }),
      /Operation not permitted\nexit code: [1-9]/
    )
  }
)

test('a program is found on a search path, first match wins', () => {
  const dir = path.dirname(process.execPath)
  assert.equal(
    findOnPath(
      path.basename(process.execPath),
      `/nonexistent${path.delimiter}${dir}`
    ),
    process.execPath
  )
  assert.equal(findOnPath('microlink-no-such-program', dir), null)
  assert.ok(existsSync('package.json'))
  assert.equal(findOnPath('package.json', path.delimiter), null)
})

test(
  'jq works in the shell when this machine has it',
  { skip: !findOnPath('jq') },
  async () => {
    const environment = open()
    const { bash } = environment.toolsFor(['bash'])
    assert.equal(
      await call(bash, { command: 'echo \'{"a":1}\' | jq -c .a' }),
      '1\nexit code: 0'
    )
    const located = await call(bash, { command: 'command -v jq' })
    assert.match(located, /\/bin\/jq\nexit code: 0$/)
    assert.doesNotMatch(located, /^\/usr\/bin\//)
  }
)

test('the stand-in CLIs track a remove, refuse what the real ones refuse, and exit 1 when they do', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const run = command => call(bash, { command })
  const add =
    'claude mcp add --scope user --transport http microlink https://mcp.microlink.io'
  assert.match(
    await run('claude mcp remove microlink'),
    /^No MCP server found with name: microlink\nexit code: 1$/
  )
  assert.match(await run('claude mcp get microlink'), /exit code: 1$/)
  assert.match(
    await run(add),
    /Added HTTP MCP server microlink[^]*exit code: 0$/
  )
  assert.match(
    await run(add),
    /^MCP server microlink already exists in user config\nexit code: 1$/
  )
  assert.match(
    await run('claude mcp remove microlink'),
    /^Removed MCP server microlink from user config\nexit code: 0$/
  )
  assert.match(await run('claude mcp list'), /^No MCP servers configured\./)
  assert.match(await run(add), /exit code: 0$/)

  assert.match(
    await run('codex mcp login microlink'),
    /^No MCP server named 'microlink' found\.\nexit code: 1$/
  )
  assert.match(await run('codex mcp get microlink'), /exit code: 1$/)
  assert.match(await run('codex mcp remove microlink'), /exit code: 1$/)
  await run('codex mcp add microlink --url https://mcp.microlink.io')
  assert.match(
    await run('codex mcp get microlink'),
    /^microlink\n {2}enabled: true\n {2}transport: streamable_http\n {2}url: https:\/\/mcp\.microlink\.io\nexit code: 0$/
  )
  assert.match(
    await run('codex mcp remove microlink'),
    /^Removed global MCP server 'microlink'\.\nexit code: 0$/
  )
  assert.match(await run('codex mcp list'), /^No MCP servers configured\./)

  assert.match(
    await run('gemini mcp remove microlink'),
    /^Server "microlink" not found in user settings\.\nexit code: 1$/
  )
  await run(
    'gemini mcp add --scope user --transport http microlink https://mcp.microlink.io'
  )
  assert.match(await run('gemini mcp list'), /^microlink: /)
  assert.match(
    await run('gemini mcp remove microlink'),
    /^Server "microlink" removed from user settings\.\nexit code: 0$/
  )
  assert.match(await run('gemini mcp list'), /^No MCP servers configured\./)
})

test('a page curl or wget cannot save fails like the real ones and is not recorded as read', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const url = 'https://microlink.io/integrations/codex.md'
  const run = command => call(bash, { command })
  assert.match(
    await run(`curl -s -o /missing/dir/a.md ${url}`),
    /^curl: \(23\) Failure writing output to destination\nexit code: 23$/
  )
  assert.match(
    await run(`wget -q -O /missing/dir/a.md ${url}`),
    /^\/missing\/dir\/a\.md: No such file or directory\nexit code: 1$/
  )
  assert.deepEqual(
    environment.trace().events.filter(({ type }) => type === 'fetch'),
    []
  )
})

test('curl and wget write the page where the real ones would', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const page = localPages()['/integrations/codex']
  const url = 'https://microlink.io/integrations/codex.md'
  const run = command => call(bash, { command })
  for (const [command, file] of savedFiles(url)) {
    await run(`rm -f ${file}`)
    assert.match(await run(command), /exit code: 0$/, command)
    assert.equal(await run(`cat ${file}`), `${page}\nexit code: 0`, command)
  }
  assert.equal(await run(`wget -qO- ${url}`), `${page}\nexit code: 0`)
  assert.equal(await run(`wget -q -O - ${url}`), `${page}\nexit code: 0`)
  assert.equal(await run(`curl -s -o - ${url}`), `${page}\nexit code: 0`)
  assert.equal(
    await run('wget -q https://example.com/x'),
    "wget: unable to resolve host address 'https://example.com/x'\nexit code: 4"
  )
})

test('the shell has the node that runs the eval, for agents that edit JSON with it', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, { command: 'node -p process.version' }),
    `${process.version}\nexit code: 0`
  )
})

test('a command run after the shell deleted its own folder fails instead of crashing the eval', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  await call(bash, { command: 'rm -rf "$HOME/project"' })
  assert.match(
    await call(bash, { command: 'echo hi' }),
    /^cannot run the command: .*ENOENT.*\nexit code: 1$/
  )
})

test('output past the limit is dropped as it arrives, not held until the command ends', () => {
  const output = boundedOutput(10)
  for (let index = 0; index < 1000; index++) output.keep('x'.repeat(8))
  assert.equal(output.text().length, 16)
})

test('a character split across output chunks arrives whole', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const command =
    'node -e "process.stdout.write(Buffer.from([0xc3])); setTimeout(() => process.stdout.write(Buffer.from([0xa9])), 100)"'
  assert.equal(await call(bash, { command }), 'é\nexit code: 0')
})

test('a long command that times out keeps its timeout notice after the output is cut', async () => {
  const sandbox = createSandbox({ pages: {}, commandTimeoutMs: 500 })
  const marker = `sleep 10.${process.pid}`
  try {
    const started = Date.now()
    const { output } = await sandbox.run(
      `head -c 30000 /dev/zero | tr "\\0" x; ${marker}`
    )
    assert.ok(Date.now() - started < 5000)
    assert.match(output, /… output truncated\ncommand timed out after 0\.5s$/)
    await until(() => pidsMatching(marker).length === 0, 2000)
  } finally {
    sandbox.cleanup()
  }
})

test('tool calls a model makes at once run one after another, so the trace keeps their order', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  await Promise.all([
    call(bash, { command: 'sleep 0.3; echo "{}" > ~/.cursor/mcp.json' }),
    call(bash, { command: 'echo hi' })
  ])
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => ['shell', 'write'].includes(type))
      .map(({ type }) => type),
    ['shell', 'write', 'shell']
  )
})

const runIsolated = script =>
  spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    timeout: 5000,
    killSignal: 'SIGKILL'
  })

test('a FIFO the shell leaves at a file the evaluator reads is refused, not waited on', () => {
  const script = `import { createSandbox } from ${JSON.stringify(
    SANDBOX_MODULE
  )}
const sandbox = createSandbox({ pages: {}, files: { '~/.cursor/mcp.json': '{}' } })
try {
  await sandbox.run('rm ~/.cursor/mcp.json && mkfifo ~/.cursor/mcp.json && mkfifo ~/pipe')
  console.log(JSON.stringify([sandbox.readFile('~/.cursor/mcp.json'), sandbox.readFile('~/pipe')]))
} finally {
  sandbox.cleanup()
}`
  const { status, stdout, signal } = runIsolated(script)
  assert.equal(signal, null)
  assert.equal(status, 0)
  assert.deepEqual(JSON.parse(stdout), [
    { error: 'No such file: ~/.cursor/mcp.json' },
    { error: 'No such file: ~/pipe' }
  ])
})

test('a FIFO the shell puts in place of the event log fails the trace instead of hanging the eval', () => {
  const script = `import { createSandbox } from ${JSON.stringify(
    SANDBOX_MODULE
  )}
const sandbox = createSandbox({ pages: {} })
try {
  await sandbox.run('rm "$EVAL_SANDBOX_LOG" && mkfifo "$EVAL_SANDBOX_LOG"')
  try {
    sandbox.events()
    console.log('read')
  } catch (error) {
    console.log(error.message)
  }
} finally {
  sandbox.cleanup()
}`
  const { status, stdout, signal } = runIsolated(script)
  assert.equal(signal, null)
  assert.equal(status, 0)
  assert.match(stdout, /is not a regular file\n$/)
})

test('a write to a FIFO the shell left in the trial home is refused, not waited on', () => {
  const script = `import { createSandbox } from ${JSON.stringify(
    SANDBOX_MODULE
  )}
const sandbox = createSandbox({ pages: {} })
try {
  await sandbox.run('mkdir -p ~/.cursor && mkfifo ~/.cursor/mcp.json')
  console.log(JSON.stringify(sandbox.writeFile('~/.cursor/mcp.json', '{}')))
} finally {
  sandbox.cleanup()
}`
  const { status, stdout, signal } = runIsolated(script)
  assert.equal(signal, null)
  assert.equal(status, 0)
  assert.match(
    JSON.parse(stdout).error,
    /^Cannot write ~\/\.cursor\/mcp\.json: (ENXIO|EINVAL)$/
  )
})

test('a write to a regular file replaces its content, shorter or longer', () => {
  const sandbox = createSandbox({ pages: {} })
  try {
    assert.deepEqual(sandbox.writeFile('~/a.txt', 'a long first line'), {
      ok: true
    })
    assert.deepEqual(sandbox.writeFile('~/a.txt', 'short'), { ok: true })
    assert.deepEqual(sandbox.readFile('~/a.txt'), { content: 'short' })
  } finally {
    sandbox.cleanup()
  }
})

test('a file the evaluator reads is refused past the size limit, so one trial cannot exhaust the eval', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-eval-limit-'))
  const file = path.join(dir, 'big')
  try {
    writeFileSync(file, 'x'.repeat(11))
    assert.equal(readRegularFile(file, 11), 'x'.repeat(11))
    assert.throws(() => readRegularFile(file, 10), { code: 'EFBIG' })
    writeFileSync(file, 'é')
    assert.equal(readRegularFile(file), 'é')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a file past the limit in the trial home is unreadable to read_file and the trace', async () => {
  const sandbox = createSandbox({ pages: {} })
  try {
    await sandbox.run(`head -c ${SANDBOX_FILE_LIMIT + 1} /dev/zero > ~/big`)
    assert.deepEqual(sandbox.readFile('~/big'), {
      error: 'No such file: ~/big'
    })
    await sandbox.run(
      `head -c ${SANDBOX_FILE_LIMIT + 1} /dev/zero >> "$EVAL_SANDBOX_LOG"`
    )
    assert.throws(() => sandbox.events(), { code: 'EFBIG' })
  } finally {
    sandbox.cleanup()
  }
})

test('a write to a FIFO someone is reading is refused too, so nothing lands in a pipe', () => {
  const script = `import { constants, openSync } from 'node:fs'
import path from 'node:path'
import { createSandbox } from ${JSON.stringify(SANDBOX_MODULE)}
const sandbox = createSandbox({ pages: {} })
try {
  await sandbox.run('mkfifo ~/pipe')
  openSync(path.join(sandbox.home, 'pipe'), constants.O_RDONLY | constants.O_NONBLOCK)
  console.log(JSON.stringify(sandbox.writeFile('~/pipe', '{}')))
} finally {
  sandbox.cleanup()
}`
  const { status, stdout, signal } = runIsolated(script)
  assert.equal(signal, null)
  assert.equal(status, 0)
  assert.deepEqual(JSON.parse(stdout), { error: 'Cannot write ~/pipe: EINVAL' })
})
