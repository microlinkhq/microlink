import assert from 'node:assert/strict'
import { after, test } from 'node:test'

import { CURSOR_CONFIG_PATH } from '../src/setup.js'
import {
  NOT_FOUND,
  SEEDED_CURSOR_CONFIG,
  createEnvironment,
  localPages,
  pagePathOf
} from '../evals/environment.js'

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
    'https://microlink.io/integrations/codex.md'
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
