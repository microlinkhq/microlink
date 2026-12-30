import { describe, expect, it } from 'vitest'

import {
  SEO_CRAWLERS_FUNCTION_CODE,
  SEO_LIMITS,
  SEO_LINKS_FUNCTION_CODE,
  SEO_PAGE_FUNCTION_CODE
} from '../../src/recipes/index.js'
import { chunks, html, runSeoFunction } from './test-site.js'

const SITE = 'https://example.com'
const START = `${SITE}/`
const ROBOTS = `${SITE}/robots.txt`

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

  it('counts every issue and lists the first ones', async () => {
    const count = SEO_LIMITS.issueItems + 5
    const { issues } = await page({
      body: '<h1>x</h1>' + '<img src="/a.png">'.repeat(count)
    })
    expect(issues).toMatchObject([{ id: 'image-alt-missing', count }])
    expect(issues[0].items).toHaveLength(SEO_LIMITS.issueItems)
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
