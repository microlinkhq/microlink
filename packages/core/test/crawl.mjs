import { getEventListeners } from 'events'
import { mock } from 'node:test'
import { readFile } from 'fs/promises'
import { setTimeout as sleep } from 'timers/promises'
import { fileURLToPath } from 'url'
import { spawn } from 'child_process'
import { createRequire } from 'module'
import $ from 'tinyspawn'
import test from 'ava'
import http from 'http'
import path from 'path'

import { CRAWL_OPTIONS, SITE, createPages, serveCrawl } from './helpers/crawl-api.mjs'
import { tempDir } from '../../../test/temp-dir.mjs'
import create, { MicrolinkError } from '../src/main.mjs'
import Crawl from '../src/crawl.js'

const run = createRequire(import.meta.url)('../bin/run')

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const bin = path.join(root, 'bin/index.js')

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

const WEBHOOK = { webhook: 'https://example.com/microlink' }

const refused = (statusCode, code, headers) => ({
  statusCode,
  headers,
  body: { status: 'fail', code, message: `Refused with ${code}` }
})

const failure = ({ statusCode, headers = {}, body }) =>
  new MicrolinkError({ ...body, statusCode, headers })

const lost = () =>
  new MicrolinkError({ code: 'EFATALCLIENT', message: 'fetch failed' })

const pendingAnswer = (crawl, retryAfter = '30') => ({
  status: 'pending',
  data: { crawl: { started: true, ...crawl } },
  response: { headers: new Headers({ 'retry-after': retryAfter }) }
})

const endedAnswer = pages => ({
  status: 'success',
  data: {
    crawl: { total: pages.length, completed: pages.length, failed: 0, stopped: null, pages, cursor: null, errors: [], truncated: false, disallowed: 0, endedAt: null, expiresAt: null }
  }
})

const withClock = answerAt => {
  const sentAt = []
  let now = 0
  const list = new Crawl({
    url: SITE,
    send: async () => {
      sentAt.push(now)
      return answerAt(now, sentAt.length)
    },
    sleep: async ms => {
      now += ms
    }
  })
  return { list, sentAt }
}

const isDate = value => new Date(value).toISOString() === value

const starts = requests => requests.map(({ params }) => params['crawl.start'])

test('`await` waits for the end and joins every answer', async t => {
  const pages = createPages(5, index =>
    index === 3
      ? { statusCode: null, data: null, error: { code: 'ETIMEOUT', message: 'Too slow' } }
      : {}
  )
  const errors = [{ url: `${SITE}/sitemap.xml`, code: 'EHTTP', message: 'It answered 500' }]
  const { requests, started, endpoint } = await serveCrawl(t, { pages, errors, checks: 2, answerSize: 2 })
  const crawl = await create({ endpoint }).crawl(SITE, { limit: 5 })
  const { endedAt, expiresAt, ...rest } = crawl
  t.deepEqual(rest, { pages, total: 5, completed: 4, failed: 1, stopped: null, errors, truncated: true, disallowed: 0 })
  t.true(isDate(endedAt))
  t.true(isDate(expiresAt))
  t.is(requests.length, 6)
  t.is(started.length, 1)
})

test('a site with no page answers at once', async t => {
  const { requests, endpoint } = await serveCrawl(t, { disallowed: 4 })
  const crawl = await create({ endpoint }).crawl(SITE, { limit: 5 })
  t.deepEqual(crawl, { pages: [], total: 0, completed: 0, failed: 0, stopped: null, errors: [], truncated: false, disallowed: 4, endedAt: null, expiresAt: null })
  t.is(requests.length, 1)
})

test('nothing is requested before `await` or a loop, and awaiting twice asks once', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const list = create({ endpoint }).crawl(SITE, { limit: 1 })
  await sleep(20)
  t.is(requests.length, 0)
  t.is(await list, await list)
  t.is(requests.length, 2)
})

test('`for await` asks for the next answer only when the current pages run out', async t => {
  const pages = createPages(5)
  const { requests, endpoint } = await serveCrawl(t, { pages, answerSize: 2, stopped: 'quota', truncated: true, disallowed: 2 })
  const list = create({ endpoint }).crawl(SITE, { limit: 5 })
  const seen = []
  const callsWhenSeen = []
  for await (const page of list) {
    seen.push(page)
    callsWhenSeen.push(requests.length)
  }
  t.deepEqual(seen, pages)
  t.deepEqual(callsWhenSeen, [2, 2, 3, 3, 4])
  t.deepEqual([list.total, list.completed, list.failed, list.stopped], [5, 5, 0, 'quota'])
  t.deepEqual([list.truncated, list.disallowed, list.errors], [true, 2, []])
  t.true(isDate(list.endedAt))
  t.true(isDate(list.expiresAt))
})

test('leaving the loop stops the requests', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(4), answerSize: 2 })
  for await (const page of create({ endpoint }).crawl(SITE, { limit: 4 })) {
    if (page.url.endsWith('/1')) break
  }
  t.is(requests.length, 2)
})

test('the progress can be read while it waits', async t => {
  const seen = []
  const { list } = withClock((now, call) => {
    seen.push([list.total, list.completed, list.failed, list.stopped])
    return call < 3
      ? pendingAnswer({ total: call === 1 ? null : 20, completed: call, failed: 1 })
      : endedAnswer([])
  })
  await list
  t.deepEqual(seen, [[null, 0, 0, null], [null, 1, 1, null], [20, 2, 1, null]])
})

test('every call names the same crawl', async t => {
  const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 1, answerSize: 2 })
  const client = create({ endpoint, device: 'iPhone 11', headers: { 'x-api-header-a': '1' } })
  await client.crawl(SITE, {
    limit: 3,
    include: ['/p/*', '/q/*'],
    exclude: '/p/old',
    data: { title: { selector: 'h1' } }
  })
  const expected = {
    url: SITE,
    device: 'iPhone 11',
    'data.title.selector': 'h1',
    'crawl.limit': '3',
    'crawl.include.0': '/p/*',
    'crawl.include.1': '/q/*',
    'crawl.exclude': '/p/old'
  }
  for (const { params, headers } of requests) {
    const { 'crawl.cursor': cursor, 'crawl.start': start, ...named } = params
    t.deepEqual(named, expected)
    t.is(headers['x-api-header-a'], '1')
  }
  t.deepEqual(requests.map(({ params }) => 'crawl.cursor' in params), [false, false, false, true])
  t.is(started.length, 1)
})

test('the options of the crawl also work in their `crawl` spellings and from the client', async t => {
  const { requests, endpoint } = await serveCrawl(t)
  await create({ endpoint, limit: 7 }).crawl(SITE)
  await create({ endpoint }).crawl(SITE, { 'crawl.limit': 7 })
  await create({ endpoint }).crawl(SITE, { crawl: { limit: 7 } })
  t.deepEqual(requests.map(({ params }) => params), Array(3).fill({ url: SITE, 'crawl.limit': '7' }))
})

test('a call the API refuses rejects with its error, and is not sent again', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const client = create({ endpoint })
  const options = [
    { limit: 0 },
    { limit: 10_001 },
    { limit: 1, force: true },
    { limit: 1, 'crawl.subdomains': true },
    { limit: 1, start: 'no' }
  ]
  for (const option of options) {
    const error = await t.throwsAsync(async () => client.crawl(SITE, option))
    t.is(error.code, 'EINVALQUERY')
  }
  t.is(requests.length, options.length)
})

test('without `limit` it rejects before it requests anything', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  for (const options of [undefined, {}, { limit: null }, { include: '/p/*' }]) {
    const error = await t.throwsAsync(async () => create({ endpoint }).crawl(SITE, options))
    t.is(error.code, 'EINVALQUERY')
    t.regex(error.message, /`limit` is required/)
  }
  t.is(requests.length, 0)
})

test('an answer without `crawl` rejects, in both forms', async t => {
  const answer = { statusCode: 200, body: { status: 'success', data: { title: 'Shop' } } }
  const { requests, endpoint } = await serveCrawl(t, { faultAt: () => answer })
  const crawl = () => create({ endpoint }).crawl(SITE, { limit: 1 })
  for (const read of [async () => crawl(), () => crawl()[Symbol.asyncIterator]().next()]) {
    t.is((await t.throwsAsync(read)).code, 'ENOCRAWL')
  }
  t.is(requests.length, 2)
})

test.serial('a call that gets no answer in 2 minutes is sent again', async t => {
  mock.timers.enable({ apis: ['setTimeout'] })
  t.teardown(() => mock.timers.reset())
  let calls = 0
  const fetch = async request => {
    if (++calls > 1) return Response.json(endedAnswer([]))
    return new Promise((resolve, reject) =>
      request.signal.addEventListener('abort', () => reject(request.signal.reason))
    )
  }
  const settle = async () => {
    for (let turn = 0; turn < 50; turn++) await new Promise(resolve => setImmediate(resolve))
  }
  const result = create({ fetch }).crawl(SITE, { limit: 1 }).then(crawl => crawl)
  await settle()
  mock.timers.tick(2 * MINUTE - 1)
  await settle()
  t.is(calls, 1)
  mock.timers.tick(1)
  await settle()
  mock.timers.tick(2 * SECOND)
  t.is((await result).total, 0)
  t.is(calls, 2)
})

test('the waits leave no listener on `signal`', async t => {
  const { signal } = new AbortController()
  let calls = 0
  let most = 0
  const list = new Crawl({
    url: SITE,
    signal,
    send: async () => {
      most = Math.max(most, getEventListeners(signal, 'abort').length)
      return ++calls < 20
        ? pendingAnswer({ total: 9, completed: 1, failed: 0 }, '0.001')
        : endedAnswer([])
    }
  })
  await list
  t.is(calls, 20)
  t.is(most, 0)
})

test('a url that is not valid rejects without a request', async t => {
  const error = await t.throwsAsync(async () => create().crawl('shop', { limit: 1 }))
  t.is(error.code, 'EINVALURLCLIENT')
})

test('failures that pass do not end or restart a crawl', async t => {
  const faults = {
    1: refused(503, 'ECRAWLQUEUE', { 'retry-after': '0.01' }),
    2: refused(429, 'ECONCURRENCY', { 'retry-after': '0.01' }),
    4: 'drop',
    5: { statusCode: 500, body: 'Server error' },
    7: refused(408, 'ETIMEOUT', { 'retry-after': '0.01' })
  }
  const pages = createPages(3)
  const { requests, started, endpoint } = await serveCrawl(t, {
    pages,
    answerSize: 2,
    faultAt: call => faults[call]
  })
  const crawl = await create({ endpoint }).crawl(SITE, { limit: 3 })
  t.deepEqual(crawl.pages, pages)
  t.is(requests.length, 8)
  t.is(started.length, 1)
})

test('a 2xx answer that is not JSON is retried like a lost one', async t => {
  const pages = createPages(1)
  const { requests, started, endpoint } = await serveCrawl(t, {
    pages,
    faultAt: call => call === 2 ? { statusCode: 200, raw: '<html>blocked</html>' } : undefined
  })
  const crawl = await create({ endpoint }).crawl(SITE, { limit: 1 })
  t.deepEqual(crawl.pages, pages)
  t.is(requests.length, 3)
  t.is(started.length, 1)
})

test('before the crawl answered, it gives up in about a minute with the error of the API', async t => {
  const { list, sentAt } = withClock(() => {
    throw lost()
  })
  const error = await t.throwsAsync(async () => list)
  t.is(error.message, 'EFATALCLIENT, fetch failed')
  t.deepEqual(sentAt.map(ms => ms / SECOND), [0, 2, 6, 14, 30, 62])
})

test('once started, it goes on for half an hour, and says that the crawl is kept', async t => {
  const { list, sentAt } = withClock((now, call) => {
    if (call > 1) throw lost()
    return pendingAnswer({ total: 9, completed: 1, failed: 0 })
  })
  const error = await t.throwsAsync(async () => list)
  t.is(error.code, 'EFATALCLIENT')
  t.regex(error.message, /^EFATALCLIENT, fetch failed\. The crawl is kept.*reads its pages for the `ttl` of the call that started it, counted from its end, or 24 hours without one, and never past 30 days and 1 hour after its start/)
  t.is(sentAt.length, 14)
  t.is((sentAt.at(-1) - sentAt[1]) / MINUTE, 28.5)
})

test('while another call starts the crawl, it goes on as long, and does not say that the crawl is kept', async t => {
  const { list, sentAt } = withClock((now, call) => {
    if (call > 1) throw lost()
    return pendingAnswer({ started: false, total: null, completed: 0, failed: 0 })
  })
  const error = await t.throwsAsync(async () => list)
  t.is(error.message, 'EFATALCLIENT, fetch failed')
  t.is(sentAt.length, 14)
})

test('an answer between failures starts the count of retries again', async t => {
  const { list } = withClock((now, call) => {
    if (call === 60) return endedAnswer([])
    if (call % 12 !== 1) throw lost()
    return pendingAnswer({ total: 9, completed: 1, failed: 0 })
  })
  await t.notThrowsAsync(async () => list)
})

test('the API says when to check again, and nothing is added to it', async t => {
  const answers = [
    () => { throw failure(refused(503, 'ECRAWLQUEUE', { 'retry-after': '600' })) },
    ...['30', '31', '900', '45', '99999999999'].map(retryAfter => () =>
      pendingAnswer({ total: 9, completed: 1, failed: 0 }, retryAfter)
    ),
    () => endedAnswer([])
  ]
  const { list, sentAt } = withClock((now, call) => answers[call - 1]())
  await list
  const gaps = sentAt.slice(1).map((at, index) => (at - sentAt[index]) / SECOND)
  t.deepEqual(gaps, [600, 30, 31, 900, 45, 24 * 60 * 60])
})

test('a `retry-after` that is a date is waited for too', async t => {
  const inAnHour = new Date(Date.now() + HOUR).toUTCString()
  const { list, sentAt } = withClock((now, call) => {
    if (call === 1) throw failure(refused(503, 'ECRAWLQUEUE', { 'retry-after': inAnHour }))
    if (call === 2) return pendingAnswer({ total: 9, completed: 1, failed: 0 }, inAnHour)
    return endedAnswer([])
  })
  await list
  for (const [index, at] of sentAt.slice(1).entries()) {
    const gap = at - sentAt[index]
    t.true(gap > HOUR - MINUTE && gap <= HOUR, String(gap))
  }
})

test('without a pause from the API that it can read, it waits 5 minutes', async t => {
  for (const retryAfter of ['0', 'soon', new Date(0).toUTCString()]) {
    const { list, sentAt } = withClock((now, call) =>
      call === 1
        ? pendingAnswer({ total: 9, completed: 1, failed: 0 }, retryAfter)
        : endedAnswer([])
    )
    await list
    t.deepEqual(sentAt, [0, 5 * MINUTE])
  }
})

test('nothing else sends a failed call again before its pause ends', async t => {
  const { requests, endpoint } = await serveCrawl(t, {
    faultAt: () => refused(502, 'EPROXY', { 'retry-after': '60' })
  })
  const reason = new Error('Enough')
  const controller = new AbortController()
  const list = create({ endpoint }).crawl(SITE, { limit: 3, signal: controller.signal })
  const result = t.throwsAsync(async () => list, { is: reason })
  while (requests.length === 0) await sleep(5)
  await sleep(1000)
  controller.abort(reason)
  await result
  t.is(requests.length, 1)
})

test('without quota it rejects at once, and says that the crawl is kept', async t => {
  for (const code of ['ERATE', 'ECREDITS']) {
    const { requests, endpoint } = await serveCrawl(t, {
      pages: createPages(3),
      answerSize: 2,
      faultAt: call => (call === 3 ? refused(429, code) : undefined)
    })
    const seen = []
    const error = await t.throwsAsync(async () => {
      for await (const page of create({ endpoint }).crawl(SITE, { limit: 3 })) seen.push(page)
    })
    t.is(error.code, code)
    t.is(error.statusCode, 429)
    t.regex(error.message, /The crawl is kept.*starts another crawl and pays for every page, unless you pass `start: false`/)
    t.is(seen.length, 2)
    t.is(requests.length, 3)
  }
})

test('without quota from the first call, nothing says that a crawl is kept', async t => {
  const { requests, endpoint } = await serveCrawl(t, { faultAt: () => refused(429, 'ERATE') })
  const error = await t.throwsAsync(async () => create({ endpoint }).crawl(SITE, { limit: 3 }))
  t.is(error.message, 'ERATE, Refused with ERATE')
  t.is(requests.length, 1)
})

test('a message that ends a sentence gets no second period', async t => {
  const { list } = withClock((now, call) => {
    if (call === 1) return pendingAnswer({ total: 9, completed: 1, failed: 0 })
    throw failure({ statusCode: 429, body: { status: 'fail', code: 'ERATE', message: 'No requests left.' } })
  })
  const error = await t.throwsAsync(async () => list)
  t.regex(error.message, /^ERATE, No requests left\. The crawl is kept/)
})

test('a site with no page is not kept, so the next read may start a crawl', async t => {
  const sent = []
  const list = new Crawl({
    url: SITE,
    send: async part => {
      sent.push(part)
      return endedAnswer([])
    }
  })
  await list
  await list[Symbol.asyncIterator]().next()
  t.deepEqual(sent, [{}, {}])
})

test('an abort wins over the refusal that arrives with it', async t => {
  const reason = new Error('Enough')
  const controller = new AbortController()
  const list = new Crawl({
    url: SITE,
    signal: controller.signal,
    send: async () => {
      controller.abort(reason)
      throw failure(refused(401, 'EAUTH'))
    }
  })
  await t.throwsAsync(async () => list, { is: reason })
})

test('a queued answer without the progress is waited for', async t => {
  const queued = { status: 'pending', data: {}, response: { headers: new Headers() } }
  const answers = [queued, endedAnswer([])]
  const list = new Crawl({
    url: SITE,
    sleep: async () => {},
    send: async () => answers.shift()
  })
  t.is((await list).total, 0)
})

test('it only reads from the moment the crawl started', async t => {
  const pages = createPages(3)
  const { requests, started, endpoint } = await serveCrawl(t, { pages, checks: 3, startingFor: 1, listedAfter: 2, answerSize: 2 })
  const list = create({ endpoint }).crawl(SITE, { limit: 3 })
  t.deepEqual((await list).pages, pages)
  t.deepEqual(starts(requests), [undefined, undefined, 'false', 'false', 'false', 'false', 'false'])
  for await (const page of list) t.truthy(page)
  t.deepEqual(starts(requests).slice(7), ['false', 'false'])
  t.is(started.length, 1)
})

test('once it started, a later answer that says otherwise does not make it start again', async t => {
  const started = [false, true, false, false]
  const sent = []
  const list = new Crawl({
    url: SITE,
    sleep: async () => {},
    send: async part => {
      sent.push(part)
      return started.length > 0
        ? pendingAnswer({ started: started.shift(), total: null, completed: 0, failed: 0 })
        : endedAnswer([])
    }
  })
  await list
  const read = { start: false }
  t.deepEqual(sent, [{}, {}, read, read, read])
})

test('a crawl that is not kept anymore rejects, says what a new call does, and never starts another one', async t => {
  for (const [expiresAt, options] of [[2], [2, { checks: 1, listedAfter: 1 }], [3]]) {
    const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(3), answerSize: 2, expiresAt, ...options })
    const error = await t.throwsAsync(async () => create({ endpoint }).crawl(SITE, { limit: 3 }))
    t.is(error.code, 'ECRAWLNOTFOUND')
    t.is(error.statusCode, 404)
    t.regex(error.message, /does not keep this crawl anymore: its pages can be read for the `ttl` of the call that started it, counted from its end, or 24 hours without one, and never past 30 days and 1 hour after its start\..*starts another crawl and pays for every page/)
    t.is(requests.length, expiresAt)
    t.is(started.length, 1)
  }
})

test('while another call starts the crawl, it repeats the same plain call', async t => {
  const pages = createPages(3)
  const { requests, started, endpoint } = await serveCrawl(t, { pages, startingFor: 2 })
  const crawl = await create({ endpoint }).crawl(SITE, { limit: 3 })
  t.deepEqual(crawl.pages, pages)
  t.deepEqual(starts(requests), [undefined, undefined, undefined, 'false'])
  t.is(started.length, 1)
})

test('with `start: false` every call only reads, also in its other spellings', async t => {
  const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 1, listedAfter: 1, answerSize: 2 })
  const client = create({ endpoint })
  const spellings = [{ start: false }, { 'crawl.start': false }, { crawl: { start: false } }]
  for (const options of spellings) {
    const error = await t.throwsAsync(async () => client.crawl(SITE, { limit: 3, ...options }))
    t.is(error.code, 'ECRAWLNOTFOUND')
    t.regex(error.message, /it never started, or it is not kept anymore.*without `start: false` starts one/)
  }
  t.is(started.length, 0)
  await client.crawl(SITE, { limit: 3 })
  const before = requests.length
  t.is((await client.crawl(SITE, { limit: 3, start: false })).pages.length, 3)
  t.true(starts(requests.slice(before)).every(start => start === 'false'))
  t.is(started.length, 1)
})

test('`pageSize` is the most pages in each answer, and names no crawl', async t => {
  const pages = createPages(5)
  const { requests, started, endpoint } = await serveCrawl(t, { pages })
  const client = create({ endpoint })
  await client.crawl(SITE, { limit: 5 })
  const before = requests.length
  t.deepEqual((await client.crawl(SITE, { limit: 5, pageSize: 2 })).pages, pages)
  t.is(requests.length - before, 3)
  t.is(started.length, 1)
})

test('`depth` goes to the crawl in every call and every spelling, and names it', async t => {
  const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(3), answerSize: 2, checks: 1 })
  const client = create({ endpoint })
  await client.crawl(SITE, { limit: 9, depth: 2 })
  await client.crawl(SITE, { crawl: { limit: 9, depth: 2 } })
  await client.crawl(SITE, { 'crawl.limit': 9, 'crawl.depth': 2 })
  await create({ endpoint, limit: 9, depth: 2 }).crawl(SITE)
  t.true(requests.every(({ params }) => params['crawl.depth'] === '2' && !('depth' in params)))
  t.is(started.length, 1)
  await client.crawl(SITE, { limit: 9, depth: 3 })
  t.is(started.length, 2)
  await client.crawl(SITE, { limit: 9 })
  t.is(started.length, 3)
  t.false('crawl.depth' in requests.at(-1).params)
})

test('every option of a crawl in the API is a flat option of `crawl`, except the `cursor` that the method sets', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const options = { limit: 9, depth: 2, pageSize: 5, start: true, include: '/pages/*', exclude: '/cart/*' }
  t.deepEqual(Object.keys(options).sort(), CRAWL_OPTIONS.filter(name => name !== 'cursor').sort())
  await create({ endpoint }).crawl(SITE, options)
  const [{ params }] = requests
  for (const name of Object.keys(options)) {
    t.true(`crawl.${name}` in params, name)
    t.false(name in params, name)
  }
})

test('a flat `cursor` is not the `cursor` of the crawl, which the method sets', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  await create({ endpoint }).crawl(SITE, { limit: 9, cursor: 'mine' })
  t.false('crawl.cursor' in requests[0].params)
})

test('the lowest and the highest `depth` start a crawl each', async t => {
  const { started, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const client = create({ endpoint })
  await client.crawl(SITE, { limit: 9, depth: 1 })
  await client.crawl(SITE, { limit: 9, depth: 5 })
  t.is(started.length, 2)
})

test('a `depth` the API refuses rejects with its error, and starts nothing', async t => {
  const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const client = create({ endpoint })
  const wrong = [0, 6, 1.5, 'two']
  for (const depth of wrong) {
    const error = await t.throwsAsync(client.crawl(SITE, { limit: 9, depth }))
    t.is(error.code, 'EINVALQUERY')
    t.true(error.message.includes('must be a whole number from 1 to 5'))
  }
  t.is(requests.length, wrong.length)
  t.is(started.length, 0)
})

test('a `total` that grows, and that every page found so far reached, does not end the crawl', async t => {
  const totals = [1, 4, 9]
  const seen = []
  const list = new Crawl({
    url: SITE,
    send: async () => {
      if (seen.length > 0) seen.at(-1).push(list.total)
      const total = totals[seen.length]
      if (total === undefined) return endedAnswer(createPages(12))
      seen.push([total])
      return pendingAnswer({ total, completed: total, failed: 0 })
    },
    sleep: async () => {}
  })
  const { total, pages } = await list
  t.deepEqual(seen, [[1, 1], [4, 4], [9, 9]])
  t.is(total, 12)
  t.is(list.total, 12)
  t.is(pages.length, 12)
})

test('options that change no page name no other crawl', async t => {
  const { started, endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const client = create({ endpoint })
  await client.crawl(SITE, { limit: 1 })
  for (const option of [{ retry: 2 }, { ttl: '1d' }, { staleTtl: 0 }, { timeout: 1000 }]) {
    await client.crawl(SITE, { limit: 1, ...option })
  }
  t.is(started.length, 1)
})

test('the pause is the one of each answer, so a small crawl is checked sooner', async t => {
  const small = seconds => (seconds < 30 ? '5' : '30')
  const { list, sentAt } = withClock(now =>
    now >= 50_000
      ? endedAnswer([])
      : pendingAnswer({ total: 9, completed: 1, failed: 0 }, small(now / 1000))
  )
  await list
  t.deepEqual(sentAt.map(ms => ms / 1000), [0, 5, 10, 15, 20, 25, 30, 60])
})

test('a crawl of 24 hours and the last wait fit, and one that never ends is given up', async t => {
  const pendingUntil = end =>
    withClock(now =>
      now >= end
        ? endedAnswer([])
        : pendingAnswer({ total: 9, completed: 1, failed: 0 }, '900')
    )
  const { list } = pendingUntil(24 * HOUR + 1)
  await t.notThrowsAsync(async () => list)
  const endless = pendingUntil(Infinity)
  const error = await t.throwsAsync(async () => endless.list)
  t.is(error.code, 'EDETACHPENDING')
  t.regex(error.message, /after 25 hours\. The crawl is kept/)
  t.is(endless.sentAt.at(-1), 25 * HOUR)
})

test('`signal` stops the wait at once with its reason', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 9, retryAfter: 60 })
  const reason = new Error('Enough')
  const forms = [async list => list, async list => list[Symbol.asyncIterator]().next()]
  for (const [index, read] of forms.entries()) {
    const controller = new AbortController()
    const list = create({ endpoint }).crawl(SITE, { limit: 3, signal: controller.signal })
    const result = t.throwsAsync(() => read(list), { is: reason })
    while (requests.length <= index || list.total === null) await sleep(5)
    const abortedAt = Date.now()
    controller.abort(reason)
    await result
    t.true(Date.now() - abortedAt < 1000)
  }
  t.is(requests.length, 2)
})

test('`signal` rejects with its reason before and during a request too', async t => {
  const reason = new Error('Enough')
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(3) })
  const crawl = (signal, options) =>
    create({ endpoint, ...options }).crawl(SITE, { limit: 3, signal })
  await t.throwsAsync(async () => crawl(AbortSignal.abort(reason)), { is: reason })
  t.is(requests.length, 0)

  const controller = new AbortController()
  const fetch = (request) => new Promise((resolve, reject) => {
    request.signal.addEventListener('abort', () => reject(request.signal.reason))
    controller.abort(reason)
  })
  const sentAt = Date.now()
  await t.throwsAsync(async () => crawl(controller.signal, { fetch }), { is: reason })
  t.true(Date.now() - sentAt < 1500, 'it does not wait to try again')
})

test('`signal` is not missed when it aborts as an answer arrives', async t => {
  const reason = new Error('Enough')
  const controller = new AbortController()
  const list = new Crawl({
    url: SITE,
    signal: controller.signal,
    send: async () => {
      controller.abort(reason)
      return pendingAnswer({ total: 9, completed: 1, failed: 0 }, '2')
    }
  })
  const sentAt = Date.now()
  await t.throwsAsync(async () => list, { is: reason })
  t.true(Date.now() - sentAt < 1000)
})

test('`detach: true` changes nothing, the progress included', async t => {
  const pages = createPages(3)
  const { requests, endpoint } = await serveCrawl(t, { pages, checks: 2, retryAfter: 0.1 })
  const list = create({ endpoint, detach: true }).crawl(SITE, { limit: 3 })
  const result = list.then(crawl => crawl)
  while (list.completed === 0) await sleep(5)
  t.is(list.completed, 1)
  t.deepEqual((await result).pages, pages)
  t.is(requests.length, 4)
})

test('with a webhook, a queued crawl takes one call and resolves `undefined`', async t => {
  for (const options of [{ detach: WEBHOOK }, { 'detach.webhook': WEBHOOK.webhook }]) {
    const { requests, endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 2 })
    t.is(await create({ endpoint }).crawl(SITE, { limit: 3, ...options }), undefined)
    t.is(requests.length, 1)
    t.is(requests[0].params['detach.webhook'], WEBHOOK.webhook)
  }
})

test('with a webhook, it does not end before the crawl starts', async t => {
  const answers = [false, true]
  const sent = []
  const list = new Crawl({
    url: SITE,
    isWebhook: true,
    sleep: async () => {},
    send: async part => {
      sent.push(part)
      return pendingAnswer({ started: answers.shift(), total: null, completed: 0, failed: 0 })
    }
  })
  t.is(await list, undefined)
  t.deepEqual(sent, [{}, {}])
})

test('with a webhook, a busy start is tried again until the crawl is queued', async t => {
  const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 2, startingFor: 1 })
  t.is(await create({ endpoint }).crawl(SITE, { limit: 3, detach: WEBHOOK }), undefined)
  t.is(requests.length, 2)
  t.is(started.length, 1)
})

test('`start: true` does not make a check start a crawl', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(1), checks: 1 })
  await create({ endpoint }).crawl(SITE, { limit: 1, start: true })
  t.deepEqual(starts(requests), ['true', 'false', 'false'])
})

test('a later read is as patient as the first one once it started', async t => {
  const { list, sentAt } = withClock((now, call) => {
    if (call > 1) throw lost()
    return endedAnswer(createPages(1))
  })
  await list
  await t.throwsAsync(() => list[Symbol.asyncIterator]().next())
  t.is(sentAt.length, 14)
})

test('a check that is refused for another reason does not say that the crawl is kept', async t => {
  const { requests, endpoint } = await serveCrawl(t, {
    pages: createPages(1),
    checks: 1,
    faultAt: call => (call === 2 ? refused(401, 'EAUTH') : undefined)
  })
  const error = await t.throwsAsync(async () => create({ endpoint }).crawl(SITE, { limit: 1 }))
  t.is(error.message, 'EAUTH, Refused with EAUTH')
  t.is(requests.length, 2)
})

test('the progress is the one of the last answer', async t => {
  const { list } = withClock((now, call) => {
    if (call === 1) {
      const answer = endedAnswer([])
      Object.assign(answer.data.crawl, { total: 2, stopped: 'quota', endedAt: '2026-12-30T00:00:00.000Z' })
      return answer
    }
    if (call === 2) return pendingAnswer({ total: 9, completed: 1, failed: 0 })
    t.deepEqual([list.total, list.stopped, list.endedAt], [9, null, null])
    return endedAnswer([])
  })
  await list
  await list[Symbol.asyncIterator]().next()
  t.plan(1)
})

test('with a webhook that is not the one of the running crawl, it rejects', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 9 })
  const client = create({ endpoint })
  await client.crawl(SITE, { limit: 3, detach: WEBHOOK })
  const error = await t.throwsAsync(async () =>
    client.crawl(SITE, { limit: 3, detach: { webhook: 'https://example.com/other' } })
  )
  t.is(error.code, 'EINVALQUERY')
  t.is(requests.length, 2)
})

test('with a webhook, looping over a queued crawl throws', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(3) })
  const list = create({ endpoint }).crawl(SITE, { limit: 3, detach: WEBHOOK })
  const error = await t.throwsAsync(() => list[Symbol.asyncIterator]().next())
  t.is(error.code, 'EDETACHED')
  t.is(requests.length, 1)
})

test('with a webhook, a crawl that already ended is read whole', async t => {
  const pages = createPages(5)
  const { started, endpoint } = await serveCrawl(t, { pages, answerSize: 2 })
  const client = create({ endpoint })
  await client.crawl(SITE, { limit: 5 })
  const crawl = await client.crawl(SITE, { limit: 5, detach: WEBHOOK })
  t.deepEqual(crawl.pages, pages)
  t.is(started.length, 1)
})

const program = (endpoint, file) => `
  import { open } from 'fs/promises'
  import createClient from ${JSON.stringify(path.join(root, 'src/main.mjs'))}
  const file = await open(${JSON.stringify(file)}, 'w')
  for await (const page of createClient({ endpoint: '${endpoint}' }).crawl('${SITE}', { limit: 4 })) {
    await file.write(JSON.stringify(page) + '\\n')
  }
  await file.close()
`

test('a program that is killed and started again joins its crawl', async t => {
  const folder = tempDir('microlink-crawl-')
  const pages = createPages(4)
  const { requests, started, endpoint } = await serveCrawl(t, { pages, checks: 4, retryAfter: 0.1, answerSize: 2 })
  const file = path.join(folder, 'pages.jsonl')
  const args = ['--input-type', 'module', '--eval', program(endpoint, file)]

  const child = spawn('node', args)
  const closed = new Promise(resolve => child.on('close', resolve))
  while (requests.length < 2) await sleep(5)
  child.kill('SIGKILL')
  await closed
  t.is(await readFile(file, 'utf8'), '')

  await $('node', args)
  const lines = (await readFile(file, 'utf8')).trim().split('\n')
  t.deepEqual(lines.map(line => JSON.parse(line)), pages)
  t.is(started.length, 1)
})

test('the CLI waits for the end and prints the crawl', async t => {
  const pages = createPages(3)
  const { requests, endpoint } = await serveCrawl(t, { pages, checks: 1 })
  const { stdout } = await $('node', [
    bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=3', '--include=/p/*',
    '--meta=false', '--data={"markdown":{"attr":"markdown"}}'
  ])
  const { status, data } = JSON.parse(stdout.slice(0, stdout.lastIndexOf('}') + 1))
  t.is(status, 'success')
  const { endedAt, expiresAt, ...rest } = data
  t.deepEqual(rest, { pages, total: 3, completed: 3, failed: 0, stopped: null, errors: [], truncated: false, disallowed: 0 })
  t.true(isDate(expiresAt))
  t.deepEqual(requests[0].params, {
    url: SITE,
    meta: 'false',
    'data.markdown.attr': 'markdown',
    'crawl.limit': '3',
    'crawl.include': '/p/*'
  })
})

test('the CLI does not start a crawl with `--data` it cannot read', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(3) })
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=3', '--data={oops'])
  )
  t.true(error.stderr.includes('Invalid --data JSON'))
  t.is(requests.length, 0)
})

test('the CLI says why it stopped and that the crawl is kept', async t => {
  const reason = { status: 'fail', code: 'ERATE', message: 'No requests left' }
  for (const body of [reason, { ...reason, data: { quota: reason.message } }]) {
    const { endpoint } = await serveCrawl(t, {
      pages: createPages(3),
      faultAt: call => (call === 2 ? { statusCode: 429, body } : undefined)
    })
    const { stderr } = await t.throwsAsync(() =>
      $('node', [bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=3'])
    )
    t.true(stderr.includes('No requests left'))
    t.true(stderr.includes('The crawl is kept'))
  }
})

test('the CLI says that a crawl is gone, and what a new call does', async t => {
  const message = 'There is no crawl to read'
  const { endpoint } = await serveCrawl(t, {
    pages: createPages(3),
    faultAt: call =>
      call === 2
        ? { statusCode: 404, body: { status: 'fail', code: 'ECRAWLNOTFOUND', message, data: { crawl: message } } }
        : undefined
  })
  const { stderr } = await t.throwsAsync(() =>
    $('node', [bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=3'])
  )
  t.true(stderr.includes('starts another crawl and pays for every page'), stderr)
})

test('the CLI writes a line for each change when there is no terminal', async t => {
  const { endpoint } = await serveCrawl(t, { pages: createPages(4), checks: 3, retryAfter: 0.4 })
  const { stdout, stderr } = await $('node', [
    bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=4'
  ])
  t.deepEqual(stderr.match(/^\d of 4 pages found$/gm).slice(0, 4), [
    '0 of 4 pages found', '1 of 4 pages found', '2 of 4 pages found', '3 of 4 pages found'
  ])
  t.false(stdout.includes('of 4 pages'))
})

test('the CLI follows links with `--depth`, and its progress grows with the pages found', async t => {
  const { requests, endpoint } = await serveCrawl(t, {
    pages: createPages(4),
    checks: 2,
    retryAfter: 0.4,
    foundBy: checked => [1, 2, 4][checked]
  })
  const { stdout, stderr } = await $('node', [
    bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=4', '--depth=2'
  ])
  t.deepEqual(stderr.match(/^\d of \d pages found$/gm).slice(0, 3), [
    '0 of 1 pages found', '1 of 2 pages found', '2 of 4 pages found'
  ])
  const { data } = JSON.parse(stdout.slice(0, stdout.lastIndexOf('}') + 1))
  t.is(data.total, 4)
  t.true(requests.every(({ params }) => params['crawl.depth'] === '2'))
})

test('the CLI also takes `--crawl.depth`, with and without the command', async t => {
  const { requests, started, endpoint } = await serveCrawl(t, { pages: createPages(4) })
  for (const command of [['crawl'], []]) {
    await $('node', [bin, ...command, SITE, '--endpoint', endpoint, '--crawl.limit=4', '--crawl.depth=2'])
  }
  t.true(requests.every(({ params }) => params['crawl.depth'] === '2'))
  t.is(started.length, 1)
})

test('the CLI prints the counts of a crawl that a webhook waits for', async t => {
  const { requests, endpoint } = await serveCrawl(t, { pages: createPages(4), checks: 3 })
  const { stdout } = await $('node', [
    bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=4', '--api-key=test',
    '--detach.webhook=https://example.com/microlink'
  ])
  t.deepEqual(JSON.parse(stdout.slice(0, stdout.lastIndexOf('}') + 1)), {
    status: 'pending',
    data: { total: 4, completed: 0, failed: 0 }
  })
  t.is(requests.length, 1)
})

test('the CLI shows how far the crawl is on a terminal', async t => {
  const { endpoint } = await serveCrawl(t, { pages: createPages(4), checks: 3, retryAfter: 0.1 })
  let shown = ''
  const code = await new Promise(resolve =>
    run(['crawl', SITE, '--endpoint', endpoint, '--limit=4'], {
      stdout: { write: () => true },
      stderr: { write: text => { shown += text } },
      hasColors: true,
      isTTY: true,
      env: {},
      readApiKey: () => undefined,
      exit: resolve
    })
  )
  t.is(code, 0)
  t.true(shown.includes(' of 4 pages'), shown)
})

const runInProcess = (argv, { isTerminal }) => {
  const writes = []
  let atExit
  const code = new Promise(resolve =>
    run(argv, {
      stdout: { write: () => true },
      stderr: { write: text => writes.push(text) },
      hasColors: isTerminal,
      isTTY: isTerminal,
      env: {},
      readApiKey: () => undefined,
      exit: status => {
        atExit = writes.length
        resolve(status)
      }
    })
  )
  const writtenAfterExit = async () => {
    await sleep(300)
    return writes.slice(atExit)
  }
  return { code, writes, writtenAfterExit }
}

test('the CLI writes nothing more once it ended', async t => {
  for (const isTerminal of [true, false]) {
    for (const [status, faultAt] of [[0], [1, call => (call === 2 ? refused(401, 'EAUTH') : undefined)]]) {
      const { endpoint } = await serveCrawl(t, { pages: createPages(3), checks: 1, faultAt })
      const cli = runInProcess(['crawl', SITE, '--endpoint', endpoint, '--limit=3'], { isTerminal })
      t.is(await cli.code, status)
      t.deepEqual(await cli.writtenAfterExit(), [])
    }
  }
})

test('the CLI shows only the time until it knows how many pages there are', async t => {
  const { endpoint } = await serveCrawl(t, { pages: createPages(1) })
  const cli = runInProcess(['crawl', SITE, '--endpoint', endpoint, '--limit=1'], { isTerminal: true })
  await cli.code
  const [, firstFrame] = cli.writes
  t.regex(firstFrame, /⠋ \S+$/)
})

test('the CLI counts pages only for a crawl', async t => {
  let calls = 0
  const server = http.createServer(async (req, res) => {
    const isFirst = ++calls === 1
    if (!isFirst) await sleep(200)
    const sitemap = { pages: [], total: 3, cursor: isFirst ? 'next' : null, errors: [] }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', data: { sitemap } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  const endpoint = `http://127.0.0.1:${server.address().port}`
  const cli = runInProcess(['sitemap', SITE, '--endpoint', endpoint], { isTerminal: true })
  t.is(await cli.code, 0)
  t.is(calls, 2)
  t.false(cli.writes.join('').includes('of 3'))
})

test('the CLI prints a trace without progress', async t => {
  const { endpoint } = await serveCrawl(t, { pages: createPages(4), checks: 2, retryAfter: 0.3 })
  const { stderr } = await $('node', [bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=4', '--trace'])
  t.false(stderr.includes('of 4 pages'), stderr)
})

test('the CLI only reads with `--no-start`, and says why there is nothing', async t => {
  const { started, endpoint } = await serveCrawl(t, { pages: createPages(3) })
  const { stderr } = await t.throwsAsync(() =>
    $('node', [bin, 'crawl', SITE, '--endpoint', endpoint, '--limit=3', '--no-start'])
  )
  t.true(stderr.includes('There is no crawl to read'))
  t.is(started.length, 0)
})

test('crawl help lists its flags and says how to go on', async t => {
  const { stdout } = await $('node', [bin, 'crawl', '--help'])
  for (const flag of ['--limit', '--depth', '--include', '--exclude', '--no-start', '--pageSize', '--data', '--detach.webhook <url>']) {
    t.regex(stdout, new RegExp(`^ *${flag} {2,}\\S`, 'm'))
  }
  t.true(stdout.includes('run the same command again'))
  t.true(stdout.includes('for the `--ttl` of the run that started it, counted from its end, or 24 hours without one, and never past 30 days and 1 hour after its start'))
})
