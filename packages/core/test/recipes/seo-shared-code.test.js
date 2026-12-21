import { describe, expect, it } from 'vitest'

import {
  SEO_AUDIT_FUNCTION_CODE,
  SEO_CRAWLERS_FUNCTION_CODE,
  SEO_LIMITS,
  SEO_LINKS_FUNCTION_CODE,
  SEO_PAGE_FUNCTION_CODE,
  SEO_SITEMAP_FUNCTION_CODE
} from '../../src/recipes/index.js'
import { html, redirect, runSeoFunction, urlset, xml } from './test-site.js'

const SITE = 'https://example.com'
const START = `${SITE}/`
const SITEMAP = `${SITE}/sitemap.xml`

const run = async (code, site) =>
  await runSeoFunction(code, START, { [START]: html(), ...site })
const audit = async site => (await run(SEO_AUDIT_FUNCTION_CODE, site)).value
const page = async start =>
  (await run(SEO_PAGE_FUNCTION_CODE, { [START]: start })).value
const idsOf = ({ issues }) => issues.map(({ id }) => id)
const evidenceOf = ({ issues }) =>
  issues.flatMap(({ items }) => items.map(({ evidence }) => evidence))

describe('requests', () => {
  it('never requests an address with only a password', async () => {
    const { value, requests } = await run(SEO_AUDIT_FUNCTION_CODE, {
      [SITEMAP]: urlset('https://:secret@example.com/x')
    })
    expect(requests).not.toContain('https://:secret@example.com/x')
    expect(value.sources).toMatchObject([{ otherSite: 1 }])
  })

  it('follows a location only on a redirect', async () => {
    const report = await page({
      headers: { location: '/elsewhere' },
      body: html({ title: 'Here' })
    })
    expect(report.data).toMatchObject({ title: 'Here', redirects: 0 })
  })

  it('says when a redirect address is not valid', async () => {
    expect(evidenceOf(await page(redirect('http://')))).toEqual([
      'redirect address is not valid'
    ])
  })

  it('stops after 10 redirects', async () => {
    const hops = Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [
        `${SITE}/${index}`,
        redirect(`/${index + 1}`)
      ])
    )
    const { value } = await run(SEO_PAGE_FUNCTION_CODE, {
      ...hops,
      [START]: redirect('/0')
    })
    expect(evidenceOf(value)).toEqual(['too many redirects'])
  })

  it('gives the status of an error, whatever its content', async () => {
    const report = await page({ status: 403, type: 'application/json' })
    expect(evidenceOf(report)).toEqual(['HTTP 403'])
  })

  it('cuts a long content type', async () => {
    const { value } = await run(SEO_CRAWLERS_FUNCTION_CODE, {
      [`${SITE}/llms.txt`]: { type: `text/${'x'.repeat(5000)}`, body: '' }
    })
    expect(value.data.llms.type).toHaveLength(SEO_LIMITS.textLength)
  })

  it('stops before the result is too large, and goes on from there', async () => {
    const urls = Array.from({ length: 90 }, (_, index) => `${SITE}/${index}`)
    const links = index =>
      Array.from(
        { length: 25 },
        (_, link) => `<a href="/${index}-${link}-${'x'.repeat(1900)}">x</a>`
      ).join('')
    const { sources } = await audit({
      [SITEMAP]: urlset(...urls),
      ...Object.fromEntries(
        urls.map((url, index) => [url, html({ body: links(index) })])
      )
    })
    expect(sources[0].next).toBeGreaterThan(0)
    expect(sources[0].next).toBeLessThan(urls.length)
  })
})

describe('text', () => {
  it('ignores a charset inside a comment', async () => {
    const report = await page({
      type: 'text/html',
      body: '<!-- <meta charset="latin1"> -->' + html({ title: 'Café' })
    })
    expect(report.data.title).toBe('Café')
  })

  it('reads a page with no body or no content type', async () => {
    expect(idsOf(await page({ status: 204 }))).toEqual([
      'title-missing',
      'description-missing',
      'h1-missing'
    ])
    expect(idsOf(await page({ type: null, body: html() }))).toEqual([])
  })

  it('takes a file for gzip only when both of its first bytes say so', async () => {
    const report = await page({ body: '\x1f' + html({ title: 'Plain' }) })
    expect(report.data.title).toBe('Plain')
  })

  it.each([
    ['title', html({ title: '&amp;'.repeat(900_000) })],
    ['sitemap address', xml(`<urlset><url><loc>${'&amp;'.repeat(300_000)}`)]
  ])('reads a %s made of many pieces in linear time', async (_label, body) => {
    const site =
      typeof body === 'string' ? { [START]: body } : { [SITEMAP]: body }
    expect((await audit(site)).pages).toHaveLength(1)
  })
})

describe('page tags', () => {
  it.each([
    ['an h1 around an empty one', '<h1>One<h1></h1></h1>'],
    ['an h1 around a title', '<h1>One<title></title></h1>'],
    ['an h1 that starts with an empty tag', '<h1><b></b>One</h1>']
  ])('finds the text of %s', async (_label, body) => {
    expect(idsOf(await page(html({ body })))).toEqual([])
  })

  it.each([
    '<svg><text>Icon</text></svg>',
    '<math><mi>x</mi></math>',
    '<script>x</script>',
    '<style>x</style>',
    '<iframe>x</iframe>'
  ])('does not count hidden text as the text of an h1: %s', async hidden => {
    const body = `<h1>${hidden}</h1>`
    expect(idsOf(await page(html({ body })))).toEqual(['h1-missing'])
  })

  it('counts a blank alt as empty, and keeps a caption around hidden figures', async () => {
    const body =
      '<h1>x</h1><img alt=" "><figure><svg><figure></figure></svg><img src="a"></figure>'
    const report = await page(html({ body }))
    expect(idsOf(report)).toEqual([])
    expect(report.data.images).toMatchObject({ total: 2, emptyAlt: 1 })
  })

  it.each([
    ['another tag', '<meta rel="canonical" href="/other">'],
    [
      'an address too long',
      `<link rel="canonical" href="/${'x'.repeat(2048)}">`
    ],
    ['an address that is not valid', '<link rel="canonical" href="http://">']
  ])('ignores a canonical in %s', async (_label, head) => {
    const report = await page(html({ head }))
    expect(report.issues).toEqual([])
    expect(report.data.canonicals).toEqual([])
  })

  it.each(['base', 'style', 'script', 'noscript', 'template'])(
    'reads a canonical after a %s tag in the head',
    async name => {
      const tag = name === 'base' ? '<base href="/">' : `<${name}></${name}>`
      const { data } = await page(
        html({ head: `${tag}<link rel="canonical" href="/">` })
      )
      expect(data.canonicals).toEqual([START])
    }
  )

  it.each(['noscript', 'template'])(
    'stays in the head after an image inside a %s tag',
    async name => {
      const head = `<${name}><img src="/pixel"></${name}><link rel="canonical" href="/">`
      expect((await page(html({ head }))).data.canonicals).toEqual([START])
    }
  )

  it('keeps a bounded list of robots tags and headings', async () => {
    const head = '<meta name="robots" content="index">'.repeat(60)
    const body = '<h1>x</h1>' + '<h2>x</h2>'.repeat(600)
    const { data } = await page(html({ head }))
    expect(data.robots).toHaveLength(SEO_LIMITS.robotsTags)
    const { pages } = await audit({ [START]: html({ body }) })
    expect(pages[0].headings).toHaveLength(SEO_LIMITS.headings)
  })

  it('takes the date of a robots header as a rule, not as a crawler', async () => {
    const { data } = await page({
      headers: { 'x-robots-tag': 'unavailable_after: 25 Jun 2030' },
      body: html()
    })
    expect(data.robots).toEqual([
      'header (all crawlers): unavailable_after: 25 Jun 2030'
    ])
  })

  it('skips the empty rules of a robots header', async () => {
    const { data } = await page({
      headers: { 'x-robots-tag': 'nofollow, ,' },
      body: html()
    })
    expect(data.robots).toEqual(['header (all crawlers): nofollow'])
  })

  it('skips anchors with no address', async () => {
    const { value } = await run(SEO_LINKS_FUNCTION_CODE, {
      [START]: html({ body: '<a name="top">x</a><a href="/a">a</a>' }),
      [`${SITE}/a`]: html()
    })
    expect(value.issues).toEqual([])
    expect(value.coverage).toMatchObject({ found: 1, checked: 1 })
  })
})

describe('sitemap entries', () => {
  const read = async sitemap =>
    (await run(SEO_SITEMAP_FUNCTION_CODE, { [SITEMAP]: sitemap })).value
  const locations = ({ data }) => data.pages.map(([url]) => url)

  it.each([
    [
      'the namespace of the sitemap',
      `<sm:urlset><sm:url><im:loc>${SITE}/no</im:loc><sm:loc>${SITE}/a</sm:loc></sm:url></sm:urlset>`
    ],
    [
      'the entry itself, not a tag inside it',
      `<urlset><url><x><loc>${SITE}/no</loc></x><loc>${SITE}/a</loc></url></urlset>`
    ],
    [
      'url entries only',
      `<urlset><other><loc>${SITE}/no</loc></other><url><loc>${SITE}/a</loc></url></urlset>`
    ]
  ])('takes the address from %s', async (_label, body) => {
    expect(locations(await read(xml(body)))).toEqual([`${SITE}/a`])
  })

  it('does not count the blank lines of a text sitemap', async () => {
    const report = await read({
      type: 'text/plain',
      body: `${SITE}/a\n\n \n${SITE}/b\n`
    })
    expect(report.data.sitemaps).toMatchObject([{ entries: 2 }])
    expect(report.issues).toEqual([])
  })

  it('leaves out the last line of a text sitemap that broke off', async () => {
    let pulls = 0
    const body = new ReadableStream({
      async pull (controller) {
        if (pulls++) {
          await new Promise(resolve => setTimeout(resolve, 20))
          return controller.error(new Error('connection lost'))
        }
        controller.enqueue(
          new TextEncoder().encode(`${SITE}/a\n${SITE}/b${' '.repeat(2000)}`)
        )
      }
    })
    const report = await read({ type: 'text/plain', body })
    expect(locations(report)).toEqual([`${SITE}/a`])
    expect(evidenceOf(report)).toEqual(['connection lost'])
  })

  it('counts every invalid entry and lists the first ones', async () => {
    const count = SEO_LIMITS.issueItems + 5
    const report = await read(urlset(...Array(count).fill('/relative')))
    expect(report.issues).toMatchObject([{ id: 'sitemap-invalid', count }])
    expect(report.issues[0].items).toHaveLength(SEO_LIMITS.issueItems)
  })
})
