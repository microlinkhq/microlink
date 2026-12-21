import { describe, expect, it } from 'vitest'

import { SEO_AUDIT_FUNCTION_CODE, SEO_LIMITS } from '../../src/recipes/index.js'
import {
  html,
  redirect,
  runSeoFunction,
  sitemapIndex,
  urlset
} from './test-site.js'

const SITE = 'https://example.com'
const START = `${SITE}/`
const SITEMAP = `${SITE}/sitemap.xml`

const run = async (site, options) =>
  await runSeoFunction(
    SEO_AUDIT_FUNCTION_CODE,
    START,
    { [START]: html(), ...site },
    options
  )
const rowOf = async page => (await run({ [START]: page })).value.pages[0]
const bodyRow = async body => await rowOf(html({ body }))
const numbered = count =>
  Array.from({ length: count }, (_, index) => `${SITE}/${index}`)
const wide = (index, length) =>
  `${SITE}/${String(index).padEnd(length - SITE.length - 1, 'x')}`

describe('the text of a page', () => {
  it.each([
    ['nothing', '<p>one two</p>', 2],
    ['a side note', '<aside>no</aside><p>one</p>', 1],
    ['the footer', '<footer>no</footer><p>one</p>', 1],
    ['the navigation', '<nav>no</nav><p>one</p>', 1],
    ['all of a nested one', '<nav>no<footer>no</footer>no</nav><p>one</p>', 1],
    ['a tag inside the navigation', '<nav><b>no</b>no</nav><p>one</p>', 1],
    ['hidden text', '<p>one</p><noscript>no</noscript>', 1]
  ])('counts its words, leaving out %s', async (_label, body, words) => {
    expect(await bodyRow(body)).toMatchObject({ words })
  })

  it('stops counting words of a long page', async () => {
    const { words } = await bodyRow('<p>one two three</p>'.repeat(5000))
    expect(words).toBeGreaterThanOrEqual(SEO_LIMITS.countedWords)
    expect(words).toBeLessThan(15_000)
  })

  it('has the same hash however the spaces are spread', async () => {
    const long = 'x'.repeat(SEO_LIMITS.textBuffer + 1)
    const spaces = ' '.repeat(SEO_LIMITS.textBuffer + 1)
    const [plain, trailing, spread] = await Promise.all(
      [
        `<p>${long}</p><p>b</p>`,
        `<p>${long} </p><p>b</p>`,
        `<p>${long} </p>${spaces}<p> b</p>`
      ].map(bodyRow)
    )
    expect(trailing.textHash).toBe(plain.textHash)
    expect(spread.textHash).toBe(plain.textHash)
  })

  it.each([
    ['<div id="root"></div>', true],
    ['<div id="app"></div>', true],
    ['<div id="__next"></div>', true],
    ['<div id="__nuxt"></div>', true],
    ['<div id="___gatsby"></div>', true],
    ['<div id="main"></div>', false]
  ])('says whether %s is the root of an app', async (body, hasAppRoot) => {
    expect(await bodyRow(body)).toMatchObject({ hasAppRoot })
  })

  it('has a problem when the title could not be decoded', async () => {
    expect(await rowOf(html({ title: '\uFFFD' }))).toMatchObject({
      problem: 'some text could not be decoded'
    })
  })
})

describe('the links of a page', () => {
  it('counts the pages it links to, once each', async () => {
    const row = await rowOf(
      html({
        head: '<link rel="icon" href="/icon.png">',
        body: '<a name="top"></a><a href="/">self</a><a href="mailto:a@b.c">m</a><a href="/a">a</a><a href="/a#b">a</a><map><area href="/b"></map><a href="https://other.com/">o</a>'
      })
    )
    expect(row).toMatchObject({ linkCount: 3, hasAllLinks: true })
    expect(row.links).toHaveLength(2)
  })

  it('gives a link shared by two pages one id', async () => {
    const shared = `${SITE}/shared`
    const body = '<a href="/first">f</a><a href="/shared">s</a>'
    const { value } = await run({
      [START]: html({ body }),
      [SITEMAP]: urlset(`${SITE}/a`),
      [`${SITE}/a`]: html({ body: '<a href="/shared">s</a>' })
    })
    const [start, page] = value.pages
    expect(page.links.map(id => value.urls[id])).toEqual([shared])
    expect(start.links).toContain(page.links[0])
  })

  it('says when a page has more links than it keeps', async () => {
    const many = numbered(SEO_LIMITS.pageLinks + 1)
    const long = Array.from({ length: 60 }, (_, index) => wide(index, 1000))
    const anchors = hrefs =>
      hrefs.map(href => `<a href="${href}">x</a>`).join('')
    expect(await bodyRow(anchors(many))).toMatchObject({
      linkCount: SEO_LIMITS.pageLinks,
      hasAllLinks: false
    })
    expect(await bodyRow(anchors(long))).toMatchObject({
      linkCount: SEO_LIMITS.pageLinksLength / 1000,
      hasAllLinks: false
    })
    expect(await bodyRow(anchors(Array(60).fill(long[0])))).toMatchObject({
      linkCount: 1,
      hasAllLinks: true
    })
  })
})

it('lists the addresses of a chain of redirects, not of a single one', async () => {
  const site = {
    [`${SITE}/a`]: redirect('/b'),
    [`${SITE}/b`]: redirect('/c'),
    [`${SITE}/c`]: html()
  }
  const chain = await run({ ...site, [SITEMAP]: urlset(`${SITE}/a`) })
  const single = await run({ ...site, [SITEMAP]: urlset(`${SITE}/b`) })
  expect(chain.value.pages[1].hops).toEqual(
    ['a', 'b', 'c'].map(name => `${SITE}/${name}`)
  )
  expect(single.value.pages[1]).not.toHaveProperty('hops')
})

describe('the entries of a sitemap', () => {
  const args = { seoSitemaps: SITEMAP }

  it('requests a repeated address once, without its hash', async () => {
    const { value } = await run(
      {
        [SITEMAP]: urlset(`${SITE}/a#x`, `${SITE}/a`),
        [`${SITE}/a`]: html()
      },
      { args }
    )
    expect(value.pages.map(({ requested }) => requested)).toEqual([`${SITE}/a`])
  })

  it('counts an address that is too long as invalid', async () => {
    const { value } = await run(
      { [SITEMAP]: urlset(wide(0, SEO_LIMITS.urlLength)) },
      { args }
    )
    expect(value.sources).toMatchObject([{ invalid: 1 }])
    expect(value.pages).toEqual([])
  })

  it('reads at most 1,000 pages, whatever the limit', async () => {
    const urls = numbered(SEO_LIMITS.auditPages + 5)
    const { value } = await run(
      { [SITEMAP]: urlset(...urls) },
      { args: { ...args, seoLimit: '2000' } }
    )
    expect(value.pages).toHaveLength(SEO_LIMITS.auditPages)
    expect(value.sources).toMatchObject([{ next: SEO_LIMITS.auditPages }])
  })

  it('stops listing the sitemaps of an index when the result is full', async () => {
    const children = Array.from(
      { length: SEO_LIMITS.auditChildren },
      (_, index) => wide(index, SEO_LIMITS.urlLength - 1)
    )
    const { value } = await run(
      { [SITEMAP]: sitemapIndex(...children) },
      { args }
    )
    expect(value.sources).toHaveLength(1)
    expect(value.sources[0].next).toBeGreaterThan(900)
    expect(value.sources[0].next).toBeLessThan(children.length)
  })
})

describe('when to stop reading sitemaps', () => {
  const [first, second] = ['a', 'b'].map(name => `${SITE}/${name}.xml`)
  const args = { seoSitemaps: `${first} ${second}` }

  it('leaves the next one when time is over', async () => {
    const urls = numbered(30)
    const { value } = await run(
      {
        [first]: urlset(...urls),
        [second]: urlset(),
        ...Object.fromEntries(urls.map(url => [url, { hangs: true }]))
      },
      { args, speed: 100 }
    )
    expect(value.sources.map(({ url }) => url)).toEqual([first])
  })

  it('leaves the next one when the result is full', async () => {
    const urls = numbered(90)
    const links = Array.from(
      { length: 25 },
      (_, index) => `<a href="${wide(index, 1900)}-`
    )
    const { value } = await run(
      {
        [first]: urlset(...urls),
        [second]: urlset(),
        ...Object.fromEntries(
          urls.map((url, page) => [
            url,
            html({ body: links.map(link => `${link}${page}">x</a>`).join('') })
          ])
        )
      },
      { args }
    )
    expect(value.sources.map(({ url }) => url)).toEqual([first])
  })

  it('reads none when the first call asks for no pages', async () => {
    const { value, requests } = await run({}, { args: { seoLimit: '0' } })
    expect(value.sources).toEqual([])
    expect(value.found).toEqual([SITEMAP])
    expect(requests).not.toContain(SITEMAP)
  })
})

describe('the starting page', () => {
  it.each([
    ['HTTP 404', { status: 404 }],
    ['redirects to another site', redirect('https://other.com/')]
  ])('says why its links could not be read: %s', async (problem, page) => {
    const { value } = await run(
      { [START]: page },
      { args: { seoLinks: 'true' } }
    )
    expect(value.sources).toMatchObject([{ problem, entries: 0 }])
  })

  it('names the address the site redirects to', async () => {
    const { value } = await run({
      [START]: redirect('https://www.example.com/'),
      'https://www.example.com/': html()
    })
    expect(value.url).toBe('https://www.example.com/')
  })

  it('stays on the entered site when it redirects to another one', async () => {
    const { value } = await run({ [START]: redirect('https://other.com/') })
    expect(value.url).toBe(START)
  })

  it('reads robots.txt on the entered address when it fails after a redirect', async () => {
    const { requests } = await run({
      [START]: redirect('https://www.example.com/'),
      'https://www.example.com/': redirect('http://')
    })
    expect(requests).toContain(`${SITE}/robots.txt`)
    expect(requests).not.toContain('https://www.example.com/robots.txt')
  })
})
