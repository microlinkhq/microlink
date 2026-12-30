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

async function connect (t, { hints, ...api } = {}) {
  const holds = []
  t.mock.method(timers, 'setTimeout', async (ms, value, { signal }) => {
    assert.ok(signal instanceof AbortSignal)
    holds.push(ms)
  })
  const { requests, started, endpoint } = await serveCrawl(
    { teardown: close => t.after(close) },
    { retryAfter: 45, ...api }
  )
  const server = createMicrolinkServer({
    hints,
    fetch: async (input, init) => {
      const { search } = new URL(new Request(input, init).url)
      return fetch(`${endpoint}/${search}`)
    }
  })
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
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
  return { client, crawl, read, requests, started, holds }
}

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
    /0 of 12 pages are finished\. Wait 15 seconds more, then repeat this call with `start`: false/
  )
  assert.match(first.hint, /pays for every page again/)

  const check = await read({ start: false })
  assert.equal(check.status, 'pending')
  assert.match(check.hint, /6 of 12 pages/)

  const ended = await read({ start: false })
  assert.equal(ended.status, 'ended')
  assert.deepEqual(ended.pages, pages.slice(0, 10))
  assert.match(ended.hint, /repeat this call with this `cursor`/)

  const last = await read({ start: false, cursor: ended.cursor })
  assert.deepEqual(last.pages, pages.slice(10))
  assert.equal(last.cursor, null)
  assert.equal('hint' in last, false)
  assert.equal(requests.length, 4)
  assert.equal(started.length, 1)
})

test('microlink_crawl holds a pending answer as the API says, for 30 seconds at most', async t => {
  for (const { retryAfter, held, next } of [
    { retryAfter: 1, held: 1000, next: /so now repeat this call/ },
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
  assert.match(listing.hint, /its pages are being listed/)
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
    assert.match(error.hint, /Nothing was started or paid.*ask the user first/)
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
  assert.match(quota.hint, /can|may have, pages that are not in this crawl/)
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
