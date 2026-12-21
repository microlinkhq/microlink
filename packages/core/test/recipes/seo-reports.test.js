import { describe, expect, it } from 'vitest'

import {
  SEO_CRAWLERS_FUNCTION_CODE,
  SEO_LIMITS,
  SEO_LINKS_FUNCTION_CODE,
  SEO_PAGE_FUNCTION_CODE,
  SEO_SITEMAP_FUNCTION_CODE
} from '../../src/recipes/index.js'
import {
  chunks,
  html,
  runSeoFunction,
  sitemapIndex,
  urlset,
  xml
} from './test-site.js'

const SITE = 'https://example.com'
const START = `${SITE}/`
const ROBOTS = `${SITE}/robots.txt`
const SITEMAP = `${SITE}/sitemap.xml`

const run = async (code, site) =>
  await runSeoFunction(code, START, { [START]: html(), ...site })
const issuesOf = ({ issues }) =>
  issues.flatMap(({ id, items }) =>
    items.map(({ url, evidence }) => [id, url, evidence])
  )

describe('page report', () => {
  const page = async options =>
    (await run(SEO_PAGE_FUNCTION_CODE, { [START]: html(options) })).value

  it('reads the whole text of a heading, and the alt of its images', async () => {
    const { data } = await page({
      body: '<h1>One <b>two</b> three<img src="a" alt=" four"><img src="b" title="x"></h1>'
    })
    expect(data.headings).toEqual([['h1', 'One two three four']])
  })

  it('lists a bounded number of headings', async () => {
    const { data } = await page({ body: '<h1>x</h1>'.repeat(600) })
    expect(data.headings).toHaveLength(SEO_LIMITS.listedItems)
  })

  it('lists languages only from links with an address', async () => {
    const { data } = await page({
      head: '<link hreflang="de"><link hreflang="es" href="/es">',
      body: '<h1>x</h1><a hreflang="fr" href="/fr">fr</a>'
    })
    expect(data.hreflang).toEqual([['es', `${SITE}/es`]])
  })

  it('leaves hidden text out of a heading', async () => {
    const { data } = await page({ body: '<h1>One<script>two</script></h1>' })
    expect(data.headings).toEqual([['h1', 'One']])
  })

  it('ignores JSON-LD in hidden markup', async () => {
    const { data } = await page({
      head: '<template><script type="application/ld+json">{</script></template>'
    })
    expect(data.jsonLd).toEqual([])
  })

  it('reads JSON-LD with a very long list', async () => {
    const list = `[{"@type":"Thing"},${'0,'.repeat(200_000)}0]`
    const report = await page({
      head: `<script type="application/ld+json">${list}</script>`
    })
    expect(report.issues).toEqual([])
    expect(report.data.jsonLd).toEqual([['Thing', '']])
  })

  it.each([
    [
      'noindex-unclear',
      { head: '<meta name="robots" content="noindex nofollow">' },
      'meta (robots): noindex nofollow'
    ],
    [
      'canonical-elsewhere',
      { head: '<link rel="canonical" href="https://other.com/">' },
      'another site: https://other.com/'
    ],
    ['title-missing', { title: '' }, 'The title is empty'],
    ['title-missing', { title: null }, 'There is no title'],
    ['description-missing', { description: '' }, 'The description is empty'],
    ['description-missing', { description: null }, 'There is no description']
  ])('explains %s of %j', async (id, options, evidence) => {
    expect(issuesOf(await page(options))).toEqual([[id, START, evidence]])
  })

  it('names an image by its address, valid or not', async () => {
    const report = await page({
      body: '<h1>x</h1><img src="/a.png"><img src="http://"><img>'
    })
    expect(issuesOf(report)).toEqual([
      ['image-alt-missing', `${SITE}/a.png`, 'No alt attribute'],
      ['image-alt-missing', 'http://', 'No alt attribute'],
      ['image-alt-missing', START, 'An image with no address']
    ])
  })
})

describe('sitemap report', () => {
  const report = async site =>
    (await run(SEO_SITEMAP_FUNCTION_CODE, site)).value

  it('names the sitemap of an entry with no address', async () => {
    expect(issuesOf(await report({ [SITEMAP]: urlset('') }))).toEqual([
      ['sitemap-invalid', SITEMAP, 'not a full web address']
    ])
  })

  it('refuses a date that only JavaScript can read, and drops the hash of a page', async () => {
    const { issues, data } = await report({
      [SITEMAP]: xml(
        `<urlset><url><loc>${SITE}/a#b</loc><lastmod>12/22/2026</lastmod></url></urlset>`
      )
    })
    expect(issues).toMatchObject([
      { items: [{ evidence: 'invalid lastmod: 12/22/2026' }] }
    ])
    expect(data.pages).toEqual([[`${SITE}/a`, '12/22/2026', SITEMAP]])
  })

  it.each(['2026-02-30', '2026-02-30T10:00:00+02:00', '2026-13-01'])(
    'refuses the date %s, which is not in the calendar',
    async date => {
      const { issues } = await report({
        [SITEMAP]: xml(
          `<urlset><url><loc>${SITE}/a</loc><lastmod>${date}</lastmod></url></urlset>`
        )
      })
      expect(issues).toMatchObject([
        { items: [{ evidence: `invalid lastmod: ${date}` }] }
      ])
    }
  )

  it('refuses a date with a space before its time', async () => {
    const { issues } = await report({
      [SITEMAP]: xml(
        `<urlset><url><loc>${SITE}/a</loc><lastmod>2026-01-01 10:00</lastmod></url></urlset>`
      )
    })
    expect(issues).toMatchObject([{ id: 'sitemap-invalid', count: 1 }])
  })

  it('reads a text sitemap whose first bytes come apart', async () => {
    const { data } = await report({
      [SITEMAP]: {
        type: 'text/plain',
        body: chunks(' ', '\n h', 'TTP', 's', `://example.com/a\n${SITE}/b`)
      }
    })
    expect(data.pages.map(([url]) => url)).toEqual([`${SITE}/a`, `${SITE}/b`])
  })

  it.each([
    ['htt', 'not a sitemap'],
    ['hello', 'not a sitemap'],
    [' ', 'empty']
  ])('says why it cannot read %j', async (body, evidence) => {
    const result = await report({ [SITEMAP]: { type: 'text/plain', body } })
    expect(issuesOf(result)).toEqual([['sitemap-not-read', SITEMAP, evidence]])
  })

  it('keeps the first parent of a sitemap that two indexes list', async () => {
    const [first, second, child] = ['a', 'b', 'c'].map(
      name => `${SITE}/${name}.xml`
    )
    const { data } = await report({
      [ROBOTS]: `Sitemap: ${first}\nSitemap: ${second}`,
      [first]: sitemapIndex(child),
      [second]: sitemapIndex(child),
      [child]: urlset(START)
    })
    expect(data.sitemaps).toMatchObject([
      { url: first },
      { url: second },
      { url: child, parent: first }
    ])
  })

  it('gives a minimum when one of the sitemaps could not be read', async () => {
    const { coverage } = await report({
      [ROBOTS]: `Sitemap: ${SITE}/a.xml\nSitemap: ${SITE}/b.xml`,
      [`${SITE}/a.xml`]: urlset(START),
      [`${SITE}/b.xml`]: { status: 500 }
    })
    expect(coverage).toMatchObject({
      checked: 1,
      unchecked: 1,
      foundIsMinimum: true
    })
  })

  it('follows a bounded number of sitemaps, and gives a minimum', async () => {
    const children = Array.from(
      { length: SEO_LIMITS.sitemapEntries },
      (_, index) => `${SITE}/${index}.xml`
    )
    const { coverage } = await report({ [SITEMAP]: sitemapIndex(...children) })
    expect(coverage).toMatchObject({
      found: SEO_LIMITS.sitemapEntries,
      foundIsMinimum: true
    })
  })
})

it('checks no link of a page it could not finish reading', async () => {
  const attributes = Array.from({ length: 600 }, (_, index) => `a${index}`)
  const { value, requests } = await run(SEO_LINKS_FUNCTION_CODE, {
    [START]: `<a href="/a">a</a><p ${attributes.join(' ')}>`
  })
  expect(requests).toEqual([START])
  expect(value.coverage).toMatchObject({ found: 0, foundIsMinimum: true })
})

describe('crawlers report', () => {
  const report = async robots =>
    (
      await run(SEO_CRAWLERS_FUNCTION_CODE, {
        [ROBOTS]: { type: 'text/plain', body: robots }
      })
    ).value

  it('reports a blocked crawler once when the page is the home page', async () => {
    const { issues } = await report('User-agent: GPTBot\nDisallow: /')
    expect(issues).toMatchObject([{ id: 'crawler-blocked', count: 1 }])
  })

  it('stays on the site when the path starts with two slashes', async () => {
    const { value } = await runSeoFunction(
      SEO_CRAWLERS_FUNCTION_CODE,
      'https://www.example.com//other.example/private?a=1',
      {}
    )
    expect(value.data.entered).toBe(
      'https://www.example.com//other.example/private?a=1'
    )
  })

  it('says robots.txt is too large before it counts its wildcards', async () => {
    const half = '*'.repeat(300_000)
    const { issues } = await report(chunks(half, half))
    expect(issues).toMatchObject([
      { id: 'robots-unclear', items: [{ evidence: 'too large' }] }
    ])
  })
})
