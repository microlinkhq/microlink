import { fileURLToPath } from 'url'
import $ from 'tinyspawn'
import test from 'ava'
import path from 'path'

import { SITE, createSite, serveSitemap } from './helpers/sitemap-api.mjs'
import create from '../src/main.mjs'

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
  const sitemap = await client.sitemap(SITE, { detach: WEBHOOK })
  t.deepEqual(sitemap.pages, pages)
  t.is(requests[0]['detach.webhook'], WEBHOOK.webhook)
  t.deepEqual(requests.slice(1).map(({ detach }) => detach), ['true', 'true'])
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
  const sitemap = () =>
    create({ endpoint, apiKey: 'secret' }).sitemap(SITE, {
      'detach.webhook': WEBHOOK.webhook
    })
  const joined = await t.throwsAsync(async () => sitemap())
  t.is(joined.code, 'EDETACHED')
  const seen = []
  const looped = await t.throwsAsync(async () => {
    for await (const { url } of sitemap()) seen.push(url)
  })
  t.is(looped.code, 'EDETACHED')
  t.is(seen.length, 2)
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
  for (const flag of ['--include', '--exclude', '--subdomains', '--limit']) {
    t.regex(stdout, new RegExp(`^ *${flag} {2,}\\S`, 'm'))
  }
})
