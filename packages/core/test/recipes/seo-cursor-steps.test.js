import { describe, expect, it } from 'vitest'

import { auditBatch, auditCall } from '../../src/recipes/seo/audit-cursor.js'
import { SEO_LIMITS } from '../../src/recipes/seo/limits.js'

const URL_ENTERED = 'https://example.com/'
const sitemap = name => `https://example.com/${name}.xml`
const source = (name, entries, next) => ({
  url: sitemap(name),
  format: 'urlset',
  entries,
  next
})

const call = cursor => auditCall(URL_ENTERED, { cursor, limit: 50 })

const batch = (result, { cursor, waiting = [] } = {}) =>
  auditBatch(
    { url: URL_ENTERED, pages: [], sources: [], found: [], ...result },
    { url: URL_ENTERED, cursor, waiting }
  )

describe('the arguments of a call', () => {
  it('sends no sitemaps on the first call', () => {
    expect(call(undefined)).toEqual({ args: { seoLimit: '50' }, waiting: [] })
  })

  it('shortens a sitemap address only when the function can resolve it back', () => {
    const { args } = call({
      sitemaps: [
        sitemap('a'),
        'https://www.example.com/b.xml',
        'https://example.com//c.xml',
        'not-a-url'
      ]
    })
    expect(args.seoSitemaps).toBe(
      '/a.xml https://www.example.com/b.xml https://example.com//c.xml not-a-url'
    )
  })

  it.each([
    [123_456_789, SEO_LIMITS.auditPages, SEO_LIMITS.auditPages],
    [Infinity, SEO_LIMITS.auditPages, SEO_LIMITS.auditPages],
    [7, 7, 7],
    [1.23456789, 2, 2],
    [0.5, 1, 1],
    [-0.5, 0, 1],
    [0, 0, 1],
    [-5, 0, 1]
  ])(
    'turns the limit %s into %s pages on the first call, and %s on the next',
    (limit, first, next) => {
      const pagesOf = cursor =>
        auditCall(URL_ENTERED, { cursor, limit }).args.seoLimit
      expect(pagesOf(undefined)).toBe(String(first))
      expect(pagesOf({ sitemaps: ['/a.xml'] })).toBe(String(next))
      expect(pagesOf({ links: true, skip: 3 })).toBe(String(next))
    }
  )

  it.each([123_456_789, 1.23456789])(
    'can request every sitemap it hands over, half read and with the limit %s',
    limit => {
      const lengths = Array.from({ length: 1500 }, (_, index) => index + 1)
      const accepted = lengths.filter(length => {
        const href = `/${'x'.repeat(length)}`
        const { next } = batch({ found: [URL_ENTERED + href.slice(1)] })
        if (!next?.sitemaps) return false
        const cursor = { ...next, skips: { [href]: SEO_LIMITS.sitemapEntries } }
        auditCall(URL_ENTERED, { cursor, limit })
        return true
      })
      expect(accepted.length).toBeGreaterThan(100)
      expect(accepted.length).toBeLessThan(lengths.length)
    }
  )

  it('sends up to 50 sitemaps', () => {
    const sitemaps = Array.from({ length: 60 }, (_, index) => `/${index}`)
    const { args, waiting } = call({ sitemaps })
    expect(args.seoSitemaps.split(' ')).toHaveLength(50)
    expect(waiting).toEqual(sitemaps.slice(50))
  })

  it('keeps a half read sitemap for the call where it goes first', () => {
    const cursor = { sitemaps: ['/a.xml', '/b.xml'], skips: { '/b.xml': 3 } }
    expect(call(cursor)).toEqual({
      args: { seoLimit: '50', seoSitemaps: '/a.xml' },
      waiting: ['/b.xml']
    })
    expect(call({ ...cursor, sitemaps: ['/b.xml', '/a.xml'] }).args).toEqual({
      seoLimit: '50',
      seoSitemaps: '/b.xml /a.xml',
      seoSkip: '3'
    })
  })

  it('refuses a sitemap that does not fit in a request', () => {
    expect(() => call({ sitemaps: [`/${'x'.repeat(1400)}`] })).toThrow(
      RangeError
    )
  })
})

describe('the cursor of the next call', () => {
  it('goes on with the sitemap in progress, then the new ones, then the unfinished index', () => {
    const { next } = batch({
      sources: [source('index', 1200, 1000), source('a', 9, 3)],
      found: ['index', 'a', 'b', 'c'].map(sitemap)
    })
    expect(next).toEqual({
      sitemaps: ['/a.xml', '/b.xml', '/c.xml', '/index.xml'],
      skips: { '/index.xml': 1000, '/a.xml': 3 },
      done: [],
      foundPages: false
    })
  })

  it('remembers where a waiting sitemap stopped, and forgets a finished one', () => {
    const { next } = batch(
      { sources: [source('a', 9, 9)], found: [sitemap('a')] },
      {
        cursor: { skips: { '/a.xml': 3, '/b.xml': 5 }, done: ['/z.xml'] },
        waiting: ['/b.xml']
      }
    )
    expect(next).toEqual({
      sitemaps: ['/b.xml'],
      skips: { '/b.xml': 5 },
      done: ['/z.xml', '/a.xml'],
      foundPages: false
    })
  })

  it('skips nothing of a sitemap it did not start', () => {
    const { next } = batch({
      sources: [source('a', 9, 0)],
      found: [sitemap('a')]
    })
    expect(next).toEqual({
      sitemaps: ['/a.xml'],
      skips: {},
      done: [],
      foundPages: false
    })
  })

  it('follows links only when no call found a page', () => {
    const finished = { sources: [source('a', 0, 0)], found: [sitemap('a')] }
    expect(batch(finished).next).toMatchObject({ links: true, skip: 0 })
    expect(batch(finished, { cursor: { foundPages: true } }).next).toBeNull()
  })
})

it('tells the site and its robots.txt on the first call only', () => {
  const site = { robots: { status: 200 }, guessedSitemap: sitemap('sitemap') }
  expect(batch(site)).toMatchObject({ ...site, url: URL_ENTERED })
  const later = batch(site, { cursor: { links: true } })
  for (const field of ['url', 'robots', 'guessedSitemap']) {
    expect(later).not.toHaveProperty(field)
  }
})

it('names a half read sitemap whose address is too long to go on', () => {
  const long = 'x'.repeat(1400)
  const answer = batch({
    pages: [{ requested: 'a', source: sitemap(long) }],
    sources: [source(long, 9, 3), source('done', 1, 1)]
  })
  expect(answer.next).toBeNull()
  expect(answer.skippedSitemaps).toEqual([`/${long}.xml`])
})

it('leaves out what a page or a batch does not have', () => {
  const answer = batch({
    pages: [
      { requested: 'a', problem: 'timed out' },
      { requested: 'b', links: [1], textHash: '0123456789abcdef' }
    ]
  })
  expect(answer.pages).toEqual([
    { requested: 'a', problem: 'timed out' },
    { requested: 'b', textHash: '0123456789ab' }
  ])
  expect(answer).not.toHaveProperty('skippedSitemaps')
})
