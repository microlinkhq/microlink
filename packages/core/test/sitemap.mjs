import { fileURLToPath } from 'url'
import $ from 'tinyspawn'
import test from 'ava'
import path from 'path'

import { BLOCKED, OUT_OF_TIME, SITE, createSite, serveAnswer, serveSitemap } from './helpers/sitemap-api.mjs'
import create from '../src/main.mjs'
import Paged from '../src/paged.js'
import { isPartial, leastTotal } from 'microlink.io/sitemap'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const bin = path.join(root, 'bin/index.js')

const urls = pages => pages.map(({ url }) => url)

const limits = requests => requests.map(params => Number(params['sitemap.limit']))

const broken = name => ({
  url: `${SITE}/${name}.xml`,
  message: 'The sitemap answered 404'
})

test('`await` joins every page of a site that takes 3 calls', async t => {
  const pages = createSite(120_000)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    errorsOf: call => [broken('old'), broken(`only-in-${call}`)]
  })
  const sitemap = await create({ endpoint }).sitemap(SITE)
  t.deepEqual(Object.keys(sitemap).sort(), ['errors', 'pages', 'total'])
  t.is(sitemap.total, 120_000)
  t.deepEqual(sitemap.pages, pages)
  t.deepEqual(sitemap.errors, [
    broken('old'),
    broken('only-in-1'),
    broken('only-in-2'),
    broken('only-in-3')
  ])
  t.deepEqual(limits(requests), [50_000, 50_000, 50_000])
  t.is(requests[0]['sitemap.cursor'], undefined)
})

test('`source` says when a part of the list is only the links of the page', async t => {
  const pages = createSite(6)
  const sources = [
    { of: ['sitemap', 'sitemap', 'sitemap'], expected: 'sitemap' },
    { of: ['links', 'links', 'links'], expected: 'links' },
    { of: ['links', 'sitemap', 'sitemap'], expected: 'links' },
    { of: ['sitemap', 'links', undefined], expected: 'links' },
    { of: ['sitemap', undefined, undefined], expected: 'sitemap' }
  ]
  for (const { of, expected } of sources) {
    const { endpoint } = await serveSitemap(t, {
      pages,
      answerSize: 2,
      sourceOf: call => of[(call - 1) % of.length]
    })
    const list = create({ endpoint }).sitemap(SITE)
    t.is(list.source, undefined)
    const seen = []
    for await (const { url } of list) seen.push(url)
    t.deepEqual(seen, urls(pages))
    t.is(list.source, expected)
    const joined = await create({ endpoint }).sitemap(SITE)
    t.is(joined.source, expected)
    t.deepEqual(joined.pages, pages)
  }
})

test('`source` of a list starts over with each read', async t => {
  const { endpoint } = await serveSitemap(t, {
    pages: createSite(2),
    sourceOf: call => (call === 1 ? 'links' : 'sitemap')
  })
  const list = create({ endpoint }).sitemap(SITE, { force: true })
  for await (const page of list) t.truthy(page.url)
  t.is(list.source, 'links')
  for await (const page of list) t.truthy(page.url)
  t.is(list.source, 'sitemap')
})

test('an answer without `source` leaves it out', async t => {
  const { endpoint } = await serveSitemap(t, { pages: createSite(2) })
  const list = create({ endpoint }).sitemap(SITE)
  t.false('source' in (await list))
  t.is(list.source, undefined)
})

test('`limit` is the total wanted and takes one call when it fits', async t => {
  const pages = createSite(300)
  const { requests, endpoint } = await serveSitemap(t, { pages })
  const sitemap = await create({ endpoint }).sitemap(SITE, { limit: 100 })
  t.deepEqual(sitemap.pages, pages.slice(0, 100))
  t.is(sitemap.total, 300)
  t.deepEqual(limits(requests), [100])
})

test('`limit` holds when the answers stop before it', async t => {
  const pages = createSite(300)
  const { requests, endpoint } = await serveSitemap(t, { pages, answerSize: 40 })
  const sitemap = await create({ endpoint }).sitemap(SITE, { limit: 100 })
  t.deepEqual(sitemap.pages, pages.slice(0, 100))
  t.deepEqual(limits(requests), [100, 60, 20])
})

test('a `limit` over 50,000 is split, and never asks for more than is left', async t => {
  const { requests, endpoint } = await serveSitemap(t, {
    pages: createSite(60_001)
  })
  const { pages } = await create({ endpoint }).sitemap(SITE, { limit: 60_000 })
  t.is(pages.length, 60_000)
  t.deepEqual(limits(requests), [50_000, 10_000])
})

test('a `limit` the API refuses rejects with its error', async t => {
  const { requests, endpoint } = await serveSitemap(t, { pages: createSite(3) })
  const client = create({ endpoint })
  for (const limit of [0, -1, 1.5, 50_000.5, 'many', '', true, NaN]) {
    const error = await t.throwsAsync(async () => client.sitemap(SITE, { limit }))
    t.is(error.code, 'EINVALQUERY')
  }
  t.is(requests.length, 8)
})

test('`for await` asks for the next pages only when the current ones run out', async t => {
  const pages = createSite(5)
  const { requests, endpoint } = await serveSitemap(t, { pages, answerSize: 2 })
  const seen = []
  const callsWhenSeen = []
  for await (const page of create({ endpoint }).sitemap(SITE)) {
    seen.push(page)
    callsWhenSeen.push(requests.length)
  }
  t.deepEqual(seen, pages)
  t.deepEqual(callsWhenSeen, [1, 1, 2, 2, 3])
})

test('leaving the loop stops the requests, even on the last page of an answer', async t => {
  const { requests, endpoint } = await serveSitemap(t, {
    pages: createSite(5),
    answerSize: 2
  })
  const seen = []
  for await (const { url } of create({ endpoint }).sitemap(SITE)) {
    seen.push(url)
    if (seen.length === 2) break
  }
  await new Promise(resolve => setTimeout(resolve, 50))
  t.is(requests.length, 1)
})

test('`for await` honors `limit`', async t => {
  const pages = createSite(10)
  const { requests, endpoint } = await serveSitemap(t, { pages, answerSize: 2 })
  const seen = []
  for await (const page of create({ endpoint }).sitemap(SITE, { limit: 3 })) {
    seen.push(page)
  }
  t.deepEqual(seen, pages.slice(0, 3))
  t.is(requests.length, 2)
})

test('a later call that fails rejects `await`, and `for await` gives the earlier pages first', async t => {
  const pages = createSite(5)
  const site = { pages, answerSize: 2, failAt: 2 }
  const joined = await serveSitemap(t, site)
  const error = await t.throwsAsync(async () =>
    create({ endpoint: joined.endpoint }).sitemap(SITE)
  )
  t.is(error.code, 'EUNREACHABLE')

  const walked = await serveSitemap(t, site)
  const seen = []
  const walkError = await t.throwsAsync(async () => {
    for await (const page of create({ endpoint: walked.endpoint }).sitemap(SITE)) {
      seen.push(page)
    }
  })
  t.is(walkError.code, 'EUNREACHABLE')
  t.deepEqual(seen, pages.slice(0, 2))
})

test('the filters, the client options and `cursor` travel in every call', async t => {
  const { requests, endpoint } = await serveSitemap(t, {
    pages: createSite(3),
    answerSize: 2
  })
  await create({ endpoint }).sitemap(SITE, {
    include: ['/p/*', '/q/*'],
    exclude: '/p/old',
    subdomains: true,
    ttl: '1d'
  })
  const sent = {
    url: SITE,
    meta: 'false',
    ttl: '1d',
    'sitemap.include.0': '/p/*',
    'sitemap.include.1': '/q/*',
    'sitemap.exclude': '/p/old',
    'sitemap.subdomains': 'true',
    'sitemap.limit': '50000'
  }
  const [first, { 'sitemap.cursor': cursor, ...second }] = requests
  t.deepEqual(first, sent)
  t.deepEqual(second, sent)
  t.is(typeof cursor, 'string')
})

test('the options also come from the client, and in their `sitemap` spellings', async t => {
  const { requests, endpoint } = await serveSitemap(t, { pages: createSite(3) })
  const filters = { include: '/p/*', subdomains: true, limit: 2 }
  const sent = {
    'sitemap.include': '/p/*',
    'sitemap.subdomains': 'true',
    'sitemap.limit': '2'
  }
  const calls = [
    create({ endpoint, ...filters }).sitemap(SITE),
    create({ endpoint, sitemap: filters }).sitemap(SITE),
    create({ endpoint }).sitemap(SITE, { sitemap: filters }),
    create({ endpoint }).sitemap(SITE, {
      'sitemap.include': '/p/*',
      'sitemap.subdomains': true,
      'sitemap.limit': 2
    })
  ]
  for (const call of calls) {
    requests.length = 0
    t.is((await call).pages.length, 2)
    t.deepEqual(requests, [{ url: SITE, meta: 'false', ...sent }])
  }
})

test('a `sitemap.cursor` starts the list from there', async t => {
  const pages = createSite(5)
  const { requests, endpoint } = await serveSitemap(t, { pages, answerSize: 2 })
  const client = create({ endpoint })
  await client.sitemap(SITE, { limit: 2 })
  await client.sitemap(SITE, { limit: 3 })
  const cursor = Buffer.from(JSON.stringify({ after: pages[2].url })).toString(
    'base64url'
  )
  requests.length = 0
  const sitemap = await client.sitemap(SITE, { sitemap: { cursor } })
  t.deepEqual(sitemap.pages, pages.slice(3))
  t.is(requests[0]['sitemap.cursor'], cursor)
})

test('an answer without a `sitemap` is read as a queued one', async t => {
  const { endpoint } = await serveAnswer(t, { status: 'success', data: {} })
  const sitemap = () => create({ endpoint }).sitemap(SITE)
  t.is(await sitemap(), undefined)
  const error = await t.throwsAsync(async () => {
    for await (const { url } of sitemap()) t.fail(url)
  })
  t.is(error.code, 'EDETACHED')
})

test('the Markdown `exclude` of the client is not read as paths', async t => {
  const { requests, endpoint } = await serveSitemap(t, { pages: createSite(1) })
  await create({ endpoint, exclude: 'nav' }).sitemap(SITE)
  t.is(requests[0]['sitemap.exclude'], undefined)
})

test('it works as any other promise, and awaiting it twice asks once', async t => {
  const pages = createSite(2)
  const { requests, endpoint } = await serveSitemap(t, { pages })
  const answer = create({ endpoint }).sitemap(SITE)
  t.true(answer instanceof Promise)
  t.is(requests.length, 0)
  const [first, second] = await Promise.all([answer, answer.finally(() => {})])
  t.deepEqual(urls(first.pages), urls(pages))
  t.is(second, first)
  t.is(requests.length, 1)
  t.is(await create({ endpoint }).sitemap('nope').catch(error => error.code), 'EINVALURLCLIENT')
})

const WEBHOOK = { webhook: 'https://example.com/microlink' }

const DOTTED_WEBHOOK = { 'detach.webhook': WEBHOOK.webhook }

test('a webhook takes the first answer only when it is queued', async t => {
  const pages = createSite(5)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 2,
    isQueued: params => params.has('detach.webhook')
  })
  const client = create({ endpoint, apiKey: 'secret' })
  t.is(await client.sitemap(SITE, { detach: WEBHOOK }), undefined)
  t.is(requests.length, 1)
})

test('with a webhook, a first answer that is cached is followed by the rest of the pages', async t => {
  const pages = createSite(5)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 2,
    isQueued: params =>
      params.has('detach.webhook') && params.has('sitemap.cursor')
  })
  const client = create({ endpoint, apiKey: 'secret' })
  for (const options of [{ detach: WEBHOOK }, DOTTED_WEBHOOK]) {
    requests.length = 0
    const sitemap = await client.sitemap(SITE, options)
    t.deepEqual(sitemap.pages, pages)
    t.is(requests[0]['detach.webhook'], WEBHOOK.webhook)
    t.deepEqual(
      requests.slice(1).map(params => [params.detach, params['detach.webhook']]),
      [['true', undefined], ['true', undefined]]
    )
  }
})

test('the webhook of a call wins over the one of the client, in either spelling', async t => {
  const { requests, endpoint } = await serveSitemap(t, { pages: createSite(1) })
  const other = 'https://example.com/other'
  const byDotted = create({ endpoint, apiKey: 'secret', ...DOTTED_WEBHOOK })
  const byNested = create({ endpoint, apiKey: 'secret', detach: WEBHOOK })
  await byDotted.sitemap(SITE, { detach: false })
  await byNested.sitemap(SITE, { 'detach.webhook': other })
  await byDotted.sitemap(SITE, { detach: { webhook: other } })
  await byDotted.sitemap(SITE)
  t.deepEqual(
    requests.map(params => [params.detach, params['detach.webhook']]),
    [
      ['false', undefined],
      [undefined, other],
      [undefined, other],
      [undefined, WEBHOOK.webhook]
    ]
  )
})

test('looping over a queued call throws, instead of ending like an empty site', async t => {
  const { requests, endpoint } = await serveSitemap(t, {
    pages: createSite(5),
    isQueued: params => params.has('detach.webhook')
  })
  const byCall = create({ endpoint, apiKey: 'secret' })
  const byClient = create({ endpoint, apiKey: 'secret', detach: WEBHOOK })
  for (const sitemap of [
    byCall.sitemap(SITE, { detach: WEBHOOK }),
    byClient.sitemap(SITE)
  ]) {
    const error = await t.throwsAsync(async () => {
      for await (const page of sitemap) t.fail(page.url)
    })
    t.is(error.code, 'EDETACHED')
  }
  t.is(requests.length, 2)
})

test('a later answer without pages throws, in both forms', async t => {
  const { endpoint } = await serveSitemap(t, {
    pages: createSite(5),
    answerSize: 2,
    isQueued: params => params.has('sitemap.cursor')
  })
  const sitemap = () => create({ endpoint }).sitemap(SITE)
  const joined = await t.throwsAsync(async () => sitemap())
  t.is(joined.code, 'EDETACHED')
  const seen = []
  const looped = await t.throwsAsync(async () => {
    for await (const { url } of sitemap()) seen.push(url)
  })
  t.is(looped.code, 'EDETACHED')
  t.is(seen.length, 2)
})

const forced = requests => requests.map(({ force }) => force === 'true')

test('a partial call is repeated before its cursor is followed, in both forms', async t => {
  const pages = createSite(60)
  for (const partial of [1, 2, 6]) {
    const stub = { pages, answerSize: 10, isPartialAt: call => call === partial }
    const joined = await serveSitemap(t, stub)
    const sitemap = await create({ endpoint: joined.endpoint }).sitemap(SITE)
    t.deepEqual(sitemap, { total: pages.length, pages, errors: [] })
    t.is(joined.requests.length, 7)
    t.deepEqual(
      forced(joined.requests),
      [1, 2, 3, 4, 5, 6, 7].map(call => call === partial + 1)
    )
    t.deepEqual(limits(joined.requests), Array(7).fill(50_000))

    const looped = await serveSitemap(t, stub)
    const seen = []
    for await (const page of create({ endpoint: looped.endpoint }).sitemap(SITE)) {
      seen.push(page)
    }
    t.deepEqual(seen, pages)
  }
})

test('a site that is always partial has 3 repeats in total, and its errors say so', async t => {
  const pages = createSite(90)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 10,
    isPartialAt: () => true
  })
  const sitemap = await create({ endpoint }).sitemap(SITE)
  t.is(sitemap.pages.length, 30)
  t.deepEqual(sitemap.errors, [OUT_OF_TIME])
  t.is(requests.length, 6)
})

test('when every repeat is partial, the walk goes on with the most complete answer', async t => {
  const pages = createSite(12)
  const readBy = { 1: 3, 2: 9, 3: 6, 4: 3 }
  let calls = 0
  const list = new Paged({
    items: 'pages',
    size: 100,
    isPartial: ({ errors }) => errors.length > 0,
    ask: async ({ cursor }) => {
      if (cursor) return { total: 12, pages: pages.slice(9), cursor: null, errors: [] }
      const total = readBy[++calls]
      return { total, pages: pages.slice(0, total), cursor: 'next', errors: [OUT_OF_TIME] }
    }
  })
  t.deepEqual(await list, { total: 12, pages, errors: [OUT_OF_TIME] })
  t.is(calls, 4)
})

test('a repeat that answers without pages throws', async t => {
  const list = new Paged({
    items: 'pages',
    size: 100,
    isPartial,
    ask: async ({ repeat }) =>
      repeat
        ? undefined
        : { total: 2, pages: createSite(1), cursor: 'next', errors: [OUT_OF_TIME] }
  })
  const error = await t.throwsAsync(async () => list)
  t.is(error.code, 'EDETACHED')
})

test('a repeat with a lower `total` never wins by having fewer errors', async t => {
  const list = new Paged({
    items: 'pages',
    size: 100,
    isPartial,
    ask: async ({ cursor, repeat }) => {
      if (cursor) return { total: 3, pages: createSite(3).slice(2), cursor: null, errors: [] }
      return repeat
        ? { total: 1, pages: createSite(1), cursor: 'next', errors: [] }
        : { total: 3, pages: createSite(2), cursor: 'next', errors: [OUT_OF_TIME] }
    }
  })
  t.deepEqual(await list, { total: 3, pages: createSite(3), errors: [OUT_OF_TIME] })
})

test('a partial call is not repeated when no cursor is followed', async t => {
  const pages = createSite(30)
  const isPartialAt = () => true
  const small = await serveSitemap(t, { pages, isPartialAt })
  const { errors } = await create({ endpoint: small.endpoint }).sitemap(SITE)
  t.deepEqual(errors, [OUT_OF_TIME])
  t.is(small.requests.length, 1)

  const enough = await serveSitemap(t, { pages, isPartialAt })
  await create({ endpoint: enough.endpoint }).sitemap(SITE, { limit: 5 })
  t.is(enough.requests.length, 1)
})

test('errors that a repeat does not clear are not repeated', async t => {
  const errors = [
    'Only 500 sitemaps are read per request. Not read: 1,200',
    'Some sitemap addresses are not valid. Not listed: 4',
    'The sitemap answered 503'
  ].map(message => ({ url: SITE, message }))
  const pages = createSite(30)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 10,
    errorsOf: () => errors
  })
  t.deepEqual(await create({ endpoint }).sitemap(SITE), {
    total: pages.length,
    pages,
    errors
  })
  t.is(requests.length, 3)
})

test('a repeat that the site blocks never replaces a longer answer', async t => {
  const pages = createSite(60)
  for (const detach of [undefined, true]) {
    const recovers = await serveSitemap(t, {
      pages,
      answerSize: 10,
      isPartialAt: call => call === 2,
      isBlockedAt: call => call === 3
    })
    const options = { ...(detach && { detach }) }
    const client = create({ endpoint: recovers.endpoint, apiKey: 'secret' })
    t.deepEqual(await client.sitemap(SITE, options), {
      total: pages.length,
      pages,
      errors: []
    })
    t.is(recovers.requests.length, 8)
  }

  const blocked = await serveSitemap(t, {
    pages,
    answerSize: 10,
    isPartialAt: call => call === 1,
    isBlockedAt: call => [2, 3, 4].includes(call)
  })
  const sitemap = await create({ endpoint: blocked.endpoint }).sitemap(SITE)
  t.true(sitemap.pages.length > 10)
  t.deepEqual(sitemap.errors, [OUT_OF_TIME])
})

test('a next call that the site blocks is repeated, instead of ending the list', async t => {
  const pages = createSite(60)
  const stub = { pages, answerSize: 10, isBlockedAt: call => call === 3 }
  for (const detach of [undefined, true]) {
    const { requests, endpoint } = await serveSitemap(t, stub)
    const list = create({ endpoint, apiKey: 'secret' }).sitemap(SITE, {
      ...(detach && { detach })
    })
    const seen = []
    for await (const page of list) seen.push(page)
    t.deepEqual(seen, pages)
    t.deepEqual(list.errors, [])
    t.is(requests.length, 7)
    t.is(requests[3]['sitemap.cursor'], requests[2]['sitemap.cursor'])
    t.is(forced(requests)[3], !detach)
  }
})

test('a site that keeps blocking ends the list after 3 repeats, and `errors` says so', async t => {
  const pages = createSite(60)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 10,
    isBlockedAt: call => call >= 3
  })
  t.deepEqual(await create({ endpoint }).sitemap(SITE), {
    total: pages.length,
    pages: pages.slice(0, 20),
    errors: [BLOCKED]
  })
  t.is(requests.length, 6)
})

test('when the errors have a code, only the code says that a call is partial', t => {
  const message = 'The sitemap was not read in time'
  const entry = code => ({ url: SITE, code, message: 'Any text' })
  for (const code of [
    'ETIMEOUT',
    'EROBOTSTIMEOUT',
    'ELINKSTIMEOUT',
    'ECOUNTTIMEOUT'
  ]) {
    t.true(isPartial({ errors: [entry('ESTATUS'), entry(code)] }), code)
  }
  for (const code of ['ESTATUS', 'EMAXFILES', 'EBLOCKED', 'EROBOTS']) {
    t.false(isPartial({ errors: [{ url: SITE, code, message }] }), code)
    t.false(isPartial({ errors: Array(100).fill(entry(code)) }), code)
    t.true(isPartial({ total: 49, errors: [entry(code)] }, 100), code)
  }
  t.true(isPartial({ errors: [{ url: SITE, message }] }))
  t.false(isPartial({ errors: [{ url: SITE, message }, entry('ESTATUS')] }))
})

test('a partial call is repeated when its errors have codes', async t => {
  const pages = createSite(60)
  const timeout = { url: SITE, code: 'ETIMEOUT', message: 'Any text' }
  const status = { url: SITE, code: 'ESTATUS', message: 'Any text' }
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 30,
    errorsOf: call => (call === 1 ? [status, timeout] : [status])
  })
  t.deepEqual(await create({ endpoint }).sitemap(SITE), {
    total: pages.length,
    pages,
    errors: [status]
  })
  t.deepEqual(forced(requests), [false, true, false])
})

test('with `detach`, every repeat is a new request, also for the last pages', async t => {
  const pages = createSite(60)
  for (const wanted of [1, 2, 3]) {
    const { requests, endpoint } = await serveSitemap(t, {
      pages,
      answerSize: 10,
      isBlockedAt: call => [2, 3, 4].includes(call)
    })
    const client = create({ endpoint, apiKey: 'secret' })
    const limit = 10 + wanted
    const sitemap = await client.sitemap(SITE, { detach: true, limit })
    t.deepEqual(sitemap.pages, pages.slice(0, limit))
    t.deepEqual(limits(requests), [limit, wanted, wanted + 1, wanted + 2, wanted + 3])
  }
})

test('a list that a block without errors ends has fewer pages than its `total`', async t => {
  const pages = createSite(60)
  const { endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 10,
    isBlockedAt: call => call >= 3,
    blockedErrors: []
  })
  const sitemap = await create({ endpoint }).sitemap(SITE)
  t.deepEqual(sitemap.errors, [])
  t.is(sitemap.pages.length, 20)
  t.is(sitemap.total, pages.length)
})

test('after a loop, `total` of the list shows that it ended early', async t => {
  const pages = createSite(60)
  const { endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 10,
    isBlockedAt: call => call >= 3,
    blockedErrors: []
  })
  const list = create({ endpoint }).sitemap(SITE)
  t.is(list.total, 0)
  const seen = []
  for await (const { url } of list) seen.push(url)
  t.is(seen.length, 20)
  t.is(list.total, pages.length)
})

test('a `total` is partial under half of the highest one, not when it moves a little', t => {
  const isPartialAt = (total, highestTotal) =>
    isPartial({ total, errors: [] }, highestTotal)
  t.false(isPartialAt(108_910, 120_170))
  t.false(isPartialAt(50, 100))
  t.true(isPartialAt(49, 100))
  t.true(isPartialAt(2, 5))
  t.false(isPartialAt(3, 5))
  t.false(isPartialAt(0, 0))
  t.false(isPartialAt(0))
  t.is(leastTotal(5), 3)
})

test('between answers with the same `total`, the one with fewer errors is kept', async t => {
  const answers = [
    [OUT_OF_TIME, BLOCKED],
    [OUT_OF_TIME],
    [OUT_OF_TIME, BLOCKED],
    [OUT_OF_TIME, BLOCKED]
  ]
  const list = new Paged({
    items: 'pages',
    size: 100,
    isPartial,
    ask: async ({ cursor, repeat = 0 }) => ({
      total: 2,
      pages: createSite(2).slice(cursor ? 1 : 0, cursor ? 2 : 1),
      cursor: cursor ? null : 'next',
      errors: cursor ? [] : answers[repeat]
    })
  })
  t.deepEqual(await list, { total: 2, pages: createSite(2), errors: [OUT_OF_TIME] })
})

test('a repeat far under the `total` of the list is not taken as complete', async t => {
  const seen = []
  const next = new Paged({
    items: 'pages',
    size: 1000,
    isPartial,
    ask: async ({ cursor, repeat }) => {
      if (!cursor) return { total: 100, pages: createSite(10), cursor: 'second', errors: [] }
      return repeat
        ? { total: 30, pages: createSite(30).slice(10, 30), cursor: null, errors: [] }
        : { total: 40, pages: createSite(40).slice(10, 40), cursor: null, errors: [BLOCKED] }
    }
  })
  for await (const page of next) seen.push(page)
  t.is(seen.length, 40)
  t.deepEqual(next.errors, [BLOCKED])
})

test('a repeat that read everything wins, even without a higher `total`', async t => {
  for (const total of [100, 98]) {
    let calls = 0
    const list = new Paged({
      items: 'pages',
      size: 1000,
      isPartial,
      ask: async ({ cursor }) => {
        if (cursor) return { total, pages: createSite(total).slice(50), cursor: null, errors: [] }
        return ++calls === 1
          ? { total: 100, pages: createSite(10), cursor: 'skips', errors: [OUT_OF_TIME] }
          : { total, pages: createSite(50), cursor: 'next', errors: total === 100 ? [BLOCKED] : [] }
      }
    })
    const { pages, errors } = await list
    t.deepEqual(pages, createSite(total))
    t.deepEqual(errors, total === 100 ? [BLOCKED] : [])
    t.is(calls, 2)
  }
})

test('a read that starts during another one does not hide what that one missed', async t => {
  let reads = 0
  const list = new Paged({
    items: 'pages',
    size: 10,
    ask: async () => ({
      total: 2,
      pages: createSite(2),
      cursor: null,
      errors: reads++ ? [] : [BLOCKED]
    })
  })
  const first = list[Symbol.asyncIterator]()
  await first.next()
  for await (const page of list) t.truthy(page)
  await first.return()
  t.deepEqual(list.errors, [BLOCKED])

  for await (const page of list) t.truthy(page)
  t.deepEqual(list.errors, [])
})

test('after a loop, `errors` of the list says what is missing', async t => {
  const pages = createSite(30)
  const { requests, endpoint } = await serveSitemap(t, {
    pages,
    answerSize: 10,
    errorsOf: call => [broken('old'), broken(`part-${call}`)]
  })
  const list = create({ endpoint }).sitemap(SITE)
  t.deepEqual(list.errors, [])
  for await (const page of list) {
    if (page.url === pages[0].url) {
      t.deepEqual(list.errors, [broken('old'), broken('part-1')])
    }
  }
  const all = ['old', 'part-1', 'part-2', 'part-3'].map(broken)
  t.deepEqual(list.errors, all)
  t.is(requests.length, 3)

  const again = create({ endpoint }).sitemap(SITE)
  t.deepEqual((await again).errors, again.errors)
})

test('a loop over one partial answer is not repeated, and `errors` says so', async t => {
  const { requests, endpoint } = await serveSitemap(t, {
    pages: createSite(30),
    isPartialAt: () => true
  })
  const list = create({ endpoint }).sitemap(SITE)
  const seen = []
  for await (const { url } of list) seen.push(url)
  t.is(seen.length, 10)
  t.deepEqual(list.errors, [OUT_OF_TIME])
  t.is(requests.length, 1)
})

test('every way a call says that it is partial', t => {
  const entries = (count, message) =>
    Array.from({ length: count }, (_, index) => ({
      url: `${SITE}/${index}.xml`,
      message
    }))
  const failed = 'The sitemap answered 503'
  for (const message of [
    'The sitemap was not read in time',
    'The links of the page were not all read in time',
    'The robots.txt was not read to its end in time, and it may name other sitemaps',
    'The pages were not all counted in time, and there may be more than `total`',
    'Only 500 sitemaps are read per request. Not read: 1,200 or more',
    'Some sitemap addresses are not valid. Not listed: 4 or more'
  ]) {
    t.true(isPartial({ errors: [...entries(3, failed), ...entries(1, message)] }), message)
  }
  t.true(isPartial({ errors: entries(100, failed) }))
  t.false(isPartial({ errors: entries(99, failed) }))
  t.false(isPartial({ errors: [] }))
  for (const message of [
    'Only 500 sitemaps are read per request. Not read: 1,200',
    'Some sitemap addresses are not valid. Not listed: 4'
  ]) {
    t.false(isPartial({ errors: entries(1, message) }), message)
  }
})

test('with `detach`, which refuses `force`, a repeat still gets a fresh answer', async t => {
  const pages = createSite(60)
  for (const options of [{ detach: true }, { detach: WEBHOOK }, DOTTED_WEBHOOK]) {
    const { requests, endpoint } = await serveSitemap(t, {
      pages,
      answerSize: 10,
      isPartialAt: call => call === 1
    })
    const client = create({ endpoint, apiKey: 'secret' })
    t.deepEqual((await client.sitemap(SITE, options)).pages, pages)
    t.false(forced(requests).includes(true))
    t.is(requests[1].detach, 'true')
    t.deepEqual(limits(requests).slice(0, 2), [50_000, 49_999])
  }
})

const sitemapCli = async (endpoint, flags) => {
  const { stdout } = await $(
    'node',
    [bin, 'sitemap', SITE, '--endpoint', endpoint, ...flags],
    { maxBuffer: Infinity }
  )
  return JSON.parse(stdout.slice(0, stdout.lastIndexOf('}') + 1)).data
}

test('the CLI prints every page of a site that takes several calls', async t => {
  const pages = createSite(60_000)
  const { requests, endpoint } = await serveSitemap(t, { pages })
  const data = await sitemapCli(endpoint, [])
  t.deepEqual(data, { total: 60_000, pages, errors: [] })
  t.is(requests.length, 2)
})

test('the CLI stops quietly when the reader of its output leaves early', async t => {
  const { endpoint } = await serveSitemap(t, { pages: createSite(20_000) })
  const { stdout, stderr } = await $('sh', [
    '-c',
    `node "${bin}" sitemap ${SITE} --endpoint ${endpoint} | head -n 1`
  ])
  t.is(stdout, '{')
  t.false(stderr.includes('EPIPE'))
})

test('the CLI flags reach the sitemap options', async t => {
  const { requests, endpoint } = await serveSitemap(t, { pages: createSite(9) })
  const { pages } = await sitemapCli(endpoint, [
    '--include=/p/*',
    '--include=/q/*',
    '--exclude=/p/old',
    '--limit=4',
    '--subdomains'
  ])
  t.is(pages.length, 4)
  t.deepEqual(requests, [
    {
      url: SITE,
      meta: 'false',
      'sitemap.include.0': '/p/*',
      'sitemap.include.1': '/q/*',
      'sitemap.exclude': '/p/old',
      'sitemap.subdomains': 'true',
      'sitemap.limit': '4'
    }
  ])
})

test('a CLI `--limit` with no value fails, instead of printing one page', async t => {
  const { requests, endpoint } = await serveSitemap(t, { pages: createSite(9) })
  for (const flag of ['--limit', '--limit=']) {
    const error = await t.throwsAsync(() => sitemapCli(endpoint, [flag]))
    t.is(error.exitCode, 1)
  }
  t.is(requests.length, 2)
})

test('sitemap help lists its flags', async t => {
  const { stdout } = await $('node', [bin, 'sitemap', '--help'])
  for (const flag of [
    '--include',
    '--exclude',
    '--subdomains',
    '--limit',
    '--detach',
    '--detach.webhook <url>',
    '--force',
    '--timeout',
    '--ttl'
  ]) {
    t.regex(stdout, new RegExp(`^ *${flag} {2,}\\S`, 'm'))
  }
})
