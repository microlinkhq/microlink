import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { RECIPES } from 'microlink.io/recipes'

import { createMicrolinkServer } from '../src/index.js'
import {
  MAX_TEXT_RESULT_LENGTH,
  shareSpace,
  toResultText
} from '../src/fit-result.js'
import { SITE_RECIPES as exportedRecipes } from '../src/schemas.js'
import { search as registerSearch } from '../src/tools/search.js'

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

async function connect (
  t,
  {
    data = {},
    answer = () => Response.json({ status: 'success', data }),
    ...options
  } = {}
) {
  const requests = []
  const server = createMicrolinkServer({
    ...options,
    fetch: async (input, init) => {
      const request = new Request(input, init)
      const { searchParams: params } = new URL(request.url)
      requests.push({ request, params })
      return answer(params)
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
  assert.deepEqual(exportedRecipes, SITE_RECIPES)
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

test('microlink_seo has no sitemap action, and points to the tool that lists pages', async t => {
  const { client, call, requests } = await connect(t)
  const { tools } = await client.listTools()
  const { description, inputSchema } = tools.find(
    ({ name }) => name === 'microlink_seo'
  )
  assert.ok(!inputSchema.properties.action.enum.includes('sitemap'))
  assert.doesNotMatch(description, /`sitemap`: /)
  assert.match(
    description,
    /list the pages of a site, call `microlink_sitemap`/
  )
  const { isError } = await call('microlink_seo', {
    action: 'sitemap',
    url: 'https://example.com'
  })
  assert.equal(isError, true)
  assert.equal(requests.length, 0)
})

test('a site tool names the action of each kind of input, only when they differ', async t => {
  const { client } = await connect(t)
  const { tools } = await client.listTools()
  const find = site => tools.find(({ name }) => name === `microlink_${site}`)
  const urlOf = site => find(site).inputSchema.properties.url.description
  assert.match(urlOf('instagram'), /`profile`: /)
  assert.doesNotMatch(urlOf('youtube'), /`/)
  for (const site of Object.keys(SITE_RECIPES)) {
    assert.equal(find(site).description, find(site).description.trim())
  }
})

test('a site tool answers with text, or null when there is none', async t => {
  for (const markdown of ['# Post', null]) {
    const { call } = await connect(t, { data: { markdown } })
    const result = await call('microlink_substack', {
      action: 'article',
      url: 'https://garymarcus.substack.com/p/a'
    })
    assert.ok(!result.isError, result.content[0].text)
    assert.equal(result.structuredContent.data, markdown)
  }
})

test('a site tool can skip the cache', async t => {
  const { call, requests } = await connect(t, { data: { title: 'NatGeo' } })
  await call('microlink_instagram', {
    action: 'profile',
    url: '@natgeo',
    force: true
  })
  assert.equal(requests[0].params.get('force'), 'true')
})

test('microlink_load_metrics says it needs `apiKey` where nothing else is read', async t => {
  const { client } = await connect(t, { headerApiKey: false })
  const { tools } = await client.listTools()
  const { inputSchema } = tools.find(
    ({ name }) => name === 'microlink_load_metrics'
  )
  assert.match(
    inputSchema.properties.apiKey.description,
    /Required for this tool; the free one works/
  )
})

test('microlink_seo audit goes on with links, and reads up to 50 pages a call', async t => {
  const data = asFunction({
    url: 'https://example.com/',
    pages: [],
    sources: [],
    found: []
  })
  const { call, requests } = await connect(t, { data })
  const audit = limit =>
    call('microlink_seo', {
      action: 'audit',
      url: 'example.com',
      limit,
      cursor: { links: true, skip: 7, foundPages: false }
    })
  assert.ok(!(await audit(50)).isError)
  const [{ params }] = requests
  assert.equal(params.get('seoLinks'), 'true')
  assert.equal(params.get('seoSkip'), '7')
  assert.equal(params.get('seoLimit'), '50')
  assert.equal((await audit(51)).isError, true)
  assert.equal(requests.length, 1)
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

test('microlink_seo audit cuts pages, but never the cursor', async t => {
  const audit = async batch => {
    const { call } = await connect(t, {
      data: asFunction({
        url: 'https://example.com/',
        pages: [],
        sources: [],
        found: [],
        ...batch
      })
    })
    return call('microlink_seo', { action: 'audit', url: 'example.com' })
  }
  const paths = (count, prefix) =>
    Array.from({ length: count }, (_, index) => `/${prefix}-${index}.xml`)

  const manyPages = await audit({
    pages: Array.from({ length: 50 }, (_, index) => ({
      requested: `https://example.com/${index}`,
      title: 'x'.repeat(5000)
    })),
    found: paths(20, 'sitemap')
  })
  assert.ok(!manyPages.isError)
  assert.equal(manyPages.structuredContent.truncated, true)
  assert.deepEqual(
    manyPages.structuredContent.data.next.sitemaps,
    paths(20, 'sitemap')
  )

  const manySitemaps = await audit({ found: paths(8000, 'sitemap') })
  assert.equal(manySitemaps.isError, true)
  const error = errorOf(manySitemaps)
  assert.equal(error.reason, 'result_too_large')
  assert.match(error.hint, /lower `limit`.*microlink\.io\/recipes/)
})

for (const name of ['CodeSizeError', 'OutgoingRequestError']) {
  test(`a function the plan does not run names the limit, by hint mode: ${name}`, async t => {
    const data = {
      function: {
        isFulfilled: false,
        value: { name, message: 'Not in this plan. Upgrade to pro.' }
      }
    }
    const args = { action: 'page', url: 'https://example.com' }

    const local = await connect(t, { data })
    const localError = errorOf(await local.call('microlink_seo', args))
    assert.equal(localError.code, name)
    assert.equal(localError.reason, 'upgrade_required')
    assert.match(localError.hint, /microlink_login/)

    const remote = await connect(t, { ...REMOTE, data })
    const remoteError = errorOf(await remote.call('microlink_seo', args))
    assert.equal(remoteError.reason, 'not_in_plan')
    assert.doesNotMatch(JSON.stringify(remoteError), /upgrade|microlink_login/i)
  })
}

test('`network` without a key says that the free one works, how to sign in, and links the error', async t => {
  const server = createMicrolinkServer({
    fetch: async () =>
      Response.json(
        {
          status: 'fail',
          code: 'ENETWORK',
          message: 'Needs a key.',
          more: 'https://microlink.io/enetwork'
        },
        { status: 400 }
      )
  })
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
  const error = errorOf(
    await client.callTool({
      name: 'microlink_extract',
      arguments: { url: 'https://example.com', network: 'https://*' }
    })
  )
  assert.equal(error.code, 'ENETWORK')
  assert.equal(error.more, 'https://microlink.io/enetwork')
  assert.equal(error.reason, 'api_key_required')
  assert.match(
    error.hint,
    /the free one works.*dashboard\.microlink\.io\/signup.*microlink_login/
  )
})

test('a function without a key asks for one, and says the SEO and X actions need a paid plan', async t => {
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
  assert.equal(error.reason, 'api_key_required')
  assert.equal(error.capability, undefined)
  assert.equal(error.upgrade, undefined)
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

test('microlink_search keeps its results when some pages fail', async t => {
  const data = {
    content: '<h1>Page</h1>',
    markdown: '# Page',
    results: [
      { title: 'Blocked', url: 'https://blocked.example' },
      { title: 'Example', url: 'https://example.com' },
      { title: 'No address' }
    ]
  }
  const { call, requests } = await connect(t, {
    answer: params => {
      const isPage = [...params.keys()].some(key => key.startsWith('data.'))
      return isPage && params.get('url') !== 'https://example.com'
        ? Response.json(
          { status: 'fail', code: 'EPROXYNEEDED', message: 'Blocked' },
          { status: 403 }
        )
        : Response.json({ status: 'success', data })
    }
  })
  const search = options =>
    call('microlink_search', { query: 'example', apiKey: 'key', ...options })

  const both = await search({ html: true, markdown: true })
  const failed = {
    html: null,
    htmlError: 'EPROXYNEEDED',
    markdown: null,
    markdownError: 'EPROXYNEEDED'
  }
  const { results, ...page } = both.structuredContent.data
  assert.deepEqual(
    Object.fromEntries(Object.keys(failed).map(key => [key, page[key]])),
    failed
  )
  assert.deepEqual(results, [
    { title: 'Blocked', url: 'https://blocked.example', ...failed },
    {
      title: 'Example',
      url: 'https://example.com',
      html: '<h1>Page</h1>',
      markdown: '# Page'
    },
    { title: 'No address' }
  ])

  requests.length = 0
  const html = await search({ html: true })
  assert.deepEqual(Object.keys(JSON.parse(html.content[0].text).results[1]), [
    'title',
    'url',
    'html'
  ])
  assert.equal(requests.length, 4)

  requests.length = 0
  await search({})
  assert.equal(requests.length, 1)
})

const SEARCH_DATA = {
  content: '<h1>Page</h1>',
  markdown: '# Page',
  results: ['a', 'b', 'c'].map(name => ({ url: `https://${name}.example` }))
}

test('microlink_search reads the results page first, then one format at a time', async t => {
  let running = 0
  const steps = []
  const { call } = await connect(t, {
    answer: async params => {
      const format = ['content', 'markdown'].find(field =>
        params.has(`data.${field}.attr`)
      )
      running++
      await new Promise(resolve => setTimeout(resolve, 5))
      steps.push(`${format ?? 'search'} ${running}`)
      await new Promise(resolve => setTimeout(resolve, 5))
      running--
      return Response.json({ status: 'success', data: SEARCH_DATA })
    }
  })
  await call('microlink_search', {
    query: 'example',
    apiKey: 'key',
    html: true,
    markdown: true
  })
  assert.deepEqual(steps, [
    'search 1',
    'content 1',
    ...Array(3).fill('content 3'),
    'markdown 1',
    ...Array(3).fill('markdown 3')
  ])
})

test('microlink_search cuts the pages of a long answer and never its results', async t => {
  const lengths = { 'https://a.example': 400_000, 'https://b.example': 90_000 }
  const page = url => '"é\n<p>'.repeat(20_000).slice(0, lengths[url] ?? 500)
  const { call } = await connect(t, {
    answer: params => {
      const text = page(params.get('url'))
      return Response.json({
        status: 'success',
        data: {
          content: text,
          markdown: text,
          results: SEARCH_DATA.results,
          relatedSearches: [{ query: 'last' }]
        }
      })
    }
  })
  const { content, structuredContent } = await call('microlink_search', {
    query: 'example',
    apiKey: 'key',
    html: true,
    markdown: true
  })
  const data = JSON.parse(content[0].text)
  assert.equal(structuredContent.truncated, undefined)
  assert.ok(content[0].text.length <= MAX_TEXT_RESULT_LENGTH)
  assert.ok(content[0].text.length > MAX_TEXT_RESULT_LENGTH - 1000)
  assert.deepEqual(data.relatedSearches, [{ query: 'last' }])
  assert.deepEqual(
    data.results.map(({ url }) => url),
    SEARCH_DATA.results.map(({ url }) => url)
  )
  const [a, b, c] = data.results
  for (const format of ['html', 'markdown']) {
    const flag = `${format}Truncated`
    assert.deepEqual(
      [data, a, b, c].map(item => item[flag]),
      [undefined, true, true, undefined]
    )
    assert.equal(c[format], page('https://c.example'))
    assert.ok(a[format].length > 20_000)
    assert.ok(Math.abs(a[format].length - b[format].length) < 10)
  }
})

test('microlink_search cuts a long results page next to pages that failed or have no address', async t => {
  const { call } = await connect(t, {
    answer: params =>
      params.get('url') === 'https://a.example/'
        ? Response.json(
          { status: 'fail', code: 'EPROXYNEEDED' },
          { status: 403 }
        )
        : Response.json({
          status: 'success',
          data: {
            markdown: 'x'.repeat(MAX_TEXT_RESULT_LENGTH * 2),
            results: [{ url: 'https://a.example/' }, { value: 'no address' }]
          }
        })
  })
  const { content } = await call('microlink_search', {
    query: 'example',
    apiKey: 'key',
    markdown: true
  })
  const { markdown, ...rest } = JSON.parse(content[0].text)
  assert.ok(markdown.length > MAX_TEXT_RESULT_LENGTH - 1000)
  assert.deepEqual(rest, {
    results: [
      {
        url: 'https://a.example/',
        markdown: null,
        markdownError: 'EPROXYNEEDED'
      },
      { value: 'no address' }
    ],
    markdownTruncated: true
  })
})

test('shareSpace fits when every text is cut, and leaves an answer that fits alone', () => {
  const build = length => {
    const results = Array.from({ length: 50 }, () => ({
      html: 'x'.repeat(length)
    }))
    return { value: { results }, texts: results.map(item => [item, 'html']) }
  }
  const long = build(MAX_TEXT_RESULT_LENGTH)
  shareSpace(long.value, long.texts)
  assert.ok(toResultText(long.value).length <= MAX_TEXT_RESULT_LENGTH)
  assert.ok(long.value.results.every(({ htmlTruncated }) => htmlTruncated))

  const empty = build(0)
  const room = MAX_TEXT_RESULT_LENGTH - toResultText(empty.value).length
  const full = build(Math.floor(room / 50))
  const before = structuredClone(full.value)
  shareSpace(full.value, full.texts)
  assert.deepEqual(full.value, before)
})

const searchHandler = fetch => {
  let handler
  const registerTool = (name, config, callback) => {
    handler = callback
  }
  registerSearch({ registerTool }, { fetch })
  return handler
}

const SEARCH_BOTH = {
  query: 'example',
  apiKey: 'key',
  html: true,
  markdown: true
}

for (const [step, cancelledAt, sent] of [
  ['the results page', 2, 2],
  ['the results', 3, 5]
]) {
  test(`microlink_search stops when it is cancelled while it reads ${step}`, async () => {
    const controller = new AbortController()
    let requests = 0
    const handler = searchHandler(async () => {
      if (++requests < cancelledAt) {
        return Response.json({ status: 'success', data: SEARCH_DATA })
      }
      controller.abort()
      throw controller.signal.reason
    })
    const result = await handler(SEARCH_BOTH, { signal: controller.signal })
    assert.equal(result.isError, true)
    assert.equal(requests, sent)
  })
}

test('microlink_search keeps its results when a page fails in a call that cannot be cancelled', async () => {
  let requests = 0
  const handler = searchHandler(async () => {
    if (++requests > 1) throw new TypeError('fetch failed')
    return Response.json({ status: 'success', data: SEARCH_DATA })
  })
  const { isError, structuredContent } = await handler(SEARCH_BOTH)
  assert.notEqual(isError, true)
  assert.equal(structuredContent.data.results.length, 3)
  assert.equal(structuredContent.data.htmlError, 'EFATALCLIENT')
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
    html: true,
    payload: JSON.parse('{"__proto__":{"x":1},"quote":"\'`$\\n"}')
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
    assert.deepEqual(await fn({ page: 1, device: 'x' }), {
      device: 'x',
      ...args
    })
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
