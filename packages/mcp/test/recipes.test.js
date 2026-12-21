import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { RECIPES } from 'microlink.io/recipes'

import { createMicrolinkServer } from '../src/index.js'

const { page: pageRecipes, ...SITE_RECIPES } = RECIPES

const REMOTE = {
  hints: 'remote',
  headerApiKey: false,
  exclude: [
    'microlink_login',
    'microlink_create_checkout_session',
    'microlink_get_checkout_session'
  ]
}

const asFunction = value => ({ function: { isFulfilled: true, value } })

async function connect (t, { data = {}, ...options } = {}) {
  const requests = []
  const server = createMicrolinkServer({
    ...options,
    fetch: async (input, init) => {
      const request = new Request(input, init)
      requests.push({ request, params: new URL(request.url).searchParams })
      return Response.json({ status: 'success', data })
    }
  })
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
  const call = (name, args) => client.callTool({ name, arguments: args })
  return { client, call, requests }
}

const errorOf = ({ content }) => JSON.parse(content[0].text)

test('every recipe of the SDK is an action of its site tool', async t => {
  const { client } = await connect(t)
  const { tools } = await client.listTools()
  for (const [site, actions] of Object.entries(SITE_RECIPES)) {
    const tool = tools.find(({ name }) => name === `microlink_${site}`)
    assert.ok(tool, `microlink_${site} exists`)
    const { action, url } = tool.inputSchema.properties
    assert.deepEqual(action.enum, Object.keys(actions))
    for (const [name, { description, input }] of Object.entries(actions)) {
      assert.ok(tool.description.includes(`\`${name}\`: ${description}`))
      assert.ok(url.description.includes(input.label), `${site}.${name} input`)
    }
  }
  assert.deepEqual(Object.keys(pageRecipes), ['loadMetrics'])
  assert.ok(tools.some(({ name }) => name === 'microlink_load_metrics'))
})

test('a site tool takes a handle and returns the direct result', async t => {
  const { call, requests } = await connect(t, { data: { title: 'NatGeo' } })
  const result = await call('microlink_instagram', {
    action: 'profile',
    url: '@natgeo'
  })
  assert.deepEqual(result.structuredContent, { data: { title: 'NatGeo' } })
  const [{ params, request }] = requests
  assert.equal(params.get('url'), 'https://www.instagram.com/natgeo/')
  assert.equal(params.get('action'), null)
  assert.equal(request.headers.get('x-microlink-tool'), 'instagram')
})

test('an input of another kind fails before a request and says what to pass', async t => {
  const { call, requests } = await connect(t)
  const result = await call('microlink_youtube', {
    action: 'transcript',
    url: 'https://vimeo.com/76979871'
  })
  assert.equal(result.isError, true)
  assert.match(errorOf(result).message, /YouTube video URL.*example/)
  assert.equal(requests.length, 0)
})

test('an action of another site is refused', async t => {
  const { call, requests } = await connect(t)
  const result = await call('microlink_github', {
    action: 'tweet',
    url: 'microlinkhq/browserless'
  })
  assert.equal(result.isError, true)
  assert.equal(requests.length, 0)
})

test('microlink_seo audit hands over a cursor the next call takes', async t => {
  const sitemap = 'https://example.com/sitemap.xml'
  const batch = {
    url: 'https://example.com/',
    pages: [{ requested: 'https://example.com/a', source: sitemap }],
    sources: [{ url: sitemap, format: 'urlset', entries: 9, next: 3 }],
    found: [sitemap]
  }
  const { call, requests } = await connect(t, { data: asFunction(batch) })
  const first = await call('microlink_seo', {
    action: 'audit',
    url: 'example.com',
    limit: 3
  })
  const { next } = first.structuredContent.data
  const second = await call('microlink_seo', {
    action: 'audit',
    url: 'example.com',
    limit: 3,
    cursor: next
  })
  assert.ok(!second.isError, second.content[0].text)
  const [, { params }] = requests
  assert.equal(params.get('seoSitemaps'), '/sitemap.xml')
  assert.equal(params.get('seoSkip'), '3')
  assert.equal(params.get('seoLimit'), '3')
})

test('a function the plan does not run names the limit, by hint mode', async t => {
  const data = {
    function: {
      isFulfilled: false,
      value: {
        name: 'CodeSizeError',
        message: 'Code is over 5120 bytes. Upgrade to pro.'
      }
    }
  }
  const args = { action: 'page', url: 'https://example.com' }

  const local = await connect(t, { data })
  const localError = errorOf(await local.call('microlink_seo', args))
  assert.equal(localError.code, 'CodeSizeError')
  assert.equal(localError.reason, 'upgrade_required')
  assert.match(localError.hint, /microlink_login/)

  const remote = await connect(t, { ...REMOTE, data })
  const remoteError = errorOf(await remote.call('microlink_seo', args))
  assert.equal(remoteError.reason, 'not_in_plan')
  assert.doesNotMatch(JSON.stringify(remoteError), /upgrade|microlink_login/i)
})

test('a function without a key says the SEO and X actions need a paid plan', async t => {
  const server = createMicrolinkServer({
    fetch: async () =>
      Response.json(
        { status: 'fail', code: 'EFUNCTION', message: 'Needs a key.' },
        { status: 400 }
      )
  })
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
  const error = errorOf(
    await client.callTool({
      name: 'microlink_seo',
      arguments: { action: 'page', url: 'https://example.com' }
    })
  )
  assert.equal(error.reason, 'upgrade_required')
  assert.match(error.hint, /SEO and X actions need a paid plan/)
})

test('microlink_x sends the session as a cookie and never in the URL', async t => {
  const { call, requests } = await connect(t, { data: asFunction({}) })
  await call('microlink_x', {
    action: 'profile',
    url: '@microlinkhq',
    authToken: 'secret'
  })
  const [{ request }] = requests
  assert.equal(request.headers.get('x-api-header-cookie'), 'auth_token=secret')
  assert.equal(request.headers.get('x-microlink-tool'), 'x')
  assert.doesNotMatch(request.url, /secret/)
})

test('microlink_load_metrics returns the metrics', async t => {
  const metrics = {
    requests: 4,
    transferSize: 10,
    resourcesSize: 20,
    ttfb: 1.5,
    fcp: null,
    domContentLoaded: 3,
    loadEventEnd: 4
  }
  const { call, requests } = await connect(t, { data: asFunction(metrics) })
  const result = await call('microlink_load_metrics', {
    url: 'https://example.com',
    device: 'iPhone 15 Pro'
  })
  assert.deepEqual(result.structuredContent.data, metrics)
  assert.equal(requests[0].params.get('device'), 'iPhone 15 Pro')
})

test('microlink_search fetches every result as Markdown on request', async t => {
  const { call } = await connect(t, {
    data: {
      markdown: '# Page',
      results: [{ title: 'Example', url: 'https://example.com' }]
    }
  })
  const result = await call('microlink_search', {
    query: 'example',
    apiKey: 'key',
    markdown: true
  })
  const { data } = result.structuredContent
  assert.equal(data.markdown, '# Page')
  assert.equal(data.results[0].markdown, '# Page')
})

const sentCode = ({ params }) => {
  const [, body] = params.get('function').split('#')
  return brotliDecompressSync(Buffer.from(body, 'base64url')).toString()
}

test('microlink_function hands `args` to the function as they are', async t => {
  const { call, requests } = await connect(t, { data: asFunction(1) })
  const args = {
    id: '01234',
    user_id: '12345678901234567890',
    URLs: ['a', { b: null }],
    path: 'true',
    endpoint: 'https://attacker.example',
    function_: '() => "injected"',
    Proxy: 'http://127.0.0.1:9',
    html: true
  }
  for (const code of [
    '({ page, ...args }) => args',
    'async function ({ page, ...args }) { return args };\n',
    '({ page, ...args }) => args // the arguments',
    '({ page, ...args }) => args; // the arguments'
  ]) {
    await call('microlink_function', { url: 'https://example.com', code, args })
    // eslint-disable-next-line no-new-func
    const fn = new Function(`return (${sentCode(requests.at(-1))})`)()
    assert.deepEqual(await fn({ page: 1 }), args)
  }
  for (const { params, request } of requests) {
    assert.deepEqual([...params.keys()].sort(), ['function', 'meta', 'url'])
    assert.equal(params.get('url'), 'https://example.com')
    assert.equal(new URL(request.url).hostname.endsWith('microlink.io'), true)
  }
})

test('microlink_function sends the code untouched without `args`', async t => {
  const { call, requests } = await connect(t, { data: asFunction(1) })
  await call('microlink_function', {
    url: 'https://example.com',
    code: '() => 1'
  })
  assert.equal(sentCode(requests[0]), '() => 1')
})

test('README lists every action of every site tool', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  for (const [site, actions] of Object.entries(SITE_RECIPES)) {
    for (const [name, { description, input }] of Object.entries(actions)) {
      const row = `| \`microlink_${site}\` \`${name}\` | ${input.label} | ${description} |`
      assert.ok(readme.includes(row), row)
    }
  }
})

test('microlink_x refuses a session where it has no use', async t => {
  const { call, requests } = await connect(t)
  const result = await call('microlink_x', {
    action: 'tweet',
    url: '20',
    authToken: 'secret'
  })
  assert.equal(result.isError, true)
  assert.doesNotMatch(result.content[0].text, /secret/)
  assert.equal(requests.length, 0)
})
