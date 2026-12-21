import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { RECIPES } from 'microlink.io/recipes'

import { createMicrolinkServer } from '../src/index.js'
import { tools } from '../src/tools/index.js'
import { USER_AGENT, toAgentTag, withUsageHeaders } from '../src/usage.js'

const require = createRequire(import.meta.url)
const { version } = require('../package.json')

const API_TOOLS = [
  'amazon',
  'audio',
  'audios',
  'brand',
  'emails',
  'embed',
  'extract',
  'facebook',
  'function',
  'github',
  'html',
  'images',
  'instagram',
  'lighthouse',
  'linkedin',
  'links',
  'load_metrics',
  'logo',
  'markdown',
  'metadata',
  'pdf',
  'screenshot',
  'search',
  'seo',
  'spotify',
  'substack',
  'technologies',
  'text',
  'tiktok',
  'video',
  'videos',
  'x',
  'youtube'
]

function stubFetch (t, data = {}) {
  const originalFetch = globalThis.fetch
  const originalEnvKey = process.env.MICROLINK_API_KEY
  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnvKey === undefined) delete process.env.MICROLINK_API_KEY
    else process.env.MICROLINK_API_KEY = originalEnvKey
  })
  delete process.env.MICROLINK_API_KEY

  const requests = []
  globalThis.fetch = async (input, init) => {
    requests.push(input instanceof Request ? input : new Request(input, init))
    return new Response(JSON.stringify({ status: 'success', data }), {
      headers: { 'content-type': 'application/json; charset=utf-8' }
    })
  }
  return requests
}

async function connect (t, clientInfo) {
  const server = createMicrolinkServer()
  const client = new Client(clientInfo)
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ])
  t.after(() => client.close())
  return client
}

test('user agent names the MCP server and its version', () => {
  assert.equal(USER_AGENT, `microlink-mcp/${version}`)
})

test('agent tag slugs the MCP client name', () => {
  assert.equal(toAgentTag('claude-code'), 'claude-code')
  assert.equal(toAgentTag('Visual Studio Code'), 'visual-studio-code')
  assert.equal(toAgentTag('  Cursor (Nightly) '), 'cursor-nightly')
  assert.equal(toAgentTag('Zed — Préview'), 'zed-pr-view')
})

test('agent tag is absent when the client name gives nothing to tag', () => {
  for (const name of [undefined, null, 42, '', '   ', '—', '()']) {
    assert.equal(toAgentTag(name), undefined)
  }
})

test('agent tag is capped at 64 characters with no trailing hyphen', () => {
  const tag = toAgentTag(`${'a'.repeat(63)} b`)
  assert.equal(tag, 'a'.repeat(63))
  assert.equal(toAgentTag('x'.repeat(200)).length, 64)
})

test('usage headers replace caller headers of the same name in any case', () => {
  const headers = withUsageHeaders(
    {
      'User-Agent': 'spoofed',
      'X-Microlink-Tool': 'spoofed',
      'X-MICROLINK-AGENT': 'spoofed',
      'x-api-header-cookie': 'session=1'
    },
    { tool: 'screenshot', clientName: 'Cursor' }
  )
  assert.deepEqual(headers, {
    'x-api-header-cookie': 'session=1',
    'user-agent': USER_AGENT,
    'x-microlink-tool': 'screenshot',
    'x-microlink-agent': 'cursor'
  })
})

test('usage headers omit the agent when the client is unknown', () => {
  assert.deepEqual(withUsageHeaders(undefined, { tool: 'metadata' }), {
    'user-agent': USER_AGENT,
    'x-microlink-tool': 'metadata'
  })
})

test('a caller agent header is dropped even when the client is unknown', () => {
  assert.deepEqual(
    withUsageHeaders({ 'X-Microlink-Agent': 'forged' }, { tool: 'pdf' }),
    { 'user-agent': USER_AGENT, 'x-microlink-tool': 'pdf' }
  )
})

test('a tool call tags its API request with user agent, tool and agent', async t => {
  const requests = stubFetch(t, { title: 'Example' })
  const client = await connect(t, { name: 'Claude Code', version: '1.0.0' })

  const result = await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  assert.ok(!result.isError)
  assert.equal(requests.length, 1)
  const { headers } = requests[0]
  assert.equal(headers.get('user-agent'), USER_AGENT)
  assert.equal(headers.get('x-microlink-tool'), 'metadata')
  assert.equal(headers.get('x-microlink-agent'), 'claude-code')
})

const exampleArguments = ([site, actions]) => {
  const [[action, { input }]] = Object.entries(actions)
  return [site, { action, url: input.example }]
}

const API_TOOL_ARGUMENTS = {
  ...Object.fromEntries(Object.entries(RECIPES).map(exampleArguments)),
  search: { query: 'lotus elise' },
  function: { url: 'https://example.com', code: '() => 1' },
  extract: {
    url: 'https://example.com',
    data: { title: { selector: 'title' } }
  }
}

test('every API tool tags its request with its own name', async t => {
  const requests = stubFetch(t)
  process.env.MICROLINK_API_KEY = 'test-key'
  const client = await connect(t, { name: 'cursor', version: '1.0.0' })

  for (const tool of API_TOOLS) {
    const before = requests.length
    await client.callTool({
      name: `microlink_${tool}`,
      arguments: API_TOOL_ARGUMENTS[tool] ?? { url: 'https://example.com' }
    })
    const sent = requests.slice(before)
    assert.ok(sent.length > 0, `${tool} sent no request`)
    for (const { headers } of sent) {
      assert.equal(headers.get('user-agent'), USER_AGENT, tool)
      assert.equal(headers.get('x-microlink-tool'), tool, tool)
      assert.equal(headers.get('x-microlink-agent'), 'cursor', tool)
    }
  }
})

test('search requests carry the usage headers', async t => {
  const requests = stubFetch(t, { results: [] })
  process.env.MICROLINK_API_KEY = 'test-key'
  const client = await connect(t, { name: 'claude-ai', version: '1.0.0' })

  await client.callTool({
    name: 'microlink_search',
    arguments: { query: 'lotus elise' }
  })

  assert.equal(requests.length, 1)
  assert.equal(requests[0].headers.get('user-agent'), USER_AGENT)
  assert.equal(requests[0].headers.get('x-microlink-tool'), 'search')
  assert.equal(requests[0].headers.get('x-microlink-agent'), 'claude-ai')
})

test('usage headers never leak into the API query string', async t => {
  const requests = stubFetch(t, { title: 'Example' })
  const client = await connect(t, { name: 'cursor', version: '1.0.0' })

  await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  const query = new URL(requests[0].url).search
  assert.doesNotMatch(query, /user-agent|microlink-tool|microlink-agent/i)
  assert.doesNotMatch(query, /headers/)
})

test('README documents exactly the headers a tool call sends', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const section = readme.split('## Usage data')[1].split('\n## ')[0]
  const documented = [...section.matchAll(/^\| `([a-z-]+)` \|/gm)].map(
    ([, name]) => name
  )
  const sent = Object.keys(
    withUsageHeaders(undefined, { tool: 'metadata', clientName: 'cursor' })
  )
  assert.deepEqual(documented.sort(), sent.sort())
})

test('the API tags exactly these tools; a new one must be added to MCP_API_TOOLS in the api', () => {
  const names = []
  tools({ registerTool: name => names.push(name.replace(/^microlink_/, '')) })
  const offline = [
    'docs',
    'login',
    'list_plans',
    'create_checkout_session',
    'get_checkout_session'
  ]
  assert.deepEqual(
    names.filter(name => !offline.includes(name)).sort(),
    API_TOOLS
  )
})
