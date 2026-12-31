import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const SERVER = fileURLToPath(new URL('../src/index.js', import.meta.url))
const FAKE = new URL('../evals/fake-crawl.js', import.meta.url).href
const SITE = 'https://shop.com'

test('the faked crawl runs, ends and has the answer on its last page', async t => {
  const client = new Client({ name: 'eval-fake', version: '1.0.0' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', FAKE, SERVER],
      env: {
        XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
        MICROLINK_API_KEY: ''
      }
    })
  )
  t.after(() => client.close())
  const call = async (tool, args) => {
    const result = await client.callTool({
      name: `microlink_${tool}`,
      arguments: { url: SITE, ...args }
    })
    return result.isError
      ? JSON.parse(result.content[0].text)
      : result.structuredContent.data
  }

  const crawl = args => call('crawl', { limit: 30, include: '/p/*', ...args })
  assert.equal((await crawl()).status, 'pending')
  assert.equal((await crawl({ start: false })).status, 'pending')
  const first = await crawl({ start: false, pageSize: 50 })
  assert.equal(first.status, 'ended')
  assert.doesNotMatch(JSON.stringify(first), /kingfisher/)
  const last = await crawl({ start: false, cursor: first.cursor })
  assert.match(last.pages.at(-1).data.description, /kingfisher/)
  assert.equal(last.cursor, null)

  const short = { limit: 5, include: '/q/*' }
  assert.equal((await crawl(short)).status, 'pending')
  assert.equal(
    (await crawl({ ...short, exclude: '/q/1', start: false })).code,
    'ECRAWLNOTFOUND'
  )
  assert.equal((await call('sitemap')).total, first.total)
  assert.equal((await call('metadata')).code, 'EPROXYNEEDED')
})
