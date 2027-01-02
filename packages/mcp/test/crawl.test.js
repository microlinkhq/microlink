import test from 'node:test'
import assert from 'node:assert/strict'
import timers from 'node:timers/promises'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import {
  SITE,
  createPages,
  serveCrawl
} from '../../core/test/helpers/crawl-api.mjs'
import { MAX_TEXT_RESULT_LENGTH } from '../src/fit-result.js'
import { createMicrolinkServer } from '../src/index.js'

const LONG_PAGE = 60_000

const settle = () => new Promise(resolve => setImmediate(resolve))

async function connectClient (t, server) {
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
  return client
}

async function connect (t, { hints, ...api } = {}) {
  const holds = []
  const signals = []
  t.mock.method(timers, 'setTimeout', async (ms, value, { signal }) => {
    assert.ok(signal instanceof AbortSignal)
    signals.push(signal)
    holds.push(ms)
  })
  const { requests, started, endpoint } = await serveCrawl(
    { teardown: close => t.after(close) },
    { retryAfter: 45, ...api }
  )
  const server = createMicrolinkServer({
    hints,
    fetch: async (input, init) => {
      const request = new Request(input, init)
      signals.push(request.signal)
      const { search } = new URL(request.url)
      return fetch(`${endpoint}/${search}`, { headers: request.headers })
    }
  })
  const client = await connectClient(t, server)
  const crawl = args =>
    client.callTool({
      name: 'microlink_crawl',
      arguments: { url: SITE, limit: 50, ...args }
    })
  const read = async args => {
    const result = await crawl(args)
    assert.ok(!result.isError, result.content[0].text)
    return result.structuredContent.data
  }
  return { client, crawl, read, requests, started, holds, signals }
}

delete process.env.MICROLINK_API_KEY

const DAY_MS = 24 * 60 * 60 * 1000

const withLongText = length => () => ({
  data: { markdown: 'a'.repeat(length) }
})

test('microlink_crawl starts, checks and reads a crawl with one request per call', async t => {
  const pages = createPages(12)
  const { read, requests, started } = await connect(t, { pages, checks: 1 })
  const first = await read()
  assert.deepEqual(
    { ...first, hint: undefined },
    { status: 'pending', hint: undefined, total: 12, completed: 0, failed: 0 }
  )
  assert.match(
    first.hint,
    /0 of 12 pages were finished when this call began\. Wait 15 seconds more, then repeat this call with `start`: false/
  )
  assert.match(first.hint, /pays for every page again/)
  assert.match(
    first.hint,
    /The pages can be read until 24 hours after it ends, or for the `ttl` of the call that started it/
  )

  const check = await read({ start: false })
  assert.equal(check.status, 'pending')
  assert.match(check.hint, /6 of 12 pages/)

  const ended = await read({ start: false })
  assert.equal(ended.status, 'ended')
  assert.deepEqual(ended.pages, pages.slice(0, 10))
  assert.match(ended.hint, /repeat this call with this `cursor`/)
  assert.match(ended.hint, /Change no other argument/)

  const last = await read({ start: false, cursor: ended.cursor })
  assert.deepEqual(last.pages, pages.slice(10))
  assert.equal(last.cursor, null)
  assert.equal('hint' in last, false)
  assert.equal(requests.length, 4)
  assert.equal(started.length, 1)
})

test('microlink_crawl holds a pending answer as the API says, for 30 seconds at most', async t => {
  for (const { retryAfter, held, next } of [
    { retryAfter: 5, held: 5000, next: /so now repeat this call/ },
    { retryAfter: 30, held: 30_000, next: /so now repeat this call/ },
    { retryAfter: 900, held: 30_000, next: /Wait 870 seconds more, then/ }
  ]) {
    await t.test(`retry-after: ${retryAfter}`, async t => {
      const { read, requests, holds } = await connect(t, {
        pages: createPages(1),
        checks: 1,
        retryAfter
      })
      const { hint } = await read()
      assert.match(hint, next)
      assert.deepEqual(holds, [held])
      await read({ start: false })
      const ended = await read({ start: false })
      assert.equal(ended.status, 'ended')
      assert.deepEqual(holds, [held, held])
      assert.equal(requests.length, 3)
    })
  }
})

test('microlink_crawl says when the crawl has not started, or is listing its pages', async t => {
  const { read, started } = await connect(t, {
    pages: createPages(2),
    checks: 1,
    startingFor: 1,
    listedAfter: 1
  })
  const waiting = await read()
  assert.match(
    waiting.hint,
    /not started yet\. Wait 15 seconds more.*this same call/
  )
  assert.doesNotMatch(waiting.hint, /`start`/)
  const listing = await read()
  assert.equal(listing.total, null)
  assert.match(listing.hint, /its pages were being listed/)
  assert.equal(started.length, 1)
})

test('microlink_crawl sends its arguments to every page', async t => {
  const { read, requests } = await connect(t, { pages: createPages(1) })
  await read({
    limit: '5',
    include: '["/p/*", "/q/*"]',
    exclude: '/p/old',
    markdown: true,
    data: '{"price":{"selector":".price","attr":"text"}}',
    meta: false,
    pageSize: 3
  })
  assert.deepEqual(requests[0].params, {
    url: SITE,
    meta: 'false',
    'data.markdown.attr': 'markdown',
    'data.price.selector': '.price',
    'data.price.attr': 'text',
    'crawl.limit': '5',
    'crawl.include.0': '/p/*',
    'crawl.include.1': '/q/*',
    'crawl.exclude': '/p/old',
    'crawl.pageSize': '3'
  })
})

test('microlink_crawl follows links with `depth`, and says that `total` grows', async t => {
  const { read, requests, started } = await connect(t, {
    pages: createPages(4),
    checks: 2,
    foundBy: checked => [1, 2, 4][checked]
  })
  const first = await read({ depth: '2' })
  const check = await read({ depth: 2, start: false })
  const later = await read({ depth: 2, start: false })
  assert.deepEqual([first.total, check.total, later.total], [1, 2, 4])
  assert.match(
    check.hint,
    /1 of the 2 pages found so far were finished.*more can be found/
  )
  const ended = await read({ depth: 2, start: false })
  assert.equal(ended.status, 'ended')
  assert.equal(ended.total, 4)
  assert.ok(requests.every(({ params }) => params['crawl.depth'] === '2'))
  assert.equal(started.length, 1)
})

test('microlink_crawl says that the links of a crawl with `depth` can be missing', async t => {
  const readEnded = async args => {
    const { read } = await connect(t, {
      pages: createPages(1),
      truncated: true
    })
    await read(args)
    return read({ ...args, start: false })
  }
  const withDepth = await readEnded({ depth: 2 })
  assert.match(
    withDepth.hint,
    /`limit` or a limit of the API left pages or links out.*the links of a page were lost, or the crawl stopped before it followed them.*Say so/
  )
  assert.doesNotMatch(withDepth.hint, /only the links of `url`/)
  const withoutDepth = await readEnded({})
  assert.match(
    withoutDepth.hint,
    /only the links of `url`.*`depth` of 2 or more follows the links of those pages too/
  )
})

test('microlink_crawl says how long its pages can be read', async t => {
  const { client } = await connect(t, { pages: createPages(1) })
  const { tools } = await client.listTools()
  const { description, outputSchema } = tools.find(
    ({ name }) => name === 'microlink_crawl'
  )
  assert.match(
    description,
    /pages can be read until 24 hours after the crawl ends, or for the `ttl` of the call that starts it/
  )
  assert.match(
    JSON.stringify(outputSchema),
    /24 hours after `endedAt`, or the `ttl` of the call that started the crawl\. Reading them does not move it/
  )
})

test('microlink_crawl keeps a crawl for the `ttl` of the call that starts it', async t => {
  const { client, read, requests, started } = await connect(t, {
    pages: createPages(1)
  })
  const daysKept = ({ endedAt, expiresAt }) =>
    (Date.parse(expiresAt) - Date.parse(endedAt)) / DAY_MS
  const withKey = args => read({ apiKey: 'test-key', ...args })
  await withKey({ ttl: '7d' })
  assert.equal(daysKept(await withKey({ ttl: '7d', start: false })), 7)
  assert.equal(daysKept(await withKey({ start: false })), 7)
  assert.equal(daysKept(await withKey({ ttl: '2d', start: false })), 7)
  assert.equal(started.length, 1)
  assert.deepEqual(
    requests.map(({ params }) => params.ttl),
    ['7d', '7d', undefined, '2d']
  )
  const { tools } = await client.listTools()
  const { ttl } = tools.find(({ name }) => name === 'microlink_crawl')
    .inputSchema.properties
  assert.match(ttl.description, /call that starts the crawl/)
  assert.match(ttl.description, /needs an API key/)
})

test('the faked crawl reads a `ttl` as the API does', async t => {
  const { crawl, read, started } = await connect(t, { pages: createPages(1) })
  const withKey = { apiKey: 'test-key' }
  const hoursKept = async (ttl, url) => {
    await read({ ...withKey, url, ttl })
    const { endedAt, expiresAt } = await read({
      ...withKey,
      url,
      start: false
    })
    return (Date.parse(expiresAt) - Date.parse(endedAt)) / (60 * 60 * 1000)
  }
  for (const [index, [ttl, hours]] of [
    [undefined, 24],
    ['min', 1 / 60],
    ['90s', 0.025],
    ['36h', 36],
    ['5 days', 120],
    ['1w', 168],
    [432_000_000, 120],
    ['432000000', 120]
  ].entries()) {
    assert.equal(await hoursKept(ttl, `${SITE}/${index}`), hours, String(ttl))
  }
  for (const [index, ttl] of ['30d', '31d', 'max'].entries()) {
    const kept = await hoursKept(ttl, `${SITE}/long/${index}`)
    assert.ok(kept >= 720 && kept <= 721.1, `${ttl} keeps ${kept} hours`)
  }
  const before = started.length
  for (const [args, code] of [
    [{ ...withKey, ttl: '5 fortnights' }, 'EINVALQUERY'],
    [{ ...withKey, ttl: '' }, 'EINVALQUERY'],
    [{ ...withKey, ttl: '30s' }, 'EINVALTTL'],
    [{ ...withKey, ttl: '32d' }, 'EINVALTTL'],
    [{ ttl: '7d' }, 'ETTL']
  ]) {
    const result = await crawl(args)
    assert.ok(result.isError, String(args.ttl))
    assert.equal(
      JSON.parse(result.content[0].text).code,
      code,
      String(args.ttl)
    )
  }
  assert.equal(started.length, before)
  await read({ url: `${SITE}/default`, ttl: '1d' })
  assert.equal(started.length, before + 1)
})

test('microlink_crawl describes `depth`, and refuses a wrong one without a request', async t => {
  const { client, crawl, requests } = await connect(t, {
    pages: createPages(1)
  })
  const { tools } = await client.listTools()
  const tool = tools.find(({ name }) => name === 'microlink_crawl')
  const { depth, url } = tool.inputSchema.properties
  assert.match(url.description, /unless you set `depth` to 2 or more/)
  assert.equal(depth.minimum, 1)
  assert.equal(depth.maximum, 5)
  assert.match(depth.description, /under the path of `url`/)
  assert.match(depth.description, /A sitemap file as `url` .* sets no path/)
  assert.match(
    depth.description,
    /`include` and `exclude` do not leave out the page at `url`/
  )
  assert.match(
    depth.description,
    /With no sitemap, 1 only adds the page at `url`/
  )
  assert.match(
    tool.description,
    /`total` grows while the crawl runs, and is final only when `status` is "ended"/
  )
  for (const wrong of [0, 6, 1.5, 'two', true]) {
    assert.equal((await crawl({ depth: wrong })).isError, true, String(wrong))
  }
  assert.equal(requests.length, 0)
})

test('microlink_crawl needs `limit`, and refuses what a crawl cannot take', async t => {
  const { client, crawl, requests } = await connect(t, {
    pages: createPages(1)
  })
  const { tools } = await client.listTools()
  const { inputSchema } = tools.find(({ name }) => name === 'microlink_crawl')
  assert.deepEqual(inputSchema.required, ['url', 'limit'])
  for (const args of [
    { limit: undefined },
    { limit: 0 },
    { limit: 10_001 },
    { force: true },
    { detach: true }
  ]) {
    assert.equal((await crawl(args)).isError, true)
  }
  assert.equal(requests.length, 0)
})

test('microlink_crawl never starts a crawl with `start`: false or a cursor', async t => {
  const { crawl, started } = await connect(t, { pages: createPages(1) })
  for (const args of [{ start: false }, { cursor: 'eyJmcm9tIjoxfQ' }]) {
    const result = await crawl(args)
    assert.equal(result.isError, true)
    const error = JSON.parse(result.content[0].text)
    assert.equal(error.code, 'ECRAWLNOTFOUND')
    assert.equal(error.reason, 'crawl_not_found')
    assert.equal(
      error.message,
      'There is no crawl to read with these arguments and this API key.'
    )
    assert.match(error.hint, /API key changed.*ask the user first/)
  }
  assert.equal(started.length, 0)
})

test('microlink_crawl says what is missing from an ended crawl', async t => {
  const readEnded = async api => {
    const { read } = await connect(t, api)
    if (api.pages.length > 0) await read()
    return read()
  }
  const errors = [{ url: SITE, code: 'EROBOTS', message: 'It answered 500' }]
  const quota = await readEnded({
    pages: createPages(2),
    total: 9,
    stopped: 'quota',
    errors
  })
  assert.match(quota.hint, /quota ran out, so 7 pages were not requested/)
  assert.match(
    quota.hint,
    /may have, pages that are not in this crawl.*no sitemap could be read.*only the links of `url`.*Say so/
  )
  assert.deepEqual(quota.errors, errors)
  for (const [stopped, reason] of [
    ['time', /reached its 24 hours/],
    ['error', /could not go on/]
  ]) {
    assert.match(
      (await readEnded({ pages: createPages(1), stopped })).hint,
      reason
    )
  }
  assert.match((await readEnded({ pages: [] })).hint, /^No page matches\.$/)
  assert.match(
    (await readEnded({ pages: [], disallowed: 3 })).hint,
    /robots\.txt of the site refuses every page/
  )
})

test('microlink_crawl skips no page when they do not fit in a tool result', async t => {
  const pages = createPages(9, withLongText(LONG_PAGE))
  const { crawl, read, requests } = await connect(t, { pages })
  await read({ markdown: true })
  const seen = []
  let args = { markdown: true, start: false }
  while (args) {
    const result = await crawl(args)
    assert.ok(result.content[0].text.length <= MAX_TEXT_RESULT_LENGTH)
    const answer = result.structuredContent.data
    if (answer.pagesTruncated) {
      assert.equal('cursor' in answer, false)
      const [, pageSize] = /`pageSize`: (\d+)/.exec(answer.hint)
      assert.ok(Number(pageSize) < (args.pageSize ?? 10))
      args = { ...args, pageSize: Number(pageSize) }
      continue
    }
    seen.push(...answer.pages)
    args = answer.cursor && { ...args, cursor: answer.cursor }
  }
  assert.deepEqual(seen, pages)
  assert.equal(requests.length, 7)
})

test('microlink_crawl cuts a page that does not fit on its own, and goes on after it', async t => {
  const pages = createPages(2, withLongText(MAX_TEXT_RESULT_LENGTH * 2))
  const { read } = await connect(t, { pages })
  await read({ markdown: true })
  const answer = await read({ markdown: true, start: false, pageSize: 1 })
  assert.equal(answer.pagesTruncated, true)
  assert.equal(answer.pages[0].url, pages[0].url)
  assert.ok(answer.pages[0].data.markdown.length > 0)
  assert.match(answer.hint, /too long for a tool result.*this `cursor`/)
  const last = await read({
    markdown: true,
    pageSize: 1,
    cursor: answer.cursor
  })
  assert.equal(last.pages[0].url, pages[1].url)
  assert.equal(last.cursor, null)
})

const failWith = (statusCode, code, headers) => ({
  statusCode,
  headers,
  body: { status: 'fail', code, message: `Refused with ${code}` }
})

const errorOf = result => {
  assert.equal(result.isError, true)
  return JSON.parse(result.content[0].text)
}

const followHints = async ({ crawl }, args) => {
  await crawl(args)
  const seen = []
  let calls = 0
  let next = { ...args, start: false }
  while (next) {
    assert.ok(++calls < 200, 'the hints never end')
    const result = await crawl(next)
    assert.ok(!result.isError, result.content[0].text)
    assert.ok(result.content[0].text.length <= MAX_TEXT_RESULT_LENGTH)
    assert.equal(result.structuredContent.truncated, undefined)
    const answer = result.structuredContent.data
    if (answer.pagesTruncated && !('cursor' in answer)) {
      assert.match(
        answer.hint,
        /`start`: false, and the same `cursor` if it had one.*Change no other argument/
      )
      const pageSize = Number(/`pageSize`: (\d+)/.exec(answer.hint)[1])
      assert.ok(pageSize >= 1 && pageSize < next.pageSize)
      next = { ...next, pageSize }
      continue
    }
    seen.push(...answer.pages)
    next = answer.cursor && { ...next, cursor: answer.cursor }
  }
  return seen
}

test('microlink_crawl loses no page when its hint is what does not fit', async t => {
  for (const [count, length, pageSizes] of [
    [2000, 0, [10_000]],
    [400, 1_200, [115, 120, 122, 124, 126, 128, 130, 400]],
    [600, 200, [300, 310, 320, 330, 340, 600]]
  ]) {
    const pages = createPages(count, () => ({
      data: { title: 'a', description: 'b'.repeat(length) }
    }))
    for (const pageSize of pageSizes) {
      await t.test(`${count} pages, pageSize ${pageSize}`, async t => {
        const api = await connect(t, { pages })
        const seen = await followHints(api, { limit: 10_000, pageSize })
        assert.deepEqual(seen, pages)
        assert.equal(api.started.length, 1)
      })
    }
  }
})

test('microlink_crawl names a page that cannot be cut, and goes on after it', async t => {
  const numbers = Object.fromEntries(
    Array.from({ length: 20_000 }, (_, index) => [`n${index}`, index])
  )
  const pages = createPages(3, index => ({
    data: index === 0 ? numbers : { title: 'small' }
  }))
  const { read, ...api } = await connect(t, { pages })
  await read()
  const first = await read({ start: false })
  assert.match(first.hint, /^The first page of this answer is too long/)
  assert.deepEqual(first.pages, [])
  const alone = await read({ start: false, pageSize: 1 })
  assert.ok(alone.hint.includes(`${pages[0].url} is too long`))
  assert.match(alone.hint, /left out/)
  assert.deepEqual(alone.pages, [{ ...pages[0], data: null }])
  assert.ok(alone.cursor)
  const seen = await followHints(api, { pageSize: 10 })
  assert.deepEqual(
    seen.map(({ url }) => url),
    pages.map(({ url }) => url)
  )
})

test('microlink_crawl proposes a larger `pageSize` when it fits', async t => {
  const { read } = await connect(t, { pages: createPages(50) })
  await read()
  assert.match(
    (await read({ start: false })).hint,
    /With `pageSize`: 20 it takes fewer requests/
  )
  const large = await connect(t, {
    pages: createPages(9, withLongText(LONG_PAGE))
  })
  await large.read()
  const { hint } = await large.read({ start: false, pageSize: 2 })
  assert.match(hint, /this `cursor`/)
  assert.doesNotMatch(hint, /`pageSize`/)
})

test('microlink_crawl lists the first errors only', async t => {
  const errors = Array.from({ length: 3000 }, (_, index) => ({
    url: `${SITE}/${index}`,
    code: 'ESTATUS',
    message: 'It answered 500'
  }))
  const { read } = await connect(t, { pages: createPages(1), errors })
  await read()
  const answer = await read({ start: false })
  assert.deepEqual(answer.errors, errors.slice(0, 20))
  assert.match(answer.hint, /lists the first 20 of 3000/)
  const long = errors
    .slice(0, 20)
    .map(error => ({ ...error, message: 'a'.repeat(10_000) }))
  const api = await connect(t, { pages: createPages(1), errors: long })
  await api.read()
  const whole = await api.read()
  assert.equal(whole.errorsTruncated, undefined)
  assert.ok(whole.errors.every(({ message }) => message.length === 300))
})

test('microlink_crawl says that the pages of an earlier crawl can be old', async t => {
  const { read } = await connect(t, { pages: createPages(1) })
  await read()
  assert.equal((await read({ start: false })).hint, undefined)
  assert.match((await read()).hint, /ended before this call.*can be older/)
  const long = await connect(t, {
    pages: createPages(9, withLongText(LONG_PAGE))
  })
  await long.read()
  const cut = await long.read()
  assert.equal(cut.pagesTruncated, true)
  assert.match(cut.hint, /^Only the first 2.*ended before this call/)
  const lone = await long.read({ pageSize: 1, cursor: undefined })
  assert.doesNotMatch(
    (await long.read({ pageSize: 1, cursor: lone.cursor })).hint,
    /ended before this call/
  )
})

test('microlink_crawl keeps the crawl when the quota runs out', async t => {
  for (const { hints, args, says, not } of [
    {
      args: { start: false },
      says: /is kept until 24 hours after its end, or for the `ttl` of the call that started it.*can expire before the quota resets.*same API key.*ask the user before you start one.*Do not add or change the key/,
      not: /repeat the same call/
    },
    {
      args: {},
      says: /^If no earlier call.*started the crawl: .*If one did, or its answer was lost: .*is kept.*Do not add/
    },
    {
      hints: 'remote',
      args: { start: false },
      says: /is kept.*can expire before the quota resets.*ask the user before you start one.*Tell the user/,
      not: /Do not add or change the key/
    }
  ]) {
    await t.test(JSON.stringify({ hints, args }), async t => {
      const { crawl, requests } = await connect(t, {
        hints,
        pages: createPages(1),
        faultAt: call => (call === 2 ? failWith(429, 'ERATE') : undefined)
      })
      await crawl()
      const { hint, code } = errorOf(await crawl(args))
      assert.equal(code, 'ERATE')
      assert.match(hint, says)
      if (not) assert.doesNotMatch(hint, not)
      assert.equal(requests.length, 2)
    })
  }
})

test('microlink_crawl sends one request when the API fails, and says to repeat the call', async t => {
  for (const [statusCode, code] of [
    [500, 'EINTERNAL'],
    [408, 'ETIMEOUT'],
    [503, 'ECRAWLQUEUE']
  ]) {
    await t.test(code, async t => {
      const { crawl, read, requests, started } = await connect(t, {
        pages: createPages(1),
        faultAt: call =>
          call === 2
            ? failWith(statusCode, code, { 'retry-after': '40' })
            : undefined
      })
      await crawl()
      const { hint } = errorOf(await crawl({ start: false }))
      assert.match(
        hint,
        /Wait 40 seconds, then repeat this same call.*3 times in a row, tell the user/
      )
      assert.equal(requests.length, 2)
      assert.equal((await read({ start: false })).status, 'ended')
      assert.equal(started.length, 1)
    })
  }
})

test('microlink_crawl asks for the Markdown on its own, and the rule of the user wins', async t => {
  const { read, requests } = await connect(t, { pages: createPages(1) })
  await read({ markdown: true })
  assert.equal(requests[0].params['data.markdown.attr'], 'markdown')
  await read({ markdown: true, data: { markdown: { attr: 'text' } } })
  assert.equal(requests[1].params['data.markdown.attr'], 'text')
  await read({ data: { price: { selector: '.price' } } })
  assert.equal(requests[2].params['data.price.selector'], '.price')
  assert.equal('data.markdown.attr' in requests[2].params, false)
})

test('microlink_crawl counts the failed pages, and waits when the API does not say', async t => {
  const counts = { started: true, total: 9, completed: 2, failed: 3 }
  const { read, holds } = await connect(t, {
    pages: createPages(1),
    faultAt: call =>
      call === 1
        ? {
            statusCode: 202,
            body: { status: 'pending', data: { crawl: counts } }
          }
        : undefined
  })
  assert.match(
    (await read()).hint,
    /5 of 9 pages were finished when this call began/
  )
  assert.deepEqual(holds, [30_000])
  const stub = await connect(t, {
    pages: createPages(2, index =>
      index ? { data: null, error: { code: 'ETIMEOUT', message: 'Slow' } } : {}
    ),
    total: 9,
    stopped: 'quota'
  })
  await stub.read()
  assert.match((await stub.read()).hint, /so 7 pages were not requested/)
})

test('microlink_crawl says to repeat the call when the connection is lost', async t => {
  const { crawl, requests } = await connect(t, {
    pages: createPages(1),
    faultAt: call => (call === 2 ? 'drop' : undefined)
  })
  await crawl()
  const { hint } = errorOf(await crawl({ start: false }))
  assert.match(
    hint,
    /^The API did not answer this call\..*repeat this same call/
  )
  assert.equal(requests.length, 2)
})

test('microlink_crawl says to repeat the call when the answer is not JSON', async t => {
  const { crawl } = await connect(t, {
    faultAt: () => ({ statusCode: 200, raw: '<html>blocked</html>' })
  })
  const error = errorOf(await crawl())
  assert.equal(error.statusCode, 200)
  assert.equal(error.details, undefined)
  assert.match(
    error.hint,
    /^The API did not answer this call\..*repeat this same call/
  )
})

test('microlink_crawl does not take too many calls at once for a spent quota', async t => {
  const { crawl } = await connect(t, {
    pages: createPages(1),
    faultAt: () => failWith(429, 'ECONCURRENCY', { 'retry-after': '1' })
  })
  const { hint } = errorOf(await crawl({ start: false }))
  assert.match(hint, /wait a second and retry once/)
  assert.doesNotMatch(hint, /quota ran out/)
})

test('microlink_crawl stops the wait and the request when the call is cancelled', async t => {
  const { client, holds, signals } = await connect(t, {
    pages: createPages(1),
    checks: 1
  })
  const controller = new AbortController()
  holds.push = () => controller.abort()
  await assert.rejects(
    client.callTool(
      { name: 'microlink_crawl', arguments: { url: SITE, limit: 1 } },
      undefined,
      { signal: controller.signal }
    )
  )
  await settle()
  assert.ok(signals.length >= 2)
  assert.ok(signals.every(signal => signal.aborted))
})

const answered = (statusCode, headers, body) => () => ({
  statusCode,
  headers,
  body
})

test('microlink_crawl fails with a reason when the API answers without `crawl`', async t => {
  for (const [statusCode, body] of [
    [200, { status: 'success', data: {} }],
    [200, { status: 'success' }],
    [202, { status: 'pending', data: {} }]
  ]) {
    await t.test(JSON.stringify(body), async t => {
      const { crawl, holds } = await connect(t, {
        faultAt: answered(statusCode, {}, body)
      })
      const error = errorOf(await crawl())
      assert.equal(error.code, 'ENOCRAWL')
      assert.match(error.message, /without `crawl`.*Tell the user/)
      assert.deepEqual(holds, [])
    })
  }
})

test('microlink_crawl reads `retry-after` as seconds or as a date', async t => {
  const body = {
    status: 'pending',
    data: { crawl: { started: true, total: 9, completed: 0, failed: 0 } }
  }
  t.mock.method(Date, 'now', () => Date.parse('2026-01-01T00:00:00Z'))
  for (const [retryAfter, held] of [
    ['Thu, 01 Jan 2026 00:00:07 GMT', 7000],
    ['Wed, 31 Dec 2025 23:00:00 GMT', 30_000],
    ['-5', 30_000],
    ['0', 30_000],
    ['soon', 30_000]
  ]) {
    await t.test(retryAfter, async t => {
      const { read, holds } = await connect(t, {
        faultAt: answered(202, { 'retry-after': retryAfter }, body)
      })
      await read()
      assert.deepEqual(holds, [held])
    })
  }
})

test('microlink_crawl gives up on a request that gets no answer in 2 minutes', async t => {
  let sent
  const requested = new Promise(resolve => (sent = resolve))
  const server = createMicrolinkServer({
    fetch: () => {
      sent()
      return new Promise(() => {})
    }
  })
  const client = await connectClient(t, server)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let answer
  const called = client.callTool(
    { name: 'microlink_crawl', arguments: { url: SITE, limit: 1 } },
    undefined,
    { timeout: 60 * 60_000 }
  )
  called.then(result => (answer = result))
  await requested
  t.mock.timers.tick(2 * 60_000 - 1)
  await settle()
  assert.equal(answer, undefined)
  t.mock.timers.tick(1)
  assert.match(
    errorOf(await called).hint,
    /did not answer.*repeat this same call/
  )
})

test('microlink_crawl takes `ECREDITS` for a spent quota whatever its status', async t => {
  const { crawl } = await connect(t, {
    pages: createPages(1),
    faultAt: () => failWith(403, 'ECREDITS')
  })
  const { hint } = errorOf(await crawl({ start: false }))
  assert.match(hint, /quota ran out, so this call was not answered.*is kept/)
})

test('microlink_crawl keeps the cursor or the pages before a page too deep to send', async t => {
  const depth = 100_000
  const deep = `${'{"a":'.repeat(depth)}1${'}'.repeat(depth)}`
  const page = (index, data) =>
    `{"url":"${SITE}/p/${index}","statusCode":200,"data":${data},"error":null}`
  const small = '{"title":"small"}'
  for (const [name, datas, kept] of [
    ['on its own', [deep], [null]],
    ['after another', [small, deep], [{ title: 'small' }]]
  ]) {
    await t.test(name, async t => {
      const server = createMicrolinkServer({
        fetch: async () =>
          new Response(
            `{"status":"success","data":{"crawl":{"total":9,"completed":9,"failed":0,"cursor":"abc","pages":[${datas.map(
              (data, index) => page(index, data)
            )}]}}}`,
            { headers: { 'content-type': 'application/json' } }
          )
      })
      const client = await connectClient(t, server)
      const result = await client.callTool({
        name: 'microlink_crawl',
        arguments: { url: SITE, limit: 9 }
      })
      assert.ok(!result.isError, result.content[0].text)
      const answer = result.structuredContent.data
      assert.equal(answer.pagesTruncated, true)
      assert.deepEqual(
        answer.pages.map(({ data }) => data),
        kept
      )
      assert.equal(answer.cursor, datas.length === 1 ? 'abc' : undefined)
    })
  }
})

for (const statusCode of [200, 501]) {
  test(`a ${statusCode} page that echoes the credentials returns none of them to the model`, async t => {
    const server = createMicrolinkServer({
      fetch: async (input, init) => {
        const request = new Request(input, init)
        const echo = JSON.stringify(Object.fromEntries(request.headers))
        return new Response(`<html>${echo} ${request.url}</html>`, {
          status: statusCode
        })
      }
    })
    const client = await connectClient(t, server)
    const result = await client.callTool({
      name: 'microlink_metadata',
      arguments: {
        url: SITE,
        apiKey: 'ml_key_0001',
        headers: {
          authorization: 'Bearer tok_auth_0002',
          cookie: 'session=sess_cook_0004',
          'x-api-header-x-auth-token': 'tok_fwd_0005'
        }
      }
    })
    const output = JSON.stringify(result)

    assert.ok(result.isError, output)
    assert.match(output, /redacted/)
    for (const secret of [
      'ml_key_0001',
      'tok_auth_0002',
      'sess_cook_0004',
      'tok_fwd_0005'
    ]) {
      assert.ok(!output.includes(secret), `${secret} in ${output}`)
    }
  })
}
