'use strict'

const { default: test } = require('ava')
const proxyquire = require('proxyquire').noCallThru()

const createModule = mqlFn => proxyquire('../src', { '@microlink/mql': mqlFn })

const mqlStub =
  (capturedCalls = []) =>
    async (url, opts, httpOpts) => {
      capturedCalls.push({ url, opts, httpOpts })
      if (opts && opts.data && opts.data.markdown) {
        return { data: { markdown: '# page' } }
      }
      if (opts && opts.data) {
        return { data: { content: '<html>page</html>' } }
      }
      return {
        data: {
          results: [
            { url: 'https://example.com/1', title: 'Result 1' },
            { url: 'https://example.com/2', title: 'Result 2' }
          ]
        }
      }
    }

test('omits page on the first request', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  await google('test')

  const url = new URL(calls[0].url)
  t.is(url.searchParams.get('page'), null)
})

test('page option is forwarded', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  await google('test', { page: 2 })

  const url = new URL(calls[0].url)
  t.is(url.searchParams.get('page'), '2')
})

test('merges context opts with per-call opts', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({
    endpoint: 'https://custom.api'
  })

  await google('test', { timeout: 5000 })

  t.like(calls[0].opts, { endpoint: 'https://custom.api', timeout: 5000 })
})

test('headers and signal travel as HTTP options on every request, never as query params', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({
    headers: { 'x-context': 'ctx' }
  })
  const { signal } = new AbortController()
  const headers = { 'x-microlink-tool': 'search' }

  const page = await google('test', { headers, signal })
  await page.html()
  await page.markdown()
  await page.results[0].html()
  await page.next()

  t.is(calls.length, 5)
  for (const call of calls) {
    t.deepEqual(call.httpOpts, { headers, signal })
    t.false('headers' in call.opts)
    t.false('signal' in call.opts)
  }
})

test('fetch travels as an HTTP option on every request, never as a query param', async t => {
  const calls = []
  const fetch = () => {}
  const google = createModule(mqlStub(calls))({ fetch })

  const page = await google('test')
  await page.html()
  await page.results[0].markdown()
  await page.next()

  t.is(calls.length, 4)
  for (const call of calls) {
    t.is(call.httpOpts.fetch, fetch)
    t.false('fetch' in call.opts)
  }
})

test('context headers apply when the call passes none', async t => {
  const calls = []
  const headers = { 'x-context': 'ctx' }
  const google = createModule(mqlStub(calls))({ headers })

  await google('test')

  t.deepEqual(calls[0].httpOpts, { headers })
})

test('a context signal aborts every request of the call', async t => {
  const calls = []
  const { signal } = new AbortController()
  const google = createModule(mqlStub(calls))({ signal })

  const page = await google('test')
  await page.next()

  t.is(calls.length, 2)
  for (const call of calls) t.deepEqual(call.httpOpts, { signal })
})

test('sends empty HTTP options when there are no headers or signal', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  await google('test')

  t.deepEqual(calls[0].httpOpts, {})
})

test('per-call opts override context opts', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({ timeout: 1000 })

  await google('test', { timeout: 5000 })

  t.is(calls[0].opts.timeout, 5000)
})

test('returns mapped results with original properties', async t => {
  const google = createModule(mqlStub())({})

  const page = await google('test')

  t.is(page.results.length, 2)
  t.is(page.results[0].url, 'https://example.com/1')
  t.is(page.results[0].title, 'Result 1')
  t.is(page.results[1].url, 'https://example.com/2')
})

test('page html() fetches Google SERP HTML lazily', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page = await google('test query')
  const html = await page.html()

  t.is(html, '<html>page</html>')
  t.is(calls[1].url, 'https://www.google.com/search?q=test%20query')
  t.deepEqual(calls[1].opts.data, { content: { attr: 'html' } })
})

test('result html() fetches content from result URL', async t => {
  const calls = []
  const mqlFn = async (url, opts) => {
    calls.push({ url, opts })
    if (opts && opts.data) {
      return { data: { content: '<div>article</div>' } }
    }
    return {
      data: {
        results: [{ url: 'https://example.com/article', title: 'Article' }]
      }
    }
  }
  const google = createModule(mqlFn)({})

  const page = await google('test')
  const html = await page.results[0].html()

  t.is(html, '<div>article</div>')
  t.is(calls[1].url, 'https://example.com/article')
  t.deepEqual(calls[1].opts.data, { content: { attr: 'html' } })
})

test('page markdown() fetches Google SERP markdown lazily', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page = await google('test query')
  const markdown = await page.markdown()

  t.is(markdown, '# page')
  t.is(calls[1].url, 'https://www.google.com/search?q=test%20query')
  t.deepEqual(calls[1].opts.data, { markdown: { attr: 'markdown' } })
})

test('result markdown() fetches content from result URL', async t => {
  const calls = []
  const mqlFn = async (url, opts) => {
    calls.push({ url, opts })
    if (opts && opts.data && opts.data.markdown) {
      return { data: { markdown: '# article' } }
    }
    if (opts && opts.data) {
      return { data: { content: '<div>article</div>' } }
    }
    return {
      data: {
        results: [{ url: 'https://example.com/article', title: 'Article' }]
      }
    }
  }
  const google = createModule(mqlFn)({})

  const page = await google('test')
  const markdown = await page.results[0].markdown()

  t.is(markdown, '# article')
  t.is(calls[1].url, 'https://example.com/article')
  t.deepEqual(calls[1].opts.data, { markdown: { attr: 'markdown' } })
})

test('next() requests page 2', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page1 = await google('test')
  await page1.next()

  const url = new URL(calls[1].url)
  t.is(url.searchParams.get('page'), '2')
})

test('next() preserves all URL params', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page1 = await google('test', {
    period: 'week',
    location: 'fr',
    limit: 5
  })
  await page1.next()

  const url = new URL(calls[1].url)
  t.is(url.searchParams.get('period'), 'week')
  t.is(url.pathname, '/test/5/fr')
})

test('filters travel in the search address and next() keeps them', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})
  const filters = {
    from: '2026-11-01',
    to: '2026-11-30',
    include: ['github.com', 'news.ycombinator.com'],
    exclude: 'gist.github.com'
  }

  const page1 = await google('test', filters)
  const page2 = await page1.next()
  await page2.next()

  const search =
    '?from=2026-11-01&to=2026-11-30&include=github.com&include=news.ycombinator.com&exclude=gist.github.com'
  t.deepEqual(
    calls.map(({ url }) => new URL(url).search),
    [search, `${search}&page=2`, `${search}&page=3`]
  )
  for (const { opts } of calls) t.deepEqual(opts, {})
})

test('chained next() increments page', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page1 = await google('test')
  const page2 = await page1.next()
  await page2.next()

  const url = new URL(calls[2].url)
  t.is(url.searchParams.get('page'), '3')
})

test('type option sets type query param', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  await google('test', { type: 'news' })

  const url = new URL(calls[0].url)
  t.is(url.searchParams.get('type'), 'news')
})

test('results with url field get html()', async t => {
  const calls = []
  const mqlFn = async (url, opts) => {
    calls.push({ url, opts })
    if (opts && opts.data) {
      return { data: { content: '<div>news</div>' } }
    }
    return {
      data: {
        results: [
          {
            title: 'News',
            url: 'https://example.com/news',
            description: 'text'
          }
        ]
      }
    }
  }
  const google = createModule(mqlFn)({})

  const page = await google('test', { type: 'news' })
  const html = await page.results[0].html()

  t.is(html, '<div>news</div>')
  t.is(calls[1].url, 'https://example.com/news')
})

test('results without link skip html()', async t => {
  const mqlFn = async () => ({
    data: {
      results: [{ value: 'suggestion' }]
    }
  })
  const google = createModule(mqlFn)({})

  const page = await google('test', { type: 'autocomplete' })

  t.is(page.results[0].value, 'suggestion')
  t.is(page.results[0].html, undefined)
  t.is(page.results[0].markdown, undefined)
})

test('html: true resolves page and result html to strings', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page = await google('test', { html: true })

  t.is(page.html, '<html>page</html>')
  t.is(page.results[0].html, '<html>page</html>')
  t.is(typeof page.next, 'function')
  t.is(calls[0].opts.html, undefined)
})

test('markdown: true resolves page and result markdown to strings', async t => {
  const calls = []
  const google = createModule(mqlStub(calls))({})

  const page = await google('test', { markdown: true })

  t.is(page.markdown, '# page')
  t.is(page.results[0].markdown, '# page')
  t.is(typeof page.next, 'function')
  t.is(calls[0].opts.markdown, undefined)
})

test('exposes the last mql response', async t => {
  const response = { headers: { 'content-length': '99' }, url: 'https://api' }
  const mqlFn = async () => ({
    data: { results: [] },
    response
  })
  const google = createModule(mqlFn)({})

  await google('test')

  t.is(google.last.response, response)
})

test('extra data fields are forwarded to page', async t => {
  const mqlFn = async () => ({
    data: {
      results: [{ url: 'https://example.com', title: 'Test' }],
      knowledgeGraph: { title: 'Test', type: 'Thing' },
      peopleAlsoAsk: [{ question: 'What?' }]
    }
  })
  const google = createModule(mqlFn)({})

  const page = await google('test')

  t.deepEqual(page.knowledgeGraph, { title: 'Test', type: 'Thing' })
  t.deepEqual(page.peopleAlsoAsk, [{ question: 'What?' }])
})

const WEBHOOK = { webhook: 'https://example.com/microlink' }

const detachStub = answer => {
  const plain = []
  const detached = []
  const mqlFn = mqlStub(plain)
  mqlFn.detached = async (url, opts, httpOpts) => {
    const result = await mqlStub(detached)(url, opts, httpOpts)
    return answer?.(url, opts) ?? result
  }
  return { mqlFn, plain, detached }
}

const PENDING = { status: 'pending', response: { statusCode: 202 } }

test('detach: true waits for the page, and next, html and markdown keep it', async t => {
  const { mqlFn, plain, detached } = detachStub()
  const google = createModule(mqlFn)({})

  const page = await google('test', { detach: true, from: '2026-11-01' })
  t.is(page.results.length, 2)
  const second = await page.next()
  t.is(second.results.length, 2)
  t.is(await second.html(), '<html>page</html>')
  t.is(await second.results[0].markdown(), '# page')

  t.is(plain.length, 0)
  t.deepEqual(
    detached.map(({ opts }) => opts.detach),
    [true, true, true, true]
  )
  const { searchParams } = new URL(detached[1].url)
  t.is(searchParams.get('page'), '2')
  t.is(searchParams.get('from'), '2026-11-01')
})

test('detach set on the client applies to every search, and a call can turn it off', async t => {
  const { mqlFn, plain, detached } = detachStub()
  const google = createModule(mqlFn)({ detach: true })

  await google('test')
  t.is(detached.length, 1)
  await google('test', { detach: false })
  t.is(plain.length, 1)
})

test('a search queued with a webhook resolves undefined, so it has no next', async t => {
  const { mqlFn, plain, detached } = detachStub(() => PENDING)
  const google = createModule(mqlFn)({})

  const page = await google('test', {
    detach: WEBHOOK,
    html: true,
    markdown: true
  })
  t.is(page, undefined)
  t.throws(() => page.next(), { instanceOf: TypeError })
  t.is(google.last.response.statusCode, 202)
  t.is(plain.length, 0)
  t.is(detached.length, 1)
  t.deepEqual(detached[0].opts.detach, WEBHOOK)
})

test('a cached page of a webhook search comes back, and what is not cached is undefined', async t => {
  const { mqlFn, detached } = detachStub((url, opts) =>
    opts.data || new URL(url).searchParams.has('page') ? PENDING : undefined
  )
  const google = createModule(mqlFn)({})

  const page = await google('test', { detach: WEBHOOK })
  t.is(page.results.length, 2)
  t.is(await page.next(), undefined)
  t.is(await page.html(), undefined)
  t.is(await page.results[0].markdown(), undefined)
  t.true(detached.every(({ opts }) => opts.detach === WEBHOOK))
})
