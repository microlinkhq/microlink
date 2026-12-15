import test from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'

import { createMicrolinkServer, REMOTE_INSTRUCTIONS } from '../src/index.js'
import { USER_AGENT } from '../src/usage.js'
import { asErrorResult, MicrolinkError } from '../src/microlink-client.js'
import { configFile, writeSavedApiKey } from './saved-config.js'

const REMOTE_EXCLUDED_TOOLS = [
  'microlink_function',
  'microlink_login',
  'microlink_create_checkout_session',
  'microlink_get_checkout_session'
]

const REMOTE_OPTIONS = {
  exclude: REMOTE_EXCLUDED_TOOLS,
  apiKeyArgument: false,
  headerApiKey: false,
  hints: 'remote'
}

const LOCAL_ONLY_REFERENCES = /microlink_login|apiKey|checkout/i

const PRICING_URL = 'https://microlink.io/pricing'

const SITE_DEFENCE_BYPASS =
  /proxy|proxies|residential|antibot|anti-bot|captcha|cloudflare|bypass|evade|stealth|cookie|evaluate|microlink_function/i

const PAGE_INTERACTION_OPTIONS = [
  'click',
  'function',
  'headers',
  'modules',
  'proxy',
  'scripts',
  'scroll',
  'styles'
]

const UPGRADE_PROMPTS = /upgrade|#pricing|dashboard\.microlink\.io\/plans/i

const OAUTH_TOKEN = 'secret-oauth-token'

const MAX_TEXT_RESULT_LENGTH = 150_000

const API_TOOL_ARGUMENTS = {
  audio: { url: 'https://example.com' },
  audios: { url: 'https://example.com' },
  emails: { url: 'https://example.com' },
  embed: { url: 'https://example.com' },
  extract: {
    url: 'https://example.com',
    data: { title: { selector: 'title' } }
  },
  function: { url: 'https://example.com', code: '() => 1' },
  html: { url: 'https://example.com' },
  images: { url: 'https://example.com' },
  lighthouse: { url: 'https://example.com' },
  links: { url: 'https://example.com' },
  logo: { url: 'https://example.com' },
  markdown: { url: 'https://example.com' },
  metadata: { url: 'https://example.com' },
  pdf: { url: 'https://example.com' },
  screenshot: { url: 'https://example.com' },
  search: { query: 'lotus elise' },
  technologies: { url: 'https://example.com' },
  text: { url: 'https://example.com' },
  video: { url: 'https://example.com' },
  videos: { url: 'https://example.com' }
}

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  })

function isolateFromHost (t) {
  const originalFetch = globalThis.fetch
  const originalEnvKey = process.env.MICROLINK_API_KEY
  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnvKey === undefined) delete process.env.MICROLINK_API_KEY
    else process.env.MICROLINK_API_KEY = originalEnvKey
  })
  delete process.env.MICROLINK_API_KEY
}

function recordingFetch (respond = () => ({ status: 'success', data: {} })) {
  const requests = []
  const fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init)
    requests.push(request)
    const { httpStatus = 200, ...body } = respond(request)
    return jsonResponse(body, httpStatus)
  }
  return { requests, fetch }
}

function stubGlobalFetch (t, respond) {
  isolateFromHost(t)
  const recorder = recordingFetch(respond)
  globalThis.fetch = recorder.fetch
  return recorder.requests
}

function forbidGlobalFetch (t) {
  isolateFromHost(t)
  globalThis.fetch = async input => {
    throw new Error(`global fetch called for ${input?.url ?? input}`)
  }
}

async function connect (
  t,
  options = {},
  clientInfo = { name: 'test-client', version: '1.0.0' }
) {
  const server = createMicrolinkServer(options)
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

async function listTools (t, options) {
  const client = await connect(t, options)
  const { tools } = await client.listTools()
  return tools
}

async function callStatelessHttp (options, params, headers = {}) {
  const server = createMicrolinkServer(options)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true
  })
  await server.connect(transport)
  try {
    const response = await transport.handleRequest(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...headers
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params
        })
      })
    )
    const { result } = await response.json()
    return result
  } finally {
    await server.close()
  }
}

const allHeaderValues = request => [...request.headers.values()].join('\n')

test('fetch sends the API request with the usage headers', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch(() => ({
    status: 'success',
    data: { title: 'Example' }
  }))
  const client = await connect(
    t,
    { fetch },
    { name: 'Claude Code', version: '1.0.0' }
  )

  const result = await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  assert.ok(!result.isError)
  assert.deepEqual(result.structuredContent, { data: { title: 'Example' } })
  assert.equal(requests.length, 1)
  const [request] = requests
  assert.equal(new URL(request.url).origin, 'https://api.microlink.io')
  assert.equal(
    new URL(request.url).searchParams.get('url'),
    'https://example.com'
  )
  assert.equal(request.headers.get('user-agent'), USER_AGENT)
  assert.equal(request.headers.get('x-microlink-tool'), 'metadata')
  assert.equal(request.headers.get('x-microlink-agent'), 'claude-code')
  assert.doesNotMatch(request.url, /fetch/)
})

test('fetch sends every API request of every API tool, search included', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch(request =>
    new URL(request.url).searchParams.get('url').includes('microlink.google')
      ? { status: 'success', data: { results: [] } }
      : { status: 'success', data: {} }
  )
  const client = await connect(t, {
    ...REMOTE_OPTIONS,
    exclude: REMOTE_EXCLUDED_TOOLS.filter(
      name => name !== 'microlink_function'
    ),
    fetch,
    agent: 'cursor'
  })

  for (const [tool, args] of Object.entries(API_TOOL_ARGUMENTS)) {
    const before = requests.length
    const result = await client.callTool({
      name: `microlink_${tool}`,
      arguments: args
    })
    const sent = requests.slice(before)
    assert.ok(sent.length > 0, `${tool} sent no request through fetch`)
    assert.ok(
      !JSON.stringify(result).includes('global fetch called'),
      `${tool} used the global fetch`
    )
    for (const { headers } of sent) {
      assert.equal(headers.get('user-agent'), USER_AGENT, tool)
      assert.equal(headers.get('x-microlink-tool'), tool, tool)
      assert.equal(headers.get('x-microlink-agent'), 'cursor', tool)
    }
  }
})

test('without fetch, API requests use the global fetch as today', async t => {
  const requests = stubGlobalFetch(t, () => ({
    status: 'success',
    data: { title: 'Example' }
  }))
  const client = await connect(t)

  await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  assert.equal(requests.length, 1)
})

test('exclude leaves those tools unregistered and keeps the rest', async t => {
  const all = (await listTools(t)).map(({ name }) => name)
  const remote = (await listTools(t, { exclude: REMOTE_EXCLUDED_TOOLS })).map(
    ({ name }) => name
  )

  assert.equal(all.length, 25)
  for (const name of REMOTE_EXCLUDED_TOOLS) {
    assert.ok(all.includes(name), `${name} is registered by default`)
    assert.ok(!remote.includes(name), `${name} is excluded`)
  }
  assert.deepEqual(
    remote,
    all.filter(name => !REMOTE_EXCLUDED_TOOLS.includes(name))
  )
})

test('exclude refuses a tool name that does not exist', () => {
  assert.throws(() => createMicrolinkServer({ exclude: ['microlink_logn'] }), {
    name: 'TypeError',
    message: /microlink_logn/
  })
})

test('apiKeyArgument: false removes apiKey from every input schema', async t => {
  const byDefault = await listTools(t)
  const keyless = await listTools(t, { apiKeyArgument: false, hints: 'remote' })

  const withKey = byDefault.filter(
    ({ inputSchema }) => 'apiKey' in (inputSchema.properties ?? {})
  )
  assert.equal(withKey.length, 20)
  for (const { name, inputSchema } of keyless) {
    assert.ok(
      !('apiKey' in (inputSchema.properties ?? {})),
      `${name} still takes apiKey`
    )
  }
})

test('apiKeyArgument: false refuses an apiKey argument and keeps other checks', async t => {
  forbidGlobalFetch(t)
  const client = await connect(t, { apiKeyArgument: false, hints: 'remote' })

  const withKey = await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com', apiKey: 'smuggled' }
  })
  assert.equal(withKey.isError, true)
  assert.match(withKey.content[0].text, /apiKey/)

  const tocWithChunk = await client.callTool({
    name: 'microlink_markdown',
    arguments: { url: 'https://example.com', chunk: true, toc: true }
  })
  assert.equal(tocWithChunk.isError, true)
  assert.match(tocWithChunk.content[0].text, /toc/)

  const badOverlap = await client.callTool({
    name: 'microlink_markdown',
    arguments: {
      url: 'https://example.com',
      chunk: { tokens: 256, overlap: 129 }
    }
  })
  assert.equal(badOverlap.isError, true)
  assert.match(badOverlap.content[0].text, /overlap/)
})

test('headerApiKey: false keeps the MCP Authorization token away from the API', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch(() => ({
    status: 'success',
    data: { title: 'Example' }
  }))

  const result = await callStatelessHttp(
    { ...REMOTE_OPTIONS, fetch },
    { name: 'microlink_metadata', arguments: { url: 'https://example.com' } },
    { authorization: `Bearer ${OAUTH_TOKEN}`, 'x-api-key': OAUTH_TOKEN }
  )

  assert.equal(result.isError, false)
  assert.equal(requests.length, 1)
  const [request] = requests
  assert.equal(request.headers.get('x-api-key'), null)
  assert.ok(!allHeaderValues(request).includes(OAUTH_TOKEN))
  assert.ok(!request.url.includes(OAUTH_TOKEN))
  assert.equal(new URL(request.url).origin, 'https://api.microlink.io')
})

test('remote tools refuse a headers argument, so no cookie or credential reaches the target site', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { ...REMOTE_OPTIONS, fetch })

  const result = await client.callTool({
    name: 'microlink_metadata',
    arguments: {
      url: 'https://example.com',
      headers: { Cookie: 'session=1', Authorization: 'Bearer smuggled' }
    }
  })

  assert.equal(result.isError, true)
  assert.equal(requests.length, 0)
})

test('by default the MCP Authorization header is still the API key', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch(() => ({
    status: 'success',
    data: { title: 'Example' }
  }))

  await callStatelessHttp(
    { fetch },
    { name: 'microlink_metadata', arguments: { url: 'https://example.com' } },
    { authorization: 'Bearer header-key' }
  )

  assert.equal(requests[0].headers.get('x-api-key'), 'header-key')
  assert.equal(new URL(requests[0].url).origin, 'https://pro.microlink.io')
})

test('agent tags requests when the client name is unknown, as in stateless HTTP', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch()
  const call = {
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  }

  await callStatelessHttp({ fetch }, call)
  await callStatelessHttp({ fetch, agent: 'Claude.ai Connector' }, call)

  assert.equal(requests[0].headers.get('x-microlink-agent'), null)
  assert.equal(
    requests[1].headers.get('x-microlink-agent'),
    'claude-ai-connector'
  )
})

test('agent wins over the client name and follows the slug rules', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch()
  const call = {
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  }

  const named = await connect(
    t,
    { fetch, agent: 'ChatGPT' },
    { name: 'cursor', version: '1.0.0' }
  )
  await named.callTool(call)
  const long = await connect(t, { fetch, agent: `${'a'.repeat(63)} b` })
  await long.callTool(call)
  const empty = await connect(t, { fetch, agent: '—' })
  await empty.callTool(call)

  assert.equal(requests[0].headers.get('x-microlink-agent'), 'chatgpt')
  assert.equal(requests[1].headers.get('x-microlink-agent'), 'a'.repeat(63))
  assert.equal(requests[2].headers.get('x-microlink-agent'), null)
})

const API_ERRORS = {
  EPROXYNEEDED: {
    status: 400,
    body: {
      status: 'fail',
      code: 'EPROXYNEEDED',
      message: 'The request has been not processed. See the errors above.',
      data: { url: 'The URL uses antibot protection. Upgrade to a PRO plan.' }
    }
  },
  EINTEGRATION: {
    status: 400,
    body: {
      status: 'fail',
      code: 'EINTEGRATION',
      message: 'This feature requires a PRO plan.'
    }
  },
  EAUTH: {
    status: 403,
    body: { status: 'fail', code: 'EAUTH', message: 'Invalid API key.' }
  },
  QUOTA: {
    status: 429,
    body: {
      status: 'fail',
      code: 'ERATE',
      message: 'Your daily rate limit has been reached. Upgrade to a PRO plan.'
    }
  }
}

async function errorResults (t, options) {
  const errors = {}
  for (const [name, { status, body }] of Object.entries(API_ERRORS)) {
    const { fetch } = recordingFetch(() => ({ httpStatus: status, ...body }))
    const client = await connect(t, { ...options, fetch })
    const result = await client.callTool({
      name: 'microlink_metadata',
      arguments: { url: 'https://example.com' }
    })
    assert.equal(result.isError, true, name)
    errors[name] = JSON.parse(result.content[0].text)
  }
  return errors
}

test('no remote error payload mentions an upgrade anywhere', async t => {
  isolateFromHost(t)
  for (const [name, error] of Object.entries(
    await errorResults(t, REMOTE_OPTIONS)
  )) {
    assert.doesNotMatch(JSON.stringify(error), UPGRADE_PROMPTS, name)
  }
})

async function errorHints (t, options) {
  const errors = await errorResults(t, options)
  return Object.fromEntries(
    Object.entries(errors).map(([name, { hint }]) => [name, hint])
  )
}

test('remote hints state the limit and point at the pricing page, never at an upgrade, login, apiKey or checkout', async t => {
  isolateFromHost(t)
  const hints = await errorHints(t, REMOTE_OPTIONS)

  assert.deepEqual(hints, {
    EPROXYNEEDED:
      'This website refuses automated access, so Microlink could not read it. Retrying will not help: tell the user the page could not be read.',
    EINTEGRATION: `This capability is not included in the plan of this account: tell the user. Plans are described at ${PRICING_URL}.`,
    EAUTH:
      'The API key of the Microlink account was rejected, so retrying will not help: tell the user that their Microlink account could not authorize the call.',
    QUOTA: `Rate limit reached on the Microlink account. Too many concurrent requests clear in a second: wait a second and retry once. If it fails again, the quota of the account is spent until it resets: tell the user. Plans and their quotas are described at ${PRICING_URL}.`
  })
  for (const [name, hint] of Object.entries(hints)) {
    assert.doesNotMatch(hint, UPGRADE_PROMPTS, name)
    assert.doesNotMatch(hint, LOCAL_ONLY_REFERENCES, name)
  }
})

test('remote errors say not_in_plan only for capability errors', async t => {
  isolateFromHost(t)
  const errors = await errorResults(t, REMOTE_OPTIONS)
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(errors).map(([name, { reason }]) => [name, reason])
    ),
    {
      EPROXYNEEDED: 'site_refused',
      EINTEGRATION: 'not_in_plan',
      EAUTH: 'invalid_api_key',
      QUOTA: 'quota_exceeded'
    }
  )
})

test('a remote capability error links the pricing page instead of carrying an upgrade offer', async t => {
  isolateFromHost(t)
  const { EINTEGRATION: error } = await errorResults(t, REMOTE_OPTIONS)
  assert.equal(error.reason, 'not_in_plan')
  assert.equal(error.capability, 'integration')
  assert.equal(error.pricing, PRICING_URL)
  assert.equal(error.upgrade, undefined)
})

test('a remote site refusal offers no proxy, plan or way around it', async t => {
  isolateFromHost(t)
  const { EPROXYNEEDED: error } = await errorResults(t, REMOTE_OPTIONS)
  assert.equal(error.reason, 'site_refused')
  assert.equal(error.capability, undefined)
  assert.equal(error.pricing, undefined)
  assert.equal(error.upgrade, undefined)
  assert.equal(error.more, undefined)
  assert.doesNotMatch(error.hint, SITE_DEFENCE_BYPASS)
})

test('remote errors other than a site refusal keep their more link', async t => {
  isolateFromHost(t)
  for (const code of ['EINTEGRATION', 'EAUTH']) {
    const more = `https://microlink.io/${code.toLowerCase()}`
    const { fetch } = recordingFetch(() => ({
      httpStatus: 400,
      status: 'fail',
      code,
      message: 'Refused.',
      more
    }))
    const client = await connect(t, { ...REMOTE_OPTIONS, fetch })
    const result = await client.callTool({
      name: 'microlink_metadata',
      arguments: { url: 'https://example.com' }
    })
    assert.equal(JSON.parse(result.content[0].text).more, more, code)
  }
})

test('a local capability error keeps its upgrade object', async t => {
  isolateFromHost(t)
  const { EPROXYNEEDED: error } = await errorResults(t)
  assert.equal(error.reason, 'upgrade_required')
  assert.deepEqual(error.upgrade, {
    plan: 'pro',
    url: 'https://microlink.io/#pricing'
  })
  assert.equal(error.pricing, undefined)
})

test('remote instructions and the plans tool never prompt an upgrade', async t => {
  isolateFromHost(t)
  const client = await connect(t, {
    apiKeyArgument: false,
    headerApiKey: false,
    hints: 'remote'
  })

  assert.doesNotMatch(client.getInstructions(), UPGRADE_PROMPTS)
  assert.match(
    client.getInstructions(),
    /share the pricing page from the error hint/
  )
  const { tools } = await client.listTools()
  const plans = tools.find(tool => tool.name === 'microlink_list_plans')
  assert.equal(
    plans.description,
    `List the Microlink plans and their quotas. Plans are described at ${PRICING_URL}.`
  )
  for (const tool of tools.filter(
    ({ name }) =>
      ![
        'microlink_login',
        'microlink_create_checkout_session',
        'microlink_get_checkout_session'
      ].includes(name)
  )) {
    assert.doesNotMatch(tool.description, UPGRADE_PROMPTS, tool.name)
  }
})

test('local hints keep the login advice', async t => {
  isolateFromHost(t)
  const hints = await errorHints(t)

  assert.match(hints.EPROXYNEEDED, /microlink_login/)
  assert.match(hints.EINTEGRATION, /microlink_login/)
  assert.match(hints.EAUTH, /microlink_login/)
  assert.match(hints.QUOTA, /Free daily quota reached/)
})

test('headerApiKey: false tells local callers to pass apiKey', async t => {
  isolateFromHost(t)
  const hints = await errorHints(t, { headerApiKey: false })
  for (const name of ['EPROXYNEEDED', 'EINTEGRATION', 'EAUTH']) {
    assert.doesNotMatch(hints[name], /microlink_login/, name)
    assert.match(
      hints[name],
      /pass it as `apiKey`|Pass a valid key as `apiKey`/,
      name
    )
    assert.match(hints[name], /does not read a saved login/, name)
  }

  const client = await connect(t, { headerApiKey: false })
  assert.doesNotMatch(client.getInstructions(), /microlink_login/)
  assert.match(client.getInstructions(), /does not read a saved login/)

  const { tools } = await client.listTools()
  const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]))
  for (const name of [
    'microlink_search',
    'microlink_login',
    'microlink_create_checkout_session',
    'microlink_get_checkout_session'
  ]) {
    assert.doesNotMatch(
      byName[name].description,
      /every later tool call uses it|saved login, or MICROLINK_API_KEY/,
      name
    )
    assert.match(byName[name].description, /does not read a saved login/, name)
  }
  assert.doesNotMatch(
    byName.microlink_login.description,
    /no MICROLINK_API_KEY is needed/
  )
  assert.doesNotMatch(
    byName.microlink_login.description,
    /when `microlink_search` needs a key/
  )
  assert.match(byName.microlink_login.description, /cannot supply `apiKey`/)
  for (const name of [
    'microlink_metadata',
    'microlink_search',
    'microlink_markdown'
  ]) {
    assert.match(
      byName[name].inputSchema.properties.apiKey.description,
      /does not read a saved login/,
      name
    )
  }

  const badOverlap = await client.callTool({
    name: 'microlink_markdown',
    arguments: {
      url: 'https://example.com',
      chunk: { tokens: 256, overlap: 129 }
    }
  })
  assert.equal(badOverlap.isError, true)
  assert.match(badOverlap.content[0].text, /overlap/)
})

test('remote instructions and tool definitions never mention login, apiKey or checkout', async t => {
  const client = await connect(t, REMOTE_OPTIONS)
  const { tools } = await client.listTools()

  assert.equal(client.getInstructions(), REMOTE_INSTRUCTIONS)
  assert.doesNotMatch(REMOTE_INSTRUCTIONS, LOCAL_ONLY_REFERENCES)
  assert.doesNotMatch(REMOTE_INSTRUCTIONS, /microlink_docs/)
  assert.match(REMOTE_INSTRUCTIONS, /input schema lists every parameter/)
  for (const tool of tools) {
    assert.doesNotMatch(JSON.stringify(tool), LOCAL_ONLY_REFERENCES, tool.name)
  }
})

test('the remote server only reads pages: no interaction options, no code in data rules, no defence bypass text', async t => {
  const client = await connect(t, REMOTE_OPTIONS)
  const { tools } = await client.listTools()

  assert.doesNotMatch(client.getInstructions(), SITE_DEFENCE_BYPASS)
  assert.ok(!tools.some(tool => tool.name === 'microlink_function'))
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true, tool.name)
    const options = Object.keys(tool.inputSchema.properties ?? {})
    for (const option of PAGE_INTERACTION_OPTIONS) {
      assert.ok(!options.includes(option), `${tool.name} exposes ${option}`)
    }
    assert.doesNotMatch(
      JSON.stringify(tool).replace(/"name":"microlink_\w+"/, ''),
      SITE_DEFENCE_BYPASS,
      tool.name
    )
  }

  const evaluateRule = await client.callTool({
    name: 'microlink_extract',
    arguments: {
      url: 'https://example.com',
      data: { price: { selector: 'body', evaluate: 'document.title' } }
    }
  })
  assert.equal(evaluateRule.isError, true)
})

test('a remote tool keeps every local option except apiKey and the page interaction options', async t => {
  const remote = await listTools(t, REMOTE_OPTIONS)
  const local = new Map(
    (await listTools(t)).map(tool => [
      tool.name,
      Object.keys(tool.inputSchema.properties ?? {})
    ])
  )

  for (const tool of remote) {
    assert.deepEqual(
      Object.keys(tool.inputSchema.properties ?? {}).sort(),
      local
        .get(tool.name)
        .filter(
          option =>
            option !== 'apiKey' && !PAGE_INTERACTION_OPTIONS.includes(option)
        )
        .sort(),
      tool.name
    )
  }
})

test('remote data rules read with selector, selectorAll, attr, type and nested data at any depth', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { ...REMOTE_OPTIONS, fetch })

  const result = await client.callTool({
    name: 'microlink_extract',
    arguments: {
      url: 'https://example.com',
      data: {
        links: { selectorAll: 'a', attr: 'href', type: 'url' },
        title: [{ selector: 'h1' }, { selector: 'title' }],
        product: {
          selector: 'main',
          data: {
            offer: {
              selector: '.offer',
              data: { price: { selector: '.price', type: 'number' } }
            }
          }
        }
      }
    }
  })

  assert.equal(result.isError, false)
  const query = new URL(requests[0].url).searchParams
  assert.equal(query.get('data.links.selectorAll'), 'a')
  assert.equal(query.get('data.links.attr'), 'href')
  assert.equal(query.get('data.links.type'), 'url')
  assert.equal(query.get('data.title.0.selector'), 'h1')
  assert.equal(
    query.get('data.product.data.offer.data.price.selector'),
    '.price'
  )
})

test('remote data rules refuse evaluate and unknown keys at any depth', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { ...REMOTE_OPTIONS, fetch })
  const nested = rule => ({
    product: {
      selector: 'main',
      data: { offer: { selector: '.offer', data: { price: rule } } }
    }
  })

  for (const data of [
    nested({ selector: '.price', evaluate: 'document.title' }),
    nested([{ selector: '.price' }, { evaluate: 'document.title' }]),
    nested({ selector: '.price', default: 0 })
  ]) {
    const result = await client.callTool({
      name: 'microlink_extract',
      arguments: { url: 'https://example.com', data }
    })
    assert.equal(result.isError, true, JSON.stringify(data))
  }
  assert.equal(requests.length, 0)
})

test('microlink_docs offers only the products of registered tools', async t => {
  const product = tools =>
    tools.find(tool => tool.name === 'microlink_docs').inputSchema.properties
      .product.enum

  assert.ok(product(await listTools(t)).includes('function'))
  const remote = product(await listTools(t, REMOTE_OPTIONS))
  assert.ok(!remote.includes('function'))
  assert.ok(remote.includes('extract'))

  const client = await connect(t, REMOTE_OPTIONS)
  const result = await client.callTool({
    name: 'microlink_docs',
    arguments: { product: 'function' }
  })
  assert.equal(result.isError, true)
})

test('no remote tool definition points the model at another tool', async t => {
  const client = await connect(t, REMOTE_OPTIONS)
  const { tools } = await client.listTools()
  for (const tool of tools) {
    const otherTools = (
      JSON.stringify(tool).match(/microlink_\w+/g) ?? []
    ).filter(name => name !== tool.name)
    assert.deepEqual(otherTools, [], tool.name)
  }
})

test('local instructions keep the login advice', async t => {
  const client = await connect(t)
  assert.match(client.getInstructions(), /microlink_login/)
})

test('explicit instructions win over the remote default', async t => {
  const client = await connect(t, {
    ...REMOTE_OPTIONS,
    instructions: 'Custom.'
  })
  assert.equal(client.getInstructions(), 'Custom.')
})

test('a misspelled or mistyped option throws instead of keeping the default', () => {
  const invalid = [
    [{ headerApikey: false }, /headerApikey/],
    [{ headerApiKey: 'false' }, /headerApiKey/],
    [{ apiKeyArgument: 0 }, /apiKeyArgument/],
    [{ fetch: 'https://example.com' }, /fetch/],
    [{ agent: 42 }, /agent/],
    [{ exclude: 'microlink_login' }, /exclude/],
    [{ exclude: [1] }, /Invalid `exclude` option/],
    [{ name: 123 }, /name/],
    [{ version: null }, /version/],
    [{ instructions: 5 }, /instructions/]
  ]
  for (const [options, message] of invalid) {
    assert.throws(() => createMicrolinkServer(options), {
      name: 'TypeError',
      message
    })
  }
})

test('hints refuses an unknown mode', () => {
  assert.throws(() => createMicrolinkServer({ hints: 'Remote' }), {
    name: 'TypeError',
    message: /hints/
  })
})

test('every tool declares a title and every hint as an explicit boolean', async t => {
  const tools = await listTools(t)

  assert.equal(tools.length, 25)
  for (const { name, title, annotations } of tools) {
    assert.ok(typeof title === 'string' && title.length > 0, `${name} title`)
    for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) {
      assert.equal(typeof annotations?.[hint], 'boolean', `${name} ${hint}`)
    }
  }
})

test('microlink_function declares a non-destructive write', async t => {
  const tools = await listTools(t)
  const { annotations } = tools.find(
    ({ name }) => name === 'microlink_function'
  )
  assert.deepEqual(annotations, {
    title: 'Function',
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: true
  })
})

async function callWithData (t, name, data, args) {
  const { requests, fetch } = recordingFetch(() => ({
    status: 'success',
    data
  }))
  const client = await connect(t, { fetch })
  await client.listTools()
  const result = await client.callTool({
    name,
    arguments: args ?? { url: 'https://example.com' }
  })
  return { result, requests }
}

const MIN_KEPT_LENGTH = 140_000

const totalTextLength = result =>
  result.content.reduce((total, { text }) => total + text.length, 0)

const assertFits = (result, { minKept = MIN_KEPT_LENGTH } = {}) => {
  assert.equal(result.isError, false)
  assert.ok(
    totalTextLength(result) <= MAX_TEXT_RESULT_LENGTH,
    `content has ${totalTextLength(result)} characters`
  )
  assert.ok(
    result.content[0].text.length >= minKept,
    `kept only ${result.content[0].text.length} characters`
  )
  assert.deepEqual(
    JSON.parse(result.content[0].text),
    result.structuredContent.data
  )
}

test('heavily escaped text is cut on the JSON the client receives', async t => {
  isolateFromHost(t)
  const markdown = 'line "quoted"\n'.repeat(25_000)

  const { result } = await callWithData(t, 'microlink_markdown', { markdown })

  assertFits(result)
  assert.equal(result.structuredContent.truncated, true)
  assert.ok(markdown.startsWith(result.structuredContent.data))
  assert.ok(result.structuredContent.data.length > 100_000)
  assert.match(result.content[1].text, /Truncated/)
  assert.match(
    result.content[1].text,
    new RegExp(`${JSON.stringify(markdown).length} characters`)
  )
})

test('a text result whose JSON is exactly at the limit is returned whole', async t => {
  isolateFromHost(t)
  const markdown = 'x'.repeat(MAX_TEXT_RESULT_LENGTH - 2)

  const { result } = await callWithData(t, 'microlink_markdown', { markdown })

  assert.deepEqual(result.structuredContent, { data: markdown })
  assert.equal(result.content.length, 1)
})

test('truncation never splits a surrogate pair', async t => {
  isolateFromHost(t)
  const markdown = '😀'.repeat(MAX_TEXT_RESULT_LENGTH)

  const { result } = await callWithData(t, 'microlink_markdown', { markdown })

  assertFits(result)
  const { data } = result.structuredContent
  assert.equal(data.length % 2, 0)
  assert.equal(data, '😀'.repeat(data.length / 2))
})

test('escaped characters are counted at their JSON width', async t => {
  isolateFromHost(t)
  const data = { quotes: '"'.repeat(50_000), plain: 'x'.repeat(200_000) }

  const { result } = await callWithData(t, 'microlink_extract', data, {
    url: 'https://example.com',
    data: { quotes: { selector: 'q' }, plain: { selector: 'p' } }
  })

  assertFits(result, { minKept: MAX_TEXT_RESULT_LENGTH - 1_000 })
  const { quotes, plain } = result.structuredContent.data
  assert.equal(quotes, data.quotes)
  assert.ok(data.plain.startsWith(plain))
  assert.ok(plain.length < MAX_TEXT_RESULT_LENGTH - 2 * quotes.length)
})

test('every key of a many-key object survives, values cut in document order', async t => {
  isolateFromHost(t)
  const data = Object.fromEntries(
    Array.from({ length: 100 }, (_, index) => [`k${index}`, 'v'.repeat(3_000)])
  )

  const { result } = await callWithData(t, 'microlink_extract', data, {
    url: 'https://example.com',
    data: { k0: { selector: 'p' } }
  })

  assertFits(result)
  const kept = result.structuredContent.data
  assert.deepEqual(Object.keys(kept), Object.keys(data))
  const lengths = Object.values(kept).map(value => value.length)
  const firstCut = lengths.findIndex(length => length < 3_000)
  assert.ok(firstCut > 0)
  assert.ok(lengths.slice(firstCut + 1).every(length => length === 0))
})

test('a lighthouse report with 150 audits is cut, not refused', async t => {
  isolateFromHost(t)
  const audits = Object.fromEntries(
    Array.from({ length: 150 }, (_, audit) => [
      `audit-${audit}`,
      {
        id: `audit-${audit}`,
        title: 'Reduce unused JavaScript',
        score: 0.5,
        details: {
          items: Array.from({ length: 30 }, (_, item) => ({
            url: `https://example.com/${audit}/${item}.js`,
            wastedBytes: item
          }))
        }
      }
    ])
  )

  const { result } = await callWithData(t, 'microlink_lighthouse', {
    insights: { lighthouse: { audits } }
  })

  assertFits(result)
  assert.equal(result.structuredContent.truncated, true)
  const kept = result.structuredContent.data.audits
  assert.deepEqual(Object.keys(kept), Object.keys(audits))
  const keptAudits = Object.values(kept)
  for (const audit of keptAudits) assert.equal(audit.score, 0.5)
  assert.deepEqual(keptAudits[0], audits['audit-0'])
  assert.deepEqual(keptAudits.at(-1).details.items, [])
})

test('a huge error payload is cut in its details and stays under the limit', async t => {
  isolateFromHost(t)
  const { fetch } = recordingFetch(() => ({
    httpStatus: 400,
    status: 'fail',
    code: 'EFAILED',
    message: 'The request has been not processed. See the errors above.',
    data: { function: 'x'.repeat(300_000) }
  }))
  const client = await connect(t, { fetch })

  const result = await client.callTool({
    name: 'microlink_function',
    arguments: { url: 'https://example.com', code: '() => 1' }
  })

  assert.equal(result.isError, true)
  assert.ok(totalTextLength(result) <= MAX_TEXT_RESULT_LENGTH)
  const error = JSON.parse(result.content[0].text)
  assert.equal(error.truncated, true)
  assert.equal(error.code, 'EFAILED')
  assert.match(error.message, /^The request has been not processed/)
  assert.ok(error.details.function.length >= MIN_KEPT_LENGTH - 2_000)
})

test('a large chunk array keeps whole chunks that fit', async t => {
  isolateFromHost(t)
  const chunk = { text: 'word '.repeat(400), tokens: 400, headings: ['Intro'] }
  const markdown = Array.from({ length: 300 }, () => chunk)

  const { result } = await callWithData(
    t,
    'microlink_markdown',
    { markdown },
    {
      url: 'https://example.com',
      chunk: true
    }
  )

  assertFits(result)
  assert.equal(result.structuredContent.truncated, true)
  const { data } = result.structuredContent
  assert.ok(data.length > 50 && data.length < 300)
  for (const item of data.slice(0, -1)) assert.deepEqual(item, chunk)
  assert.ok(chunk.text.startsWith(data.at(-1).text))
})

test('a large nested object is cut inside and keeps its shape', async t => {
  isolateFromHost(t)
  const value = { html: 'y'.repeat(400_000), count: 3 }

  const { result } = await callWithData(
    t,
    'microlink_function',
    { function: { isFulfilled: true, value } },
    { url: 'https://example.com', code: '() => 1' }
  )

  assertFits(result)
  assert.equal(result.structuredContent.truncated, true)
  const { data } = result.structuredContent
  assert.equal(data.isFulfilled, true)
  assert.equal(data.value.count, 3)
  assert.ok(value.html.startsWith(data.value.html))
})

test('a lone oversized array item is cut, not dropped', async t => {
  isolateFromHost(t)
  const items = ['z'.repeat(400_000)]

  const { result } = await callWithData(
    t,
    'microlink_function',
    { function: { isFulfilled: true, value: items } },
    { url: 'https://example.com', code: '() => 1' }
  )

  assertFits(result)
  const [item] = result.structuredContent.data.value
  assert.ok(item.length >= MIN_KEPT_LENGTH)
  assert.ok(items[0].startsWith(item))
})

const LINKS = Array.from(
  { length: 20_000 },
  (_, index) => `https://example.com/page/${index}`
)

test('an array nested after small siblings fills the rest of the limit', async t => {
  isolateFromHost(t)
  const shapes = [
    ['a', LINKS],
    { results: [{ title: 'first' }, { title: 'second', links: LINKS }] },
    [{ links: LINKS }, { title: 'x' }]
  ]

  for (const value of shapes) {
    const { result } = await callWithData(
      t,
      'microlink_function',
      { function: { isFulfilled: true, value } },
      { url: 'https://example.com', code: '() => 1' }
    )
    assertFits(result)
    assert.equal(result.structuredContent.truncated, true)
  }
})

const deeplyNestedBody = depth =>
  '{"a":'.repeat(depth) +
  JSON.stringify('x'.repeat(200_000)) +
  '}'.repeat(depth)

function rawFetch (httpStatus, body) {
  return async () =>
    new Response(body, {
      status: httpStatus,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    })
}

test('nesting too deep to serialize is an actionable error, on success and failure', async t => {
  isolateFromHost(t)
  const nested = deeplyNestedBody(7_000)
  const responses = [
    rawFetch(200, `{"status":"success","data":${nested}}`),
    rawFetch(
      400,
      `{"status":"fail","code":"EFAILED","message":"The request has been not processed. See the errors above.","data":${nested}}`
    )
  ]

  for (const fetch of responses) {
    const client = await connect(t, { fetch })
    const result = await client.callTool({
      name: 'microlink_extract',
      arguments: {
        url: 'https://example.com',
        data: { title: { selector: 'title' } }
      }
    })
    assert.equal(result.isError, true)
    const error = JSON.parse(result.content[0].text)
    assert.equal(error.reason, 'result_too_large')
  }
})

test('a large search result, which carries helper functions, is cut too', async t => {
  isolateFromHost(t)
  process.env.MICROLINK_API_KEY = 'test-key'
  const results = Array.from({ length: 400 }, (_, index) => ({
    url: `https://example.com/${index}`,
    title: `Result ${index}`,
    description: 'about lotus elise '.repeat(40)
  }))

  const { result } = await callWithData(
    t,
    'microlink_search',
    { results },
    { query: 'lotus elise' }
  )

  assertFits(result)
  assert.equal(result.structuredContent.truncated, true)
  const { data } = result.structuredContent
  assert.ok(data.results.length > 0 && data.results.length < 400)
  assert.deepEqual(data.results[0], results[0])
})

test('a large error payload never cuts the hint, reason or code', async t => {
  isolateFromHost(t)
  const payload = {
    message: 'm'.repeat(400_000),
    details: { output: 'd'.repeat(400_000) },
    code: 'EBIG',
    reason: 'big_error',
    hint: 'Ask for less.'
  }
  const errors = [payload, Object.assign(new Error('boom'), { payload })]

  for (const error of errors) {
    const result = asErrorResult(error)
    assert.ok(totalTextLength(result) <= MAX_TEXT_RESULT_LENGTH)
    const fitted = JSON.parse(result.content[0].text)
    assert.deepEqual(Object.keys(fitted).slice(0, 3), [
      'hint',
      'reason',
      'code'
    ])
    assert.equal(fitted.hint, payload.hint)
    assert.equal(fitted.reason, payload.reason)
    assert.equal(fitted.code, payload.code)
    assert.equal(fitted.message.length, 1_001)
    assert.ok(fitted.details.output.length >= MIN_KEPT_LENGTH)
  }
})

test('an error message is capped at 1,000 characters on every path', () => {
  const paths = message => [
    { message },
    Object.assign(new Error('boom'), { payload: { message } }),
    new Error(message)
  ]
  for (const error of paths('x'.repeat(1_000))) {
    const fitted = JSON.parse(asErrorResult(error).content[0].text)
    assert.equal(fitted.message, 'x'.repeat(1_000))
  }
  for (const length of [1_001, 5_000]) {
    for (const error of paths('x'.repeat(length))) {
      const fitted = JSON.parse(asErrorResult(error).content[0].text)
      assert.equal(fitted.message, `${'x'.repeat(1_000)}…`)
    }
  }
})

test('the message cap never splits a surrogate pair, on any error path', () => {
  const message = `${'a'.repeat(999)}😀${'b'.repeat(4_000)}`
  const mqlError = new MicrolinkError({
    status: 'fail',
    code: 'EFAILED',
    message,
    statusCode: 400,
    url: 'https://api.microlink.io/?url=https%3A%2F%2Fexample.com'
  })
  for (const error of [
    { message },
    Object.assign(new Error('boom'), { payload: { message } }),
    new Error(message),
    mqlError
  ]) {
    const result = asErrorResult(error)
    assert.ok(!/\\ud83d/.test(result.content[0].text))
    const fitted = JSON.parse(result.content[0].text)
    assert.equal(fitted.message, `${'a'.repeat(999)}…`)
  }
})

test('a __proto__ key in page data stays an own key and never sets a prototype', async t => {
  isolateFromHost(t)
  const body = `{"status":"success","data":{"a":${JSON.stringify(
    'x'.repeat(200_000)
  )},"__proto__":{"polluted":true}}}`
  const client = await connect(t, { fetch: rawFetch(200, body) })
  await client.listTools()

  const result = await client.callTool({
    name: 'microlink_extract',
    arguments: { url: 'https://example.com', data: { a: { selector: 'p' } } }
  })

  assertFits(result, { minKept: MIN_KEPT_LENGTH })
  const text = result.content[0].text
  assert.match(text, /"__proto__": \{\n\s+"polluted": true/)
})

test('a result that cannot be cut to fit is an actionable error', async t => {
  isolateFromHost(t)
  const data = Object.fromEntries(
    Array.from({ length: 30_000 }, (_, index) => [`field${index}`, index])
  )

  const { result } = await callWithData(t, 'microlink_extract', data, {
    url: 'https://example.com',
    data: { title: { selector: 'title' } }
  })

  assert.equal(result.isError, true)
  const error = JSON.parse(result.content[0].text)
  assert.equal(error.reason, 'result_too_large')
  assert.match(error.hint, /Narrow the request/)
})

test('fetch also sends the microlink_docs and microlink_list_plans requests', async t => {
  forbidGlobalFetch(t)
  const requests = []
  const fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init)
    requests.push(request.url)
    return request.url.includes('/api/v1/plans')
      ? jsonResponse({ plans: [] })
      : new Response('# Screenshot docs', { status: 200 })
  }
  const client = await connect(t, { ...REMOTE_OPTIONS, fetch })

  const docs = await client.callTool({
    name: 'microlink_docs',
    arguments: { product: 'screenshot' }
  })
  const plans = await client.callTool({
    name: 'microlink_list_plans',
    arguments: {}
  })

  assert.equal(docs.isError, false)
  assert.equal(docs.structuredContent.data, '# Screenshot docs')
  assert.equal(plans.isError, false)
  assert.deepEqual(plans.structuredContent.data, { plans: [] })
  assert.ok(requests.some(url => url.includes('screenshot')))
  assert.ok(requests.some(url => url.includes('/api/v1/plans')))
})

test('by default the headers argument still sends x-api-key and authorization', async t => {
  forbidGlobalFetch(t)
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { fetch })

  const result = await client.callTool({
    name: 'microlink_metadata',
    arguments: {
      url: 'https://example.com',
      headers: {
        'x-api-key': 'key-secret',
        authorization: 'Bearer auth-secret'
      }
    }
  })

  assert.equal(result.isError, false)
  const [request] = requests
  assert.equal(request.headers.get('x-api-key'), 'key-secret')
  assert.equal(request.headers.get('authorization'), 'Bearer auth-secret')
})

test('headerApiKey: false never falls back to a saved login', async t => {
  forbidGlobalFetch(t)
  writeSavedApiKey('saved-login-key')
  t.after(() => rmSync(configFile(), { force: true }))
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { fetch, headerApiKey: false })

  await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  assert.equal(requests[0].headers.get('x-api-key'), null)
  assert.ok(!allHeaderValues(requests[0]).includes('saved-login-key'))
  assert.equal(new URL(requests[0].url).origin, 'https://api.microlink.io')
})

test('headerApiKey: false never falls back to MICROLINK_API_KEY', async t => {
  forbidGlobalFetch(t)
  process.env.MICROLINK_API_KEY = 'operator-key'
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { ...REMOTE_OPTIONS, fetch })

  await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  assert.equal(requests[0].headers.get('x-api-key'), null)
  assert.ok(!allHeaderValues(requests[0]).includes('operator-key'))
  assert.equal(new URL(requests[0].url).origin, 'https://api.microlink.io')
})

test('by default MICROLINK_API_KEY is still the fallback key', async t => {
  forbidGlobalFetch(t)
  process.env.MICROLINK_API_KEY = 'operator-key'
  const { requests, fetch } = recordingFetch()
  const client = await connect(t, { fetch })

  await client.callTool({
    name: 'microlink_metadata',
    arguments: { url: 'https://example.com' }
  })

  assert.equal(requests[0].headers.get('x-api-key'), 'operator-key')
})

test("hints: 'remote' drops the apiKey argument unless told otherwise, and refuses to keep it", async t => {
  const tools = await listTools(t, { hints: 'remote' })
  for (const { name, inputSchema } of tools) {
    assert.ok(!('apiKey' in (inputSchema.properties ?? {})), name)
  }
  assert.throws(
    () => createMicrolinkServer({ hints: 'remote', apiKeyArgument: true }),
    { name: 'TypeError', message: /apiKeyArgument/ }
  )
})

test("apiKeyArgument: false with local hints throws and points at hints: 'remote'", () => {
  for (const options of [
    { apiKeyArgument: false },
    { apiKeyArgument: false, hints: 'local' }
  ]) {
    assert.throws(() => createMicrolinkServer(options), {
      name: 'TypeError',
      message: /hints: 'remote'/
    })
  }
})
