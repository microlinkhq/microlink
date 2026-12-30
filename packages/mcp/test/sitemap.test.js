import test from 'node:test'
import assert from 'node:assert/strict'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { MAX_TEXT_RESULT_LENGTH } from '../src/fit-result.js'
import { createMicrolinkServer, REMOTE_INSTRUCTIONS } from '../src/index.js'

const SITE = 'https://shop.com'

const MAX_PAGES_PER_ANSWER = 50_000

const createPages = (count, path = '/p/') =>
  Array.from({ length: count }, (_, index) => ({
    url: `${SITE}${path}${String(index).padStart(6, '0')}`,
    lastmod: index % 2 ? null : '2026-12-01'
  }))

const encode = after =>
  Buffer.from(JSON.stringify({ after })).toString('base64url')

const decode = cursor => JSON.parse(Buffer.from(cursor, 'base64url')).after

const refuse = message =>
  Response.json(
    { status: 'fail', code: 'EINVALQUERY', message },
    { status: 400 }
  )

const answerWith =
  ({ pages, errors, source, cursorPadding = 0 }) =>
    params => {
      const limit = Number(params.get('sitemap.limit'))
      if (!(limit >= 1 && limit <= MAX_PAGES_PER_ANSWER)) {
        return refuse('The limit is from 1 to 50000')
      }
      const patterns = [...params].filter(([key]) =>
        /^sitemap\.(?:in|ex)clude\b/.test(key)
      )
      if (patterns.some(([, path]) => !path.startsWith('/'))) {
        return refuse('Each path starts with `/`')
      }
      const cursor = params.get('sitemap.cursor')
      if (cursor === 'not-ours') return refuse('The cursor is not valid')
      const start = cursor
        ? pages.findIndex(({ url }) => url === decode(cursor)) + 1
        : 0
      const end = Math.min(start + limit, pages.length)
      const sitemap = {
        ...(source && { source }),
        total: pages.length,
        pages: pages.slice(start, end),
        cursor:
        end < pages.length
          ? encode(pages[end - 1].url) + '.'.repeat(cursorPadding)
          : null,
        errors
      }
      return Response.json({ status: 'success', data: { sitemap } })
    }

async function connect (
  t,
  { pages = [], errors = [], source, cursorPadding, ...options } = {}
) {
  const requests = []
  const answer = answerWith({ pages, errors, source, cursorPadding })
  const server = createMicrolinkServer({
    ...options,
    fetch: async (input, init) => {
      const { searchParams } = new URL(new Request(input, init).url)
      requests.push(Object.fromEntries(searchParams))
      return answer(searchParams)
    }
  })
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
  const list = args =>
    client.callTool({
      name: 'microlink_sitemap',
      arguments: { url: SITE, ...args }
    })
  const read = async args => {
    const result = await list(args)
    assert.ok(!result.isError, result.content[0].text)
    return result.structuredContent.data
  }
  return { client, list, read, requests }
}

test('microlink_sitemap lists 100 pages by default, with the cursor of the next ones', async t => {
  const pages = createPages(248)
  const { read, requests } = await connect(t, { pages })
  const first = await read()
  assert.equal(first.total, 248)
  assert.deepEqual(first.pages, pages.slice(0, 100))
  assert.match(first.hint, /repeat this call with this `cursor`/)
  assert.deepEqual(requests, [
    { url: SITE, meta: 'false', 'sitemap.limit': '100' }
  ])

  const second = await read({ cursor: first.cursor })
  assert.deepEqual(second.pages, pages.slice(100, 200))
  const last = await read({ cursor: second.cursor })
  assert.deepEqual(last.pages, pages.slice(200))
  assert.equal(last.cursor, null)
  assert.equal('hint' in last, false)
  assert.equal(requests.length, 3)
})

test('microlink_sitemap publishes its inputs and its default limit', async t => {
  const { client } = await connect(t)
  const { tools } = await client.listTools()
  const { inputSchema } = tools.find(({ name }) => name === 'microlink_sitemap')
  assert.match(inputSchema.properties.limit.description, /100 by default/)
  assert.deepEqual(inputSchema.required, ['url'])
  assert.deepEqual(Object.keys(inputSchema.properties).sort(), [
    'apiKey',
    'cursor',
    'exclude',
    'force',
    'include',
    'limit',
    'subdomains',
    'url'
  ])
})

test('microlink_sitemap sends the filters, also when a client writes them as text', async t => {
  const { read, requests } = await connect(t, { pages: createPages(1) })
  await read({
    include: '["/shoes/*", "/bags/*"]',
    exclude: '/shoes/old',
    subdomains: 'true',
    limit: '5',
    force: true
  })
  assert.deepEqual(requests, [
    {
      url: SITE,
      meta: 'false',
      force: 'true',
      'sitemap.include.0': '/shoes/*',
      'sitemap.include.1': '/bags/*',
      'sitemap.exclude': '/shoes/old',
      'sitemap.subdomains': 'true',
      'sitemap.limit': '5'
    }
  ])
})

test('microlink_sitemap shows the sitemaps that could not be read', async t => {
  const errors = [
    { url: `${SITE}/old.xml`, message: 'The sitemap answered 404' }
  ]
  const { read } = await connect(t, { pages: createPages(1), errors })
  assert.deepEqual((await read()).errors, errors)
})

const LINKS_HINT = /only the links of the page at `url`.*say so in your answer/

test('microlink_sitemap says when the pages are only the links of one page', async t => {
  const pages = createPages(150)
  const { read } = await connect(t, { pages, source: 'links' })
  const first = await read()
  assert.equal(first.source, 'links')
  assert.match(first.hint, LINKS_HINT)
  assert.match(first.hint, /repeat this call with this `cursor`/)
  const last = await read({ cursor: first.cursor })
  assert.equal(last.cursor, null)
  assert.match(last.hint, LINKS_HINT)
})

test('microlink_sitemap has no such hint for pages of a sitemap, or for an old cached answer', async t => {
  for (const source of ['sitemap', undefined]) {
    const { read } = await connect(t, { pages: createPages(3), source })
    const answer = await read()
    assert.equal(answer.source, source)
    assert.equal('source' in answer, source !== undefined)
    assert.equal('hint' in answer, false)
  }
})

test('a cut list of links keeps both hints, and the call it asks for fits', async t => {
  const pages = createPages(3000)
  const { read } = await connect(t, { pages, source: 'links' })
  const cut = await read({ limit: 3000 })
  assert.equal(cut.pagesTruncated, true)
  assert.equal(cut.source, 'links')
  assert.match(cut.hint, LINKS_HINT)
  const limit = Number(/`limit`: (\d+)/.exec(cut.hint)[1])
  const whole = await read({ limit })
  assert.equal(whole.pagesTruncated, undefined)
  assert.deepEqual(whole.pages, pages.slice(0, limit))

  const giant = createPages(1, `/${'x'.repeat(200_000)}/`)
  const deadEnd = await (
    await connect(t, { pages: giant, source: 'links' })
  ).read({ limit: 1 })
  assert.match(deadEnd.hint, LINKS_HINT)
  assert.match(deadEnd.hint, /a lower `limit` cannot make it fit/)
  assert.equal('cursor' in deadEnd, false)
})

test('microlink_sitemap reads a site to the end without missing a page, also when pages are cut', async t => {
  const pages = createPages(5000)
  const { list, requests } = await connect(t, { pages })
  const cut = await list({ limit: 4000 })
  assert.ok(cut.content[0].text.length <= MAX_TEXT_RESULT_LENGTH)
  const { data } = cut.structuredContent
  assert.equal(data.pagesTruncated, true)
  assert.equal('cursor' in data, false)
  const limit = Number(/`limit`: (\d+)/.exec(data.hint)[1])
  assert.equal(limit, data.pages.length)
  assert.ok(limit > 1000, `${limit} pages fit`)

  const seen = []
  let cursor
  do {
    const result = await list({ limit, ...(cursor && { cursor }) })
    const answer = result.structuredContent.data
    assert.equal(answer.pagesTruncated, undefined)
    seen.push(...answer.pages)
    cursor = answer.cursor
  } while (cursor)
  assert.deepEqual(seen, pages)
  assert.equal(requests.length, 1 + Math.ceil(pages.length / limit))
})

test('the `limit` of the hint always gives an answer with a cursor, for any URL', async t => {
  const SITE_PAGES = 3000
  const paths = ['x', 'é', '漢', '"', '😀'].flatMap(character =>
    [1, 60, 170, 400, 1000, 2000].map(length => character.repeat(length))
  )
  for (const path of paths) {
    const pages = createPages(SITE_PAGES, `/${path}/`)
    const { read, requests } = await connect(t, { pages })
    const cut = await read({ limit: SITE_PAGES })
    assert.equal(cut.pagesTruncated, true)
    const limit = Number(/`limit`: (\d+)/.exec(cut.hint)[1])
    const whole = await read({ limit })
    assert.deepEqual(whole.pages, pages.slice(0, limit))
    assert.equal(decode(whole.cursor), pages[limit - 1].url)
    assert.equal(requests.length, 2)
  }
})

test('an answer of one page that cannot fit never says to repeat it', async t => {
  const giant = [
    { pages: createPages(3, `/${'x'.repeat(200_000)}/`), cursorPadding: 0 },
    { pages: createPages(3), cursorPadding: 200_000 }
  ]
  for (const site of giant) {
    const { read } = await connect(t, site)
    const answer = await read({ limit: 1 })
    assert.equal(answer.pagesTruncated, true)
    assert.equal('cursor' in answer, false)
    assert.equal('cursorTruncated' in answer, false)
    assert.match(answer.hint, /a lower `limit` cannot make it fit/)
    assert.equal(answer.pages.length, 1)
  }
})

test('a page that cannot fit keeps all of its URL that fits', async t => {
  const pages = createPages(1, `/${'x'.repeat(200_000)}/`)
  const { read } = await connect(t, { pages })
  const answer = await read({ limit: 1 })
  assert.match(answer.hint, /a lower `limit` cannot make it fit/)
  assert.ok(answer.pages[0].url.length > 140_000)
})

test('a dead end that fills a tool result is not cut a second time', async t => {
  for (let room = 200; room < 500; room += 10) {
    const path = `/${'x'.repeat(MAX_TEXT_RESULT_LENGTH - room)}/`
    const { list } = await connect(t, {
      pages: createPages(2, path),
      cursorPadding: MAX_TEXT_RESULT_LENGTH
    })
    const result = await list({ limit: 1 })
    assert.match(
      result.structuredContent.data.hint,
      /a lower `limit` cannot make it fit/
    )
    assert.equal(result.structuredContent.truncated, undefined, `${room}`)
  }
})

test('two pages that do not fit together are read one at a time', async t => {
  const pages = createPages(3, `/${'x'.repeat(60_000)}/`)
  const { read } = await connect(t, { pages })
  const cut = await read({ limit: 2 })
  assert.match(cut.hint, /repeat this call with `limit`: 1\./)
})

test('the `limit` of the hint counts the cursor the repeated call has', async t => {
  const pages = createPages(3000)
  const { read, requests } = await connect(t, { pages, cursorPadding: 20_000 })
  const cut = await read({ limit: 2000 })
  const limit = Number(/`limit`: (\d+)/.exec(cut.hint)[1])
  assert.equal((await read({ limit })).pages.length, limit)
  assert.equal(requests.length, 2)
})

test('a cursor that does not fit next to its pages is never cut', async t => {
  const pages = createPages(300)
  const { read } = await connect(t, { pages, cursorPadding: 149_000 })
  const answer = await read()
  assert.equal('cursor' in answer, false)
  assert.equal('cursorTruncated' in answer, false)
  assert.ok(Number(/`limit`: (\d+)/.exec(answer.hint)[1]) < 100)
})

test('following the hints reaches the end of the site, however long the cursors are', async t => {
  const pages = createPages(3000)
  for (const cursorPadding of [300, 1000, 4000, 20_000]) {
    const { read } = await connect(t, { pages, cursorPadding })
    const seen = []
    const asked = new Set()
    let next = { limit: pages.length }
    while (next) {
      const call = JSON.stringify(next)
      assert.ok(!asked.has(call), `the call is repeated: ${call.slice(0, 40)}`)
      asked.add(call)
      const answer = await read(next)
      if (answer.pagesTruncated) {
        next = { ...next, limit: Number(/`limit`: (\d+)/.exec(answer.hint)[1]) }
        continue
      }
      seen.push(...answer.pages)
      next = answer.cursor && { ...next, cursor: answer.cursor }
    }
    assert.deepEqual(seen, pages)
  }
})

const OUT_OF_TIME = {
  url: `${SITE}/slow.xml`,
  message: 'The sitemap was not read in time'
}

test('a partial answer says to repeat the call with `force` before using its cursor', async t => {
  const pages = createPages(250)
  const { read } = await connect(t, { pages, errors: [OUT_OF_TIME] })
  const partial = await read()
  assert.equal(decode(partial.cursor), pages[99].url)
  assert.match(partial.hint, /Before you use it, repeat .* `force`: true/)
  assert.match(
    partial.hint,
    /Keep that answer, unless its `total` is under 125, or it is partial too and its `total` is lower/
  )

  const again = await read({ force: true })
  assert.match(again.hint, /Do not try again/)
  assert.match(again.hint, /this `cursor` and without `force`/)
})

test('the hint says under which `total` the next answer was blocked', async t => {
  const pages = createPages(251)
  const blocked = {
    pages: [],
    errors: [{ url: SITE, message: 'The sitemap answered 429' }]
  }
  const first = await (await connect(t, { pages })).read()
  const under = Number(
    /`total` of a next answer is under (\d+)/.exec(first.hint)[1]
  )
  assert.equal(under, 126)
  assert.match(first.hint, /repeat it once with `force`: true/)

  const site = await connect(t, blocked)
  const next = await site.read({ cursor: first.cursor })
  assert.equal(next.cursor, null)
  assert.ok(next.total < under)

  const partial = await connect(t, { pages, errors: [OUT_OF_TIME] })
  const forced = await partial.read({ force: true })
  assert.match(forced.hint, /is under 126, half of this one/)
})

test('a full list of errors is partial, whatever its messages say', async t => {
  const errors = Array.from({ length: 100 }, (_, index) => ({
    url: `${SITE}/${index}.xml`,
    message: 'The sitemap answered 503'
  }))
  const { read } = await connect(t, { pages: createPages(250), errors })
  assert.match(
    (await read()).hint,
    /Before you use it, repeat .* `force`: true/
  )
})

test('a partial answer without a cursor says that pages can be missing', async t => {
  const { read } = await connect(t, {
    pages: createPages(3),
    errors: [OUT_OF_TIME]
  })
  const partial = await read()
  assert.equal(partial.cursor, null)
  assert.match(partial.hint, /pages can be missing.* `force`: true/)
  assert.match((await read({ force: true })).hint, /Do not try again/)
})

test('errors that a repeat does not clear keep the usual hint', async t => {
  const errors = [
    'Only 500 sitemaps are read per request. Not read: 1,200',
    'Some sitemap addresses are not valid. Not listed: 4',
    'The sitemap answered 503'
  ].map(message => ({ url: SITE, message }))
  const { read } = await connect(t, { pages: createPages(250), errors })
  const answer = await read()
  assert.match(answer.hint, /^There are more pages/)
  assert.deepEqual(answer.errors, errors)
})

test('the code of an error says that an answer is partial, not its text', async t => {
  const pages = createPages(250)
  const message = OUT_OF_TIME.message
  const readWith = async code => {
    const { read } = await connect(t, {
      pages,
      errors: [{ url: SITE, code, message }]
    })
    return read({ limit: 10 })
  }
  const partial = await readWith('ETIMEOUT')
  assert.equal(partial.errors[0].code, 'ETIMEOUT')
  assert.match(partial.hint, /did not read every sitemap/)
  assert.doesNotMatch(
    (await readWith('ESTATUS')).hint,
    /did not read every sitemap/
  )
})

test('a cut partial answer still gives the lower `limit` first', async t => {
  const { read } = await connect(t, {
    pages: createPages(5000),
    errors: [OUT_OF_TIME]
  })
  const cut = await read({ limit: 4000 })
  assert.equal('cursor' in cut, false)
  const limit = Number(/`limit`: (\d+)/.exec(cut.hint)[1])
  assert.match((await read({ limit })).hint, /`force`: true/)
})

test('the `limit` of the hint has room for every other hint', async t => {
  const paths = ['p', 'xxx', 'x'.repeat(6), 'x'.repeat(10)]
  for (const path of paths) {
    const pages = createPages(3000, `/${path}/`).map(({ url }) => ({
      url,
      lastmod: null
    }))
    for (const force of [undefined, true]) {
      const { read } = await connect(t, { pages, errors: [OUT_OF_TIME] })
      const options = { ...(force && { force }) }
      const cut = await read({ limit: pages.length, ...options })
      const limit = Number(/`limit`: (\d+)/.exec(cut.hint)[1])
      const whole = await read({ limit, ...options })
      assert.equal(whole.pages.length, limit)
      assert.equal(decode(whole.cursor), pages[limit - 1].url)
    }
  }
})

test('microlink_sitemap keeps the cursor when only the errors are cut', async t => {
  const errors = Array.from({ length: 100 }, (_, index) => ({
    url: `${SITE}/${'x'.repeat(2000)}${index}.xml`,
    message: 'The sitemap answered 404'
  }))
  const pages = createPages(300)
  const { read } = await connect(t, { pages, errors })
  const answer = await read()
  assert.equal(answer.errorsTruncated, true)
  assert.deepEqual(answer.pages, pages.slice(0, 100))
  assert.deepEqual(
    (await read({ cursor: answer.cursor })).pages,
    pages.slice(100, 200)
  )
})

test('microlink_sitemap returns the error of the API for a cursor it refuses', async t => {
  const { list } = await connect(t, { pages: createPages(3) })
  const result = await list({ cursor: 'not-ours' })
  assert.equal(result.isError, true)
  assert.equal(JSON.parse(result.content[0].text).code, 'EINVALQUERY')
})

test('microlink_sitemap passes on fields it does not know', async t => {
  const pages = [{ url: `${SITE}/a`, lastmod: null, priority: 1 }]
  const errors = [{ url: `${SITE}/old.xml`, message: 'Gone', statusCode: 410 }]
  const { read } = await connect(t, { pages, errors })
  const answer = await read()
  assert.deepEqual(answer.pages, pages)
  assert.deepEqual(answer.errors, errors)
})

test('microlink_sitemap refuses an empty cursor before any request', async t => {
  const { list, requests } = await connect(t)
  assert.equal((await list({ cursor: '' })).isError, true)
  assert.equal(requests.length, 0)
})

test('microlink_sitemap refuses a limit out of range before any request', async t => {
  const { list, requests } = await connect(t)
  for (const limit of [0, 1.5, MAX_PAGES_PER_ANSWER + 1]) {
    assert.equal((await list({ limit })).isError, true)
  }
  assert.equal(requests.length, 0)
})

test('the instructions of every server send page lists to the sitemap tool', async t => {
  const servers = [
    {},
    { headerApiKey: false },
    { hints: 'remote', headerApiKey: false }
  ]
  for (const options of servers) {
    const { client } = await connect(t, options)
    assert.match(
      client.getInstructions(),
      /To list the pages of a site, call sitemap\./
    )
  }
  assert.match(REMOTE_INSTRUCTIONS, /call sitemap\./)
})

test('the sitemap and seo tools point to each other, but not on a remote server', async t => {
  const describe = async options => {
    const { client } = await connect(t, options)
    const { tools } = await client.listTools()
    return Object.fromEntries(
      tools.map(({ name, description }) => [name, description])
    )
  }
  const local = await describe({})
  assert.match(local.microlink_sitemap, /call `microlink_seo`/)
  assert.match(local.microlink_seo, /call `microlink_sitemap`/)
  const remote = await describe({ hints: 'remote' })
  assert.doesNotMatch(remote.microlink_sitemap, /microlink_seo/)
  assert.doesNotMatch(remote.microlink_seo, /microlink_sitemap/)
})

test('microlink_docs knows the sitemap tool', async t => {
  const { client } = await connect(t)
  const { tools } = await client.listTools()
  const docs = tools.find(({ name }) => name === 'microlink_docs')
  assert.ok(docs.inputSchema.properties.product.enum.includes('sitemap'))
})
