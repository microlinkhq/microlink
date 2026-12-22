import { describe, expect, it } from 'vitest'
import {
  html,
  redirect,
  runSeoFunction,
  sitemapIndex,
  urlset,
  xml
} from './test-site.js'
import {
  SEO_LIMITS,
  SEO_SITEMAP_FUNCTION_CODE
} from '../../src/recipes/index.js'

const SITE = 'https://example.com'
const START = `${SITE}/`
const ROBOTS = `${SITE}/robots.txt`
const SITEMAP = `${SITE}/sitemap.xml`

async function read (site, options = {}) {
  const run = await runSeoFunction(
    SEO_SITEMAP_FUNCTION_CODE,
    START,
    { [START]: html(), ...site },
    options
  )
  const report = run.value
  return { report, requests: run.requests, clockMs: run.clockMs }
}

const idsOf = report => report.issues.map(({ id }) => id)
const entry = (loc, lastmod = '') =>
  `<url><loc>${loc}</loc>${
    lastmod === '' ? '' : `<lastmod>${lastmod}</lastmod>`
  }</url>`

describe('sitemap tree', () => {
  it('lists page URLs with their date and sitemap, and the parent of each sitemap', async () => {
    const [one, two] = [`${SITE}/one.xml`, `${SITE}/two`]
    const { report } = await read({
      [ROBOTS]: `Sitemap: ${SITE}/index.xml`,
      [`${SITE}/index.xml`]: sitemapIndex(one, two),
      [one]: xml(`<urlset>${entry(`${SITE}/a`, '2026-01-02')}</urlset>`),
      [two]: { type: 'text/plain', body: `${SITE}/b\n` }
    })
    expect(report.issues).toEqual([])
    expect(report.coverage).toEqual({
      found: 3,
      foundIsMinimum: false,
      checked: 3,
      unchecked: 0,
      notTried: 0,
      otherSite: 0
    })
    expect(report.data).toMatchObject({
      pageCount: 2,
      pages: [
        [`${SITE}/a`, '2026-01-02', one],
        [`${SITE}/b`, '', two]
      ],
      sitemaps: [
        {
          url: `${SITE}/index.xml`,
          parent: 'robots.txt',
          format: 'sitemapindex',
          entries: 2,
          problem: ''
        },
        {
          url: one,
          parent: `${SITE}/index.xml`,
          format: 'urlset',
          entries: 1,
          problem: ''
        },
        {
          url: two,
          parent: `${SITE}/index.xml`,
          format: 'text',
          entries: 1,
          problem: ''
        }
      ]
    })
  })

  it('reads sitemaps that link to each other once each', async () => {
    const other = `${SITE}/other.xml`
    const { requests, report } = await read({
      [SITEMAP]: sitemapIndex(other, SITEMAP),
      [other]: sitemapIndex(SITEMAP, other)
    })
    expect(requests.filter(url => url.endsWith('.xml'))).toEqual([
      SITEMAP,
      other
    ])
    expect(report.coverage).toMatchObject({ found: 2, checked: 2 })
  })

  it('counts a sitemap on another site but never requests it, and tries /sitemap.xml too', async () => {
    const away = 'https://cdn.other.example/s.xml'
    const { report, requests } = await read({
      [ROBOTS]: `Sitemap: ${away}`,
      [SITEMAP]: urlset(START)
    })
    expect(requests).not.toContain(away)
    expect(report.coverage).toMatchObject({
      found: 2,
      checked: 1,
      otherSite: 1,
      foundIsMinimum: true
    })
    expect(report.data.sitemaps).toMatchObject([
      { url: away, problem: 'on another site' },
      { url: SITEMAP, parent: 'usual address' }
    ])
  })
})

describe('the site it reads', () => {
  it('follows a same-site redirect of the starting page and reads robots.txt there', async () => {
    const WWW = 'https://www.example.com/'
    const { report, requests } = await read({
      [START]: redirect(WWW),
      [WWW]: html()
    })
    expect(report.url).toBe(WWW)
    expect(requests).toContain(`${WWW}robots.txt`)
  })

  it('keeps the address entered when the starting page redirects to another site', async () => {
    const { report, requests } = await read({
      [START]: redirect('https://other.example/')
    })
    expect(report.url).toBe(START)
    expect(requests).toContain(ROBOTS)
  })
})

describe('sitemap problems', () => {
  it.each([404, 410])(
    'does not call a guessed sitemap HTTP %i a problem when robots.txt lists none',
    async status => {
      const { report } = await read(
        status === 404 ? {} : { [SITEMAP]: { status } }
      )
      expect(report.issues).toEqual([])
      expect(report.coverage).toEqual({
        found: 0,
        foundIsMinimum: true,
        checked: 0,
        unchecked: 0,
        notTried: 0,
        otherSite: 0
      })
      expect(report.data).toMatchObject({ pageCount: 0, sitemaps: [] })
    }
  )

  it.each([
    ['a listed sitemap that is missing', { status: 404 }, 'HTTP 404'],
    ['a listed sitemap that is gone', { status: 410 }, 'HTTP 410'],
    ['a web page', html(), 'not a sitemap: its first tag is html'],
    [
      'a cut-off file',
      xml(`<urlset>${entry(`${SITE}/a`)}`),
      'cut off before its end'
    ]
  ])('reports %s', async (_label, page, evidence) => {
    const { report } = await read({
      [ROBOTS]: `Sitemap: ${SITE}/s.xml`,
      [`${SITE}/s.xml`]: page
    })
    expect(report.issues).toEqual([
      {
        id: 'sitemap-not-read',
        count: 1,
        items: [{ url: `${SITE}/s.xml`, evidence }]
      }
    ])
    expect(report.coverage).toMatchObject({
      checked: 0,
      unchecked: 1,
      foundIsMinimum: true
    })
  })

  // sitemaps.org: loc needs a protocol and fewer than 2,048 characters, and lastmod uses W3C Datetime.
  it('reports invalid addresses and dates, and accepts every documented date format', async () => {
    const dates = [
      '2026',
      '2026-01',
      '2026-01-31',
      '2026-01-31T10:20+01:00',
      '2026-01-31T10:20:30.45Z'
    ]
    const { report } = await read({
      [SITEMAP]: xml(
        '<urlset>' +
          dates.map((date, index) => entry(`${SITE}/${index}`, date)).join('') +
          entry('/relative') +
          entry(`${SITE}/${'x'.repeat(2100)}`) +
          entry('ftp://example.com/') +
          entry(`${SITE}/bad-date`, 'yesterday') +
          entry(`${SITE}/bad-month`, '2026-13-01') +
          '</urlset>'
      )
    })
    expect(report.issues).toMatchObject([{ id: 'sitemap-invalid', count: 5 }])
    expect(report.issues[0].items.map(({ evidence }) => evidence)).toEqual([
      'not a full web address',
      'address too long',
      'not a full web address',
      'invalid lastmod: yesterday',
      'invalid lastmod: 2026-13-01'
    ])
  })

  it('reports more than 50,000 entries, and pages on another site, with correct totals', async () => {
    const many = Array.from(
      { length: SEO_LIMITS.sitemapEntries + 1 },
      (_, index) => `${SITE}/${index}`
    )
    const { report } = await read({
      [SITEMAP]: urlset(...many, 'https://other.example/')
    })
    expect(report.issues).toMatchObject([
      {
        id: 'sitemap-invalid',
        items: [
          { url: SITEMAP, evidence: '50002 entries, and the limit is 50,000' }
        ]
      }
    ])
    expect(report.data).toMatchObject({ pageCount: 50_001, otherSitePages: 1 })
    expect(report.data.pages).toHaveLength(SEO_LIMITS.listedItems)
    expect(JSON.stringify(report).length).toBeLessThan(200_000)
  })

  it.each([
    [
      'robots.txt fails',
      { [ROBOTS]: { status: 500 }, [SITEMAP]: urlset(START) },
      'robots-unclear'
    ],
    [
      'the starting page fails',
      { [START]: { status: 500 }, [SITEMAP]: urlset(START) },
      'server-error'
    ]
  ])('says so when %s', async (_label, site, id) => {
    const { report } = await read(site)
    expect(idsOf(report)).toEqual([id])
  })

  it('never gives an exact count when robots.txt fails', async () => {
    expect(
      (await read({ [ROBOTS]: { status: 429 }, [SITEMAP]: urlset(START) }))
        .report.coverage.foundIsMinimum
    ).toBe(true)
  })
})

describe('sitemap limits', () => {
  it('stops at its file limit, and counts the rest as not tried', async () => {
    const names = Array.from(
      { length: SEO_LIMITS.sitemapFiles + 5 },
      (_, index) => `${SITE}/${index}.xml`
    )
    const { report, requests } = await read({
      [SITEMAP]: sitemapIndex(...names),
      ...Object.fromEntries(names.map(name => [name, urlset(START)]))
    })
    expect(requests.filter(url => url.endsWith('.xml'))).toHaveLength(
      SEO_LIMITS.sitemapFiles
    )
    expect(report.coverage).toMatchObject({
      checked: SEO_LIMITS.sitemapFiles,
      notTried: 6,
      foundIsMinimum: true
    })
  })

  it('returns before it is stopped when sitemaps hang, and calls none of them broken', async () => {
    const names = Array.from(
      { length: 8 },
      (_, index) => `${SITE}/${index}.xml`
    )
    const { report, clockMs } = await read(
      {
        [ROBOTS]: names.map(name => `Sitemap: ${name}`).join('\n'),
        ...Object.fromEntries(names.map(name => [name, { hangs: true }]))
      },
      { speed: 100 }
    )
    expect(clockMs).toBeLessThan(35_000)
    expect(idsOf(report)).toEqual(['sitemap-not-read'])
    expect(report.coverage.notTried).toBeGreaterThan(0)
  })
})
