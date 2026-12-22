import { describe, expect, it } from 'vitest'

import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

import {
  AUDIT_CODE_PATH,
  buildAuditCode
} from '../../scripts/build-audit-code.js'
import {
  RECIPES,
  SEO_AUDIT_FUNCTION_MINIFIED_CODE,
  SEO_LIMITS,
  runRecipe
} from '../../src/recipes/index.js'
import { html, runSeoFunction, sitemapIndex, urlset, xml } from './test-site.js'

const SITE = 'https://example.com'
const MAX_CALLS = 80

const clientFor = (site, calls) => ({
  function: async (url, code, args) => {
    calls.push(args)
    const { value } = await runSeoFunction(code, url, site, { args })
    return { isFulfilled: true, value }
  }
})

const crawl = async (site, limit) => {
  const calls = []
  const batches = []
  const client = clientFor(site, calls)
  let cursor
  do {
    const batch = await runRecipe(client, 'seo', 'audit', SITE, {
      limit,
      cursor
    })
    batches.push(batch)
    cursor = batch.next && JSON.parse(JSON.stringify(batch.next))
  } while (cursor && calls.length < MAX_CALLS)
  const read = batches.flatMap(({ pages }) => pages)
  return {
    calls,
    batches,
    isDone: !cursor,
    fromSitemaps: read
      .filter(({ source }) => source !== 'start')
      .map(({ requested }) => requested)
  }
}

const paths = (prefix, count) =>
  Array.from({ length: count }, (_, index) => `${SITE}/${prefix}${index}`)
const pagesOf = urls => Object.fromEntries(urls.map(url => [url, html()]))

it('sends the minified code its source builds (run `pnpm build` after a change)', async () => {
  expect(readFileSync(AUDIT_CODE_PATH, 'utf8')).toBe(await buildAuditCode())
  expect(RECIPES.seo.audit.code).toBe(SEO_AUDIT_FUNCTION_MINIFIED_CODE)
})

it('leaves room in the request for the code, whichever way it is compressed', () => {
  const sent = new URLSearchParams({
    function: `gz#${gzipSync(SEO_AUDIT_FUNCTION_MINIFIED_CODE).toString(
      'base64url'
    )}`
  })
  expect(sent.toString().length).toBeLessThanOrEqual(SEO_LIMITS.auditCodeInUrl)
})

describe('a site audit continued with `next`', () => {
  it('reads every page of a sitemap once, a batch per call', async () => {
    const urls = paths('p', 12)
    const { fromSitemaps, isDone, calls } = await crawl(
      {
        [`${SITE}/`]: html(),
        ...pagesOf(urls),
        [`${SITE}/sitemap.xml`]: urlset(...urls)
      },
      5
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps).toEqual(urls)
    expect(calls.length).toBeLessThanOrEqual(4)
  })

  it('reads every sitemap of an index', async () => {
    const first = paths('a', 7)
    const second = paths('b', 7)
    const { fromSitemaps, isDone } = await crawl(
      {
        [`${SITE}/`]: html(),
        ...pagesOf([...first, ...second]),
        [`${SITE}/sitemap.xml`]: sitemapIndex(`${SITE}/a.xml`, `${SITE}/b.xml`),
        [`${SITE}/a.xml`]: urlset(...first),
        [`${SITE}/b.xml`]: urlset(...second)
      },
      3
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps.toSorted()).toEqual([...first, ...second].toSorted())
  })

  it('ends when two sitemap indexes list each other', async () => {
    const urls = paths('p', 2)
    const { isDone, fromSitemaps } = await crawl(
      {
        [`${SITE}/`]: html(),
        ...pagesOf(urls),
        [`${SITE}/sitemap.xml`]: sitemapIndex(`${SITE}/other.xml`),
        [`${SITE}/other.xml`]: sitemapIndex(
          `${SITE}/sitemap.xml`,
          `${SITE}/pages.xml`
        ),
        [`${SITE}/pages.xml`]: urlset(...urls)
      },
      5
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps).toEqual(urls)
  })

  it('sends only the sitemaps that fit in the request and keeps the rest for later', async () => {
    const children = Array.from(
      { length: 60 },
      (_, index) => `${SITE}/${'long-name-'.repeat(5)}${index}.xml`
    )
    const { isDone, fromSitemaps, batches } = await crawl(
      {
        [`${SITE}/`]: html(),
        [`${SITE}/page`]: html(),
        [`${SITE}/sitemap.xml`]: sitemapIndex(...children),
        ...Object.fromEntries(
          children.map((url, index) => [
            url,
            index === 59 ? urlset(`${SITE}/page`) : xml('<urlset></urlset>')
          ])
        )
      },
      5
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps).toEqual([`${SITE}/page`])
    expect(batches.flatMap(({ sitemaps }) => sitemaps)).toHaveLength(61)
  })

  it('finishes a half read sitemap and the rest of a long index', async () => {
    const first = paths('a', 12)
    const last = paths('z', 3)
    const children = Array.from(
      { length: 1200 },
      (_, index) => `${SITE}/${index}.xml`
    )
    const { isDone, fromSitemaps } = await crawl(
      {
        [`${SITE}/`]: html(),
        ...pagesOf([...first, ...last]),
        [`${SITE}/sitemap.xml`]: sitemapIndex(...children),
        ...Object.fromEntries(
          children.map(url => [url, xml('<urlset></urlset>')])
        ),
        [children[0]]: urlset(...first),
        [children[1199]]: urlset(...last)
      },
      5
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps.toSorted()).toEqual([...first, ...last].toSorted())
  })

  it('does not read again a sitemap that a later index lists', async () => {
    const urls = paths('p', 14)
    const { isDone, fromSitemaps } = await crawl(
      {
        [`${SITE}/`]: html(),
        ...pagesOf(urls),
        [`${SITE}/robots.txt`]: {
          body: `Sitemap: ${SITE}/a.xml\nSitemap: ${SITE}/index.xml`,
          headers: { 'content-type': 'text/plain' }
        },
        [`${SITE}/a.xml`]: urlset(...urls),
        [`${SITE}/index.xml`]: sitemapIndex(`${SITE}/a.xml`)
      },
      5
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps).toEqual(urls)
  })

  it('names a sitemap whose address is too long and reads the ones after it', async () => {
    const first = paths('a', 7)
    const tooLong = `${SITE}/${'x'.repeat(1400)}.xml`
    const { isDone, fromSitemaps, batches } = await crawl(
      {
        [`${SITE}/`]: html(),
        ...pagesOf([...first, `${SITE}/last`]),
        [`${SITE}/sitemap.xml`]: sitemapIndex(
          `${SITE}/a.xml`,
          tooLong,
          `${SITE}/b.xml`
        ),
        [`${SITE}/a.xml`]: urlset(...first),
        [`${SITE}/b.xml`]: urlset(`${SITE}/last`)
      },
      3
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps).toEqual([...first, `${SITE}/last`])
    expect(
      batches.flatMap(({ skippedSitemaps = [] }) => skippedSitemaps)
    ).toEqual([tooLong.slice(SITE.length)])
  })

  it('follows the links of the start page when there is no sitemap', async () => {
    const urls = paths('p', 4)
    const { isDone, fromSitemaps } = await crawl(
      {
        [`${SITE}/`]: html({
          body: urls.map(url => `<a href="${url}">x</a>`).join('')
        }),
        ...pagesOf(urls)
      },
      3
    )
    expect(isDone).toBe(true)
    expect(fromSitemaps).toEqual(expect.arrayContaining(urls))
  })

  it('ends on a site with no sitemap and no links', async () => {
    const { isDone, calls } = await crawl({ [`${SITE}/`]: html() }, 5)
    expect(isDone).toBe(true)
    expect(calls).toHaveLength(2)
  })

  it('puts `next` first and leaves out the raw link data', async () => {
    const {
      batches: [batch]
    } = await crawl({ [`${SITE}/`]: html() }, 5)
    expect(Object.keys(batch)[0]).toBe('next')
    expect(batch.pages[0]).toMatchObject({
      status: 200,
      title: 'Page title',
      linkCount: 0
    })
    expect(batch.pages[0]).not.toHaveProperty('links')
  })
})
