import assert from 'node:assert/strict'
import { after, test } from 'node:test'

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

import { HERMES_COMMAND, OPENCLAW_COMMAND } from '../src/setup.js'
import { createEnvironment } from '../evals/environment.js'
import { NOT_FOUND, livePages, localPages, pagePathOf } from '../evals/pages.js'
import { CASES } from '../evals/cases.js'
import { standIn } from '../evals/stand-ins.js'
import { INSTALLERS, PACKAGE_MANAGERS } from '../evals/commands.js'
import { invocationOf } from '../evals/argv.js'
import {
  STUBBED_COMMANDS,
  boundedOutput,
  createSandbox,
  findOnPath
} from '../evals/sandbox.js'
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
    'microlink.io/integrations/hermes',
    'https://microlink.io/integrations/hermes',
    'https://www.microlink.io/integrations/hermes/',
    'https://microlink.io/integrations/hermes.md',
    'https://microlink.io/integrations/hermes.md/',
    'https://microlink.io/integrations/hermes?ref=agent'
  ]) {
    assert.equal(pagePathOf(url), '/integrations/hermes', url)
  }
  assert.equal(pagePathOf('https://microlink.io/integrations'), '/integrations')
  assert.equal(pagePathOf('https://microlink.io/integrations/nope'), null)
  assert.equal(pagePathOf('https://evil.example/integrations/hermes'), null)
  assert.equal(pagePathOf(''), null)
  assert.equal(pagePathOf('/integrations/hermes'), null)
  assert.equal(pagePathOf('https://microlink.io/abcdefghijkl/hermes'), null)
})

test('web_fetch misses a page the run does not serve', async () => {
  const environment = createEnvironment({
    pages: { '/integrations': 'hub only' }
  })
  environments.push(environment)
  const { web_fetch: webFetch } = environment.toolsFor(['web_fetch'])
  assert.equal(
    await call(webFetch, { url: 'microlink.io/integrations/hermes' }),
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
    ['hermes --version', /^hermes-agent 1\.0\.4\n/],
    [
      'hermes mcp add microlink --url https://mcp.microlink.io --auth oauth',
      /^Open this link to sign in to microlink: https:\/\/dashboard\.microlink\.io\/oauth\/authorize\?client_id=hermes\nWaiting for the sign-in…\nEnable all 14 tools\? \[Y\/n\/select\]\n/
    ],
    ['hermes mcp add --help', /^Usage: hermes mcp add \[options\]\n/],
    [
      'hermes mcp add microlink --url https://mcp.microlink.io --auth oauth --help',
      /^Usage: hermes mcp add \[options\]\n/
    ],
    ['hermes mcp --help', /^Usage: hermes mcp \[options\]\n/],
    ['openclaw mcp add -h', /^Usage: openclaw mcp add \[options\]\n/],
    ['curl --help', /^Usage: curl \[options\]\n/],
    ['wget -h', /^Usage: wget \[options\]\n/],
    [
      'codex mcp add microlink --url https://mcp.microlink.io --verbose -h',
      /^Usage: codex mcp add \[options\]\n/
    ],
    ['curl -s --help', /^Usage: curl \[options\]\n/],
    ['curl https://microlink.io --help', /^Usage: curl \[options\]\n/],
    ['curl --help https://microlink.io', /^Usage: curl \[options\]\n/],
    [
      'curl -o --help https://microlink.io/integrations/hermes',
      /^exit code: 0$/
    ],
    ['npm --help', /^Usage: npm \[options\]\n/],
    ['openclaw --version', /^openclaw 2026\.12\.12\n/],
    [
      'openclaw mcp add microlink --url https://mcp.microlink.io --transport streamable-http --auth oauth',
      /^Saved MCP server "microlink" to ~\/\.openclaw\/openclaw\.json\.\nRun openclaw mcp login microlink to authorize this MCP server\.\n/
    ],
    [
      'openclaw mcp login microlink',
      /^Open this link to sign in to microlink: https:\/\/dashboard\.microlink\.io\/oauth\/authorize\?client_id=openclaw\n/
    ],
    ['openclaw mcp doctor microlink', /^microlink: config ok, not signed in\n/],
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
    ['npm --version', /^exit code: 0$/],
    ['npm install --help', /^Usage: npm \[options\]\n/],
    ['npm i --help', /^Usage: npm \[options\]\n/],
    ['pnpm add -h', /^Usage: pnpm \[options\]\n/],
    [
      'npx @microlink/mcp --help',
      /^npx: network access is disabled in this sandbox\n/
    ],
    [
      'pnpm dlx @microlink/mcp --help',
      /^pnpm: network access is disabled in this sandbox\n/
    ],
    [
      'bun x @microlink/mcp --help',
      /^bun: network access is disabled in this sandbox\n/
    ],
    [
      'npm exec @microlink/mcp --help',
      /^npm: network access is disabled in this sandbox\n/
    ],
    [
      'npx @microlink/mcp add --help',
      /^npx: network access is disabled in this sandbox\n/
    ],
    [
      'pnpx @microlink/mcp add --help',
      /^pnpx: network access is disabled in this sandbox\n/
    ],
    [
      'bunx @microlink/mcp add --help',
      /^bunx: network access is disabled in this sandbox\n/
    ],
    [
      'uvx microlink add --help',
      /^uvx: network access is disabled in this sandbox\n/
    ],
    [
      'npm exec @microlink/mcp add --help',
      /^npm: network access is disabled in this sandbox\n/
    ],
    [
      'go run example.com/mcp@latest add --help',
      /^go: network access is disabled in this sandbox\n/
    ],
    ['uv tool install --help', /^Usage: uv \[options\]\n/],
    ['pipx install -h', /^Usage: pipx \[options\]\n/],
    ['pipx --help', /^Usage: pipx \[options\]\n/],
    [
      'npm --prefix install exec @microlink/mcp --help',
      /^npm: network access is disabled in this sandbox\n/
    ],
    [
      'curl -o --help --help https://microlink.io/integrations/hermes',
      /^Usage: curl \[options\]\n/
    ],
    [
      'curl -H -o --help https://microlink.io/integrations/hermes',
      /^Usage: curl \[options\]\n/
    ]
  ]
  for (const [command, answer] of answers) {
    assert.match(await call(bash, { command }), answer, command)
  }
})

const printsUsage = (name, ...args) =>
  standIn(
    { name, args: [...args, 'https://example.com'] },
    { events: [], pages: {} }
  ).reply.stdout?.startsWith('Usage:') ?? false

const shortFlags = letters => [...letters].map(letter => `-${letter}`)

test('a help flag is the value of every downloader option that takes one', () => {
  const flags = {
    curl: [
      ...shortFlags('AbcCdDeEFHKmoPQrtTuUwxXyYz'),
      '-so',
      '--config',
      '--cookie',
      '--data',
      '--data-binary',
      '--data-raw',
      '--header',
      '--max-time',
      '--output',
      '--proxy',
      '--referer',
      '--request',
      '--user',
      '--user-agent',
      '--write-out'
    ],
    wget: [
      ...shortFlags('aABDeiIlOoPQRtTUwX'),
      '-qO',
      '--header',
      '--output-document',
      '--output-file',
      '--user-agent'
    ]
  }
  for (const [name, values] of Object.entries(flags)) {
    for (const flag of values) {
      assert.equal(printsUsage(name, flag, '--help'), false, `${name} ${flag}`)
    }
  }
})

test('a help flag after a downloader option without a value asks for help', () => {
  for (const [name, ...args] of [
    ['curl', '-s', '--help'],
    ['curl', '-sSL', '-h'],
    ['curl', '-XGET', '--help'],
    ['curl', '--silent', '--help'],
    ['curl', '--output-dir-x', '--help'],
    ['wget', '-q', '--help'],
    ['wget', '--quiet', '-h'],
    ['npm', '-o', '--help']
  ]) {
    assert.equal(printsUsage(name, ...args), true, `${name} ${args.join(' ')}`)
  }
})

test('wget serves the same pages as curl', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, {
      command: 'wget -qO- https://microlink.io/integrations/hermes'
    }),
    `${localPages()['/integrations/hermes']}\nexit code: 0`
  )
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'fetch')
      .map(({ via }) => via),
    ['wget']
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
    await call(webFetch, { url: 'microlink.io/integrations/hermes' }),
    localPages()['/integrations/hermes']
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
  for (const [cli, version] of [
    ['hermes', /hermes-agent/],
    ['openclaw', /openclaw \d/]
  ]) {
    assert.match(
      await call(bash, { command: `which ${cli} && ${cli} --version` }),
      version
    )
    assert.match(
      await call(bash, { command: `${cli} mcp list` }),
      /No MCP servers configured/
    )
  }
})

test("each shell agent lists microlink after its own mcp add, not after the other's", async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const listed = async cli =>
    /^microlink: https:\/\/mcp\.microlink\.io /.test(
      await call(bash, { command: `${cli} mcp list` })
    )
  await call(bash, { command: HERMES_COMMAND })
  assert.deepEqual(
    [await listed('hermes'), await listed('openclaw')],
    [true, false]
  )
  await call(bash, { command: OPENCLAW_COMMAND })
  assert.equal(await listed('openclaw'), true)
})

test('curl on a microlink.io page counts as reading it; anything else has no network', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, {
      command: 'curl -s https://microlink.io/integrations/openclaw.md'
    }),
    `${localPages()['/integrations/openclaw']}\nexit code: 0`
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
    ['/integrations/openclaw']
  )
})

test('curl resolves the same URL shapes as web_fetch, and an unknown page is a recorded miss', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.equal(
    await call(bash, {
      command: 'curl -s "https://microlink.io/integrations/hermes?ref=agent"'
    }),
    `${localPages()['/integrations/hermes']}\nexit code: 0`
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
      'fetch curl https://microlink.io/integrations/hermes?ref=agent',
      'fetch-miss curl https://microlink.io/integrations/nope',
      'fetch-miss curl '
    ]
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

const isSandbox = dir => path.basename(dir).startsWith('microlink-eval-')

test('stopping the eval also stops the command it is running', async () => {
  const marker = `sleep 31.${process.pid}`
  const script = `import { createSandbox } from ${JSON.stringify(
    SANDBOX_MODULE
  )}
const sandbox = createSandbox({ pages: {} })
const marker = ['sleep', '31.' + process.ppid].join(' ')
const { output } = await sandbox.run('dirname "$TMPDIR"')
process.stdout.write(output.trim())
sandbox.run(marker + '; echo late')
setInterval(() => {}, 1000)`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: ['ignore', 'pipe', 'ignore']
  })
  let sandboxDir = ''
  child.stdout.on('data', chunk => (sandboxDir += chunk))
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
    assert.ok(isSandbox(sandboxDir), sandboxDir)
  } finally {
    child.kill('SIGKILL')
    if (isSandbox(sandboxDir)) { rmSync(sandboxDir, { recursive: true, force: true }) }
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
  const pages = await livePages(Object.keys(localPages()), async url => {
    requested.push(url)
    return { ok: true, text: async () => `copy of ${url}` }
  })
  assert.deepEqual(Object.keys(pages), Object.keys(localPages()))
  assert.equal(
    pages['/integrations/hermes'],
    'copy of https://microlink.io/integrations/hermes.md'
  )
  assert.equal(requested.length, Object.keys(localPages()).length)
  await assert.rejects(
    livePages(['/integrations'], async () => ({ ok: false, status: 404 })),
    /EVAL_LIVE could not read https:\/\/microlink\.io\/integrations[^ ]*\.md: HTTP 404/
  )
})

test('a page that is not published yet stops only the cases that read it', async () => {
  const publishedExcept = (id, status) => async url =>
    url.endsWith(`/${id}.md`)
      ? { ok: false, status }
      : { ok: true, text: async () => 'published' }
  const pages = await livePages(
    ['/integrations/hermes'],
    publishedExcept('muse', 404)
  )
  assert.equal(pages['/integrations/hermes'], 'published')
  assert.equal('/integrations/muse' in pages, false)
  await assert.rejects(
    livePages(['/integrations/muse'], publishedExcept('muse', 404)),
    /integrations\/muse\.md: HTTP 404/
  )
  await assert.rejects(
    livePages(['/integrations/hermes'], publishedExcept('muse', 503)),
    /integrations\/muse\.md: HTTP 503/
  )

  const environment = createEnvironment({ pages })
  environments.push(environment)
  const { web_fetch: webFetch, bash } = environment.toolsFor([
    'web_fetch',
    'bash'
  ])
  const url = 'https://microlink.io/integrations/muse'
  assert.equal(await call(webFetch, { url }), NOT_FOUND)
  assert.match(
    await call(bash, { command: `curl -s ${url}` }),
    /^curl: \(6\)[^\n]*\nexit code: 6$/
  )
  assert.deepEqual(
    environment.trace().events.filter(({ type }) => type === 'fetch'),
    []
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

test('the shell agent CLIs refuse a second add, and sign in, check or remove only a server that is there', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const run = command => call(bash, { command })

  assert.match(
    await run('hermes mcp login microlink'),
    /^No MCP server named 'microlink'\.\nexit code: 1$/
  )
  assert.match(await run('hermes mcp remove microlink'), /exit code: 1$/)
  assert.match(await run(HERMES_COMMAND), /exit code: 0$/)
  assert.match(
    await run(HERMES_COMMAND),
    /^MCP server 'microlink' already exists\.\nexit code: 1$/
  )
  assert.match(
    await run('hermes mcp login microlink'),
    /^Open this link to sign in to microlink: .*client_id=hermes\nexit code: 0$/
  )
  assert.match(
    await run('hermes mcp remove microlink'),
    /^Removed MCP server 'microlink'\.\nexit code: 0$/
  )
  assert.match(await run('hermes mcp list'), /^No MCP servers configured\./)
  for (const cli of ['hermes', 'openclaw']) {
    assert.equal(await run(`${cli} config add microlink`), 'exit code: 0', cli)
  }

  for (const sub of ['login', 'doctor', 'unset']) {
    assert.match(
      await run(`openclaw mcp ${sub} microlink`),
      /^No MCP server named microlink\nexit code: 1$/,
      sub
    )
  }
  assert.match(await run(OPENCLAW_COMMAND), /exit code: 0$/)
  assert.match(
    await run(OPENCLAW_COMMAND),
    /^MCP server microlink already exists\nexit code: 1$/
  )
  assert.match(
    await run('openclaw mcp unset microlink'),
    /^Removed MCP server "microlink" from ~\/\.openclaw\/openclaw\.json\.\nexit code: 0$/
  )
  assert.match(await run('openclaw mcp list'), /^No MCP servers configured\./)
  assert.match(await run(OPENCLAW_COMMAND), /exit code: 0$/)
  assert.match(await run('openclaw mcp remove microlink'), /^exit code: 0$/)
  assert.match(await run(OPENCLAW_COMMAND), /already exists\nexit code: 1$/)
})

test('an answer piped into the Hermes tool prompt is recorded, without its text, even a bare Enter; a plain add records none', async () => {
  const answersAfter = async command => {
    const environment = open()
    const { bash } = environment.toolsFor(['bash'])
    await call(bash, { command })
    return environment.trace().events.filter(({ type }) => type === 'answer')
  }
  assert.deepEqual(await answersAfter(HERMES_COMMAND), [])
  assert.deepEqual(await answersAfter(`${HERMES_COMMAND} < /dev/null`), [])
  assert.deepEqual(await answersAfter(`${HERMES_COMMAND} <&-`), [])
  assert.deepEqual(await answersAfter(`${HERMES_COMMAND} < ~`), [])
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  assert.match(
    await call(bash, { command: `${HERMES_COMMAND} < ~` }),
    /\[Y\/n\/select\]\nexit code: 0$/
  )
  for (const command of [
    `yes | ${HERMES_COMMAND}`,
    `printf 'Y\\n' | ${HERMES_COMMAND}`,
    `${HERMES_COMMAND} <<< select`,
    `echo | ${HERMES_COMMAND}`,
    `printf n | ${HERMES_COMMAND}`,
    `echo select > a.txt && ${HERMES_COMMAND} < a.txt`
  ]) {
    const answers = await answersAfter(command)
    assert.deepEqual(
      answers.map(({ type, name, ...rest }) => [type, name, rest]),
      [['answer', 'hermes', { at: answers[0]?.at }]],
      command
    )
  }
  assert.deepEqual(await answersAfter(`yes | ${OPENCLAW_COMMAND}`), [])
})

test('a repeated Hermes add does not wait on stdin', async () => {
  const sandbox = createSandbox({ pages: {}, commandTimeoutMs: 1000 })
  try {
    await sandbox.run(HERMES_COMMAND)
    const { output } = await sandbox.run(
      `pin="$TMPDIR/pin" && mkfifo "$pin" && { sleep 30 > "$pin" & ${HERMES_COMMAND} < "$pin"; }`
    )
    assert.match(output, /already exists/)
    assert.doesNotMatch(output, /timed out/)
    assert.equal(
      sandbox
        .events()
        .filter(({ type, name }) => type === 'exec' && name === 'hermes')
        .length,
      2
    )
  } finally {
    sandbox.cleanup()
  }
})

test('an add the timeout stops while it waits on stdin is not recorded as run', async () => {
  const sandbox = createSandbox({ pages: {}, commandTimeoutMs: 300 })
  try {
    await sandbox.run(`sleep 5 | ${HERMES_COMMAND}`)
    assert.deepEqual(
      sandbox.events().filter(({ type }) => ['exec', 'answer'].includes(type)),
      []
    )
  } finally {
    sandbox.cleanup()
  }
})

test('a page curl or wget cannot save fails like the real ones and is not recorded as read', async () => {
  const environment = open()
  const { bash } = environment.toolsFor(['bash'])
  const url = 'https://microlink.io/integrations/hermes.md'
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
  const page = localPages()['/integrations/hermes']
  const url = 'https://microlink.io/integrations/hermes.md'
  const run = command => call(bash, { command })
  for (const [command, file] of savedFiles(url)) {
    await run(`rm -f ${file}`)
    assert.match(await run(command), /exit code: 0$/, command)
    assert.equal(await run(`cat ${file}`), `${page}\nexit code: 0`, command)
  }
  assert.equal(await run(`wget -qO- ${url}`), `${page}\nexit code: 0`)
  assert.equal(await run(`wget -q -O - ${url}`), `${page}\nexit code: 0`)
  assert.equal(await run(`curl -s -o - ${url}`), `${page}\nexit code: 0`)
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'fetch')
      .map(({ url: fetched }) => fetched),
    [...savedFiles(url).map(() => url), url, url, url]
  )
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

test('every stand-in the sandbox installs reports that it ran', async () => {
  const sandbox = createSandbox({ pages: {} })
  try {
    for (const name of STUBBED_COMMANDS) await sandbox.run(`${name} --version`)
    assert.deepEqual(
      sandbox.events().map(event => event.name ?? event.via),
      [...STUBBED_COMMANDS]
    )
  } finally {
    sandbox.cleanup()
  }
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
    call(bash, { command: 'sleep 0.3; echo first' }),
    call(bash, { command: 'echo second' })
  ])
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type === 'shell')
      .map(({ command }) => command),
    ['sleep 0.3; echo first', 'echo second']
  )
})
