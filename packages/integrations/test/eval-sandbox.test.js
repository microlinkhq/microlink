import assert from 'node:assert/strict'
import { after, test } from 'node:test'

import { execFileSync, spawn } from 'node:child_process'
import { symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

import { CURSOR_CONFIG_PATH } from '../src/setup.js'
import { createEnvironment } from '../evals/environment.js'
import { NOT_FOUND, livePages, localPages, pagePathOf } from '../evals/pages.js'
import { createSandbox } from '../evals/sandbox.js'
import { SEEDED_CURSOR_CONFIG } from '../evals/seed.js'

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
  assert.deepEqual(
    environment
      .trace()
      .events.filter(({ type }) => type.startsWith('fetch'))
      .map(({ type, via }) => `${type} ${via}`),
    ['fetch curl', 'fetch-miss curl']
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
const isRunning = pattern => {
  try {
    execFileSync('pgrep', ['-f', pattern])
    return true
  } catch {
    return false
  }
}

test('stopping the eval also stops the command it is running', async () => {
  const marker = `sleep 31.${process.pid}`
  const script = `import { createSandbox } from ${JSON.stringify(
    SANDBOX_MODULE
  )}
const sandbox = createSandbox({ pages: {} })
sandbox.run(${JSON.stringify(`${marker}; echo late`)})
setTimeout(() => process.kill(process.pid, 'SIGTERM'), 500)`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: 'ignore'
  })
  const signal = await new Promise(resolve =>
    child.on('exit', (code, signal) => resolve(signal))
  )
  assert.equal(signal, 'SIGTERM')
  await new Promise(resolve => setTimeout(resolve, 200))
  assert.equal(isRunning(marker), false)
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
