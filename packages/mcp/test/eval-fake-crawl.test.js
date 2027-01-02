import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const SERVER = fileURLToPath(new URL('../src/index.js', import.meta.url))
const FAKE = new URL('../evals/fake-crawl.js', import.meta.url).href
const SITE = 'https://shop.com'

const connect = async (t, env) => {
  const client = new Client({ name: 'eval-fake', version: '1.0.0' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', FAKE, SERVER],
      env: {
        XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
        MICROLINK_API_KEY: '',
        ...env
      }
    })
  )
  t.after(() => client.close())
  return async (tool, args) => {
    const result = await client.callTool({
      name: `microlink_${tool}`,
      arguments: { url: SITE, ...args }
    })
    return result.isError
      ? JSON.parse(result.content[0].text)
      : result.structuredContent.data
  }
}

test('the faked crawl runs, ends and has the answer on its last page', async t => {
  const call = await connect(t)
  const crawl = args => call('crawl', { limit: 30, include: '/p/*', ...args })
  assert.equal((await crawl()).status, 'pending')
  assert.equal((await crawl({ start: false })).status, 'pending')
  const first = await crawl({ start: false, pageSize: 50 })
  assert.equal(first.status, 'ended')
  assert.doesNotMatch(JSON.stringify(first), /kingfisher/)
  const last = await crawl({ start: false, cursor: first.cursor })
  assert.match(last.pages.at(-1).data.description, /kingfisher/)
  assert.equal(last.cursor, null)
  assert.equal(first.truncated, false)

  const short = { limit: 5, include: '/q/*' }
  assert.equal((await crawl(short)).status, 'pending')
  assert.equal(
    (await crawl({ ...short, exclude: '/q/1', start: false })).code,
    'ECRAWLNOTFOUND'
  )
  const sitemap = await call('sitemap')
  assert.deepEqual([sitemap.source, sitemap.total], ['sitemap', first.total])
  assert.equal((await call('metadata')).code, 'EPROXYNEEDED')
})

test('without a sitemap, only a faked crawl with `depth` of 2 or more has the answer', async t => {
  const call = await connect(t, { EVAL_WITHOUT_SITEMAP: 'true' })
  const { source, total } = await call('sitemap')
  assert.deepEqual([source, total], ['links', 3])

  const readAll = async args => {
    const crawl = more =>
      call('crawl', { limit: 30, pageSize: 50, ...args, ...more })
    await crawl()
    await crawl({ start: false })
    const first = await crawl({ start: false })
    const last = first.cursor
      ? await crawl({ start: false, cursor: first.cursor })
      : { pages: [] }
    return { ...first, pages: [...first.pages, ...last.pages] }
  }
  const [listed, one, followed] = await Promise.all([
    readAll(),
    readAll({ depth: 1 }),
    readAll({ depth: 2 })
  ])
  assert.deepEqual(
    one.pages.map(({ url }) => url),
    [SITE, ...listed.pages.map(({ url }) => url)]
  )
  assert.equal(one.truncated, false)
  assert.doesNotMatch(JSON.stringify(one), /kingfisher/)
  assert.equal(listed.pages.length, 3)
  assert.equal(listed.truncated, true)
  assert.doesNotMatch(JSON.stringify(listed), /kingfisher/)
  assert.equal(followed.pages.length, 16)
  assert.match(JSON.stringify(followed), /kingfisher/)
})

test('the faked crawl gets the key, so it keeps a crawl for its `ttl`', async t => {
  const call = await connect(t, { MICROLINK_API_KEY: 'test-key' })
  const crawl = args => call('crawl', { limit: 5, ttl: '7d', ...args })
  assert.equal((await crawl()).status, 'pending')

  const keyless = await connect(t)
  assert.equal((await keyless('crawl', { limit: 5, ttl: '7d' })).code, 'ETTL')
})
