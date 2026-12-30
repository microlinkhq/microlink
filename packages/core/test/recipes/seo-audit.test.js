import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  AUDIT_CODE,
  chunks,
  html,
  redirect,
  runSeoFunction,
  sitemapIndex,
  urlset,
  xml
} from './test-site.js'
import { NOINDEX_CASES } from './fixtures/robots-rules.js'

const SITE = 'https://example.com'
const START = `${SITE}/`
const ROBOTS = `${SITE}/robots.txt`
const SITEMAP = `${SITE}/sitemap.xml`

const call = async (site, options = {}) =>
  await runSeoFunction(AUDIT_CODE, START, { [START]: html(), ...site }, options)

const path = (count, prefix = 'p') =>
  Array.from({ length: count }, (_, index) => `${SITE}/${prefix}${index}`)
const sitePages = urls =>
  Object.fromEntries(urls.map(url => [url, html({ title: url })]))
const fromSitemaps = ({ value }) =>
  value.pages
    .filter(page => page.source !== 'start')
    .map(page => page.requested)

describe('reading the whole sitemap', () => {
  it('tries all 529 pages in one call', async () => {
    const urls = path(529)
    const run = await call({ [SITEMAP]: urlset(...urls), ...sitePages(urls) })
    expect(fromSitemaps(run).sort()).toEqual([...urls].sort())
    expect(run.value.sources).toMatchObject([
      { url: SITEMAP, entries: 529, next: 529 }
    ])
    expect(run.maxConcurrent).toBeLessThanOrEqual(10)
  })

  it('continues exactly where it stopped, with repeated URLs on both sides of the stop', async () => {
    const urls = path(30)
    const listed = [
      ...urls.slice(0, 12),
      urls[2],
      ...urls.slice(12),
      urls[0],
      urls[29]
    ]
    const site = { [SITEMAP]: urlset(...listed), ...sitePages(urls) }
    const tried = []
    let skip = 0
    for (let calls = 0; skip < listed.length; calls++) {
      expect(calls).toBeLessThan(listed.length)
      const run = await call(site, {
        args: { seoSitemaps: SITEMAP, seoSkip: String(skip), seoLimit: '7' }
      })
      const [{ next }] = run.value.sources
      expect(next).toBeGreaterThan(skip)
      tried.push(...fromSitemaps(run))
      skip = next
    }
    expect([...new Set(tried)].sort()).toEqual([...urls].sort())
  })

  it('returns the first page it did not start when time runs out, even after repeated URLs', async () => {
    const urls = path(60, 'slow')
    const listed = [...urls, urls[0], urls[7]]
    const slow = Object.fromEntries(urls.map(url => [url, { hangs: true }]))
    const run = await call(
      { [SITEMAP]: urlset(...listed), ...slow },
      { args: { seoSitemaps: SITEMAP }, speed: 100 }
    )
    const [{ next }] = run.value.sources
    const tried = new Set(fromSitemaps(run))
    expect(tried.size).toBeGreaterThan(0)
    expect(next).toBeLessThan(listed.length)
    expect(listed.slice(0, next).filter(url => !tried.has(url))).toEqual([])
    expect(tried.has(listed[next])).toBe(false)
    for (const page of run.value.pages) expect(page.problem).toBe('timed out')
    expect(run.clockMs).toBeLessThan(35_000)
  })

  it('names the next page without requesting it when the limit is zero', async () => {
    const urls = path(5)
    const run = await call(
      { [SITEMAP]: urlset(...urls) },
      { args: { seoSitemaps: SITEMAP, seoSkip: 3, seoLimit: 0 } }
    )
    expect(run.requests).toEqual([SITEMAP])
    expect(run.value.sources).toMatchObject([
      { at: urls[3], entries: 5, next: 3 }
    ])
  })

  it('changes the fingerprint when a URL changes, but not when a date does', async () => {
    const hashOf = async body =>
      (
        await call(
          { [SITEMAP]: xml(body) },
          { args: { seoSitemaps: SITEMAP, seoLimit: 0 } }
        )
      ).value.sources[0].hash
    const entry = (name, date) =>
      `<urlset><url><loc>${SITE}/${name}</loc><lastmod>${date}</lastmod></url></urlset>`
    expect(await hashOf(entry('a', '2026-01-01'))).toBe(
      await hashOf(entry('a', '2026-02-02'))
    )
    expect(await hashOf(entry('a', '2026-01-01'))).not.toBe(
      await hashOf(entry('b', '2026-01-01'))
    )
  })
})

describe('finding sitemaps', () => {
  it('follows an index, reads each looping sitemap once, and returns the ones it did not read', async () => {
    const [one, two] = [`${SITE}/one`, `${SITE}/two.php?map=1`]
    const run = await call({
      [SITEMAP]: sitemapIndex(one, SITEMAP, two),
      [one]: sitemapIndex(SITEMAP, two),
      [two]: urlset(`${SITE}/a`),
      [`${SITE}/a`]: html()
    })
    expect(
      run.requests.filter(url => [SITEMAP, one, two].includes(url))
    ).toEqual([SITEMAP, one, two])
    expect(fromSitemaps(run)).toEqual([`${SITE}/a`])
    const later = await call(
      { [SITEMAP]: sitemapIndex(one, two) },
      { args: { seoSitemaps: SITEMAP } }
    )
    expect(later.requests).toEqual([SITEMAP])
    expect(later.value.found).toEqual([SITEMAP, one, two])
  })

  it.each([
    ['a byte order mark', `\uFEFFSitemap: ${SITE}/s.xml`],
    [
      'tabs, spaces before the colon and a comment',
      `User-agent: *\r\n\tSITEMAP \t: ${SITE}/s.xml # main`
    ],
    ['lines that end with CR only', `User-agent: *\rSitemap: ${SITE}/s.xml\r`]
  ])('reads robots.txt with %s', async (_label, robots) => {
    const run = await call({
      [ROBOTS]: { type: 'text/plain', body: robots },
      [`${SITE}/s.xml`]: urlset(`${SITE}/a`)
    })
    expect(run.value.sources.map(({ url }) => url)).toEqual([`${SITE}/s.xml`])
  })

  it('also tries /sitemap.xml when robots.txt only lists sitemaps on another site, and never requests those', async () => {
    const other = 'https://cdn.other.example/sitemap.xml'
    const run = await call({
      [ROBOTS]: `Sitemap: ${other}`,
      [SITEMAP]: urlset(`${SITE}/a`)
    })
    expect(run.requests).not.toContain(other)
    expect(run.value.sources).toMatchObject([
      { url: other, problem: 'on another site' },
      { url: SITEMAP, next: 1 }
    ])
  })

  it('tries /sitemap.xml on the entered site when robots.txt redirects to another one', async () => {
    const run = await call({
      [ROBOTS]: redirect('https://cdn.other.example/robots.txt'),
      [SITEMAP]: urlset(`${SITE}/a`)
    })
    expect(run.value.sources).toMatchObject([{ url: SITEMAP, next: 1 }])
  })

  it('tries /sitemap.xml where a same-site redirect of robots.txt ends', async () => {
    const www = 'https://www.example.com'
    const run = await call({
      [ROBOTS]: redirect(`${www}/robots.txt`),
      [`${www}/sitemap.xml`]: urlset(`${SITE}/a`)
    })
    expect(run.value.sources).toMatchObject([
      { url: `${www}/sitemap.xml`, next: 1 }
    ])
  })

  it('reports an address with credentials instead of failing', async () => {
    const { value } = await runSeoFunction(
      AUDIT_CODE,
      'https://user:pass@example.com/',
      {}
    )
    expect(value.pages).toMatchObject([
      { problem: 'this address cannot be requested' }
    ])
  })

  it('never requests a sitemap, or a page, that is not on the entered site', async () => {
    const bad = [
      'ftp://example.com/x',
      'blob:https://example.com/x',
      'data:text/xml,x',
      'https://user@example.com/x',
      'https://example.com:8443/x',
      'https://evil.example/x'
    ]
    const asSitemaps = await call({}, { args: { seoSitemaps: bad.join(' ') } })
    expect(asSitemaps.requests).toEqual([])
    const asPages = await call({ [SITEMAP]: urlset(...bad) })
    expect(asPages.requests).toEqual([START, ROBOTS, SITEMAP])
    expect(asPages.value.sources).toMatchObject([{ otherSite: 3, invalid: 3 }])
  })

  it('checks pages on www and http, and reports one that redirects to another site without requesting it', async () => {
    const urls = [
      'https://www.example.com/a',
      'http://example.com/b',
      `${SITE}/away`
    ]
    const run = await call({
      [SITEMAP]: urlset(...urls),
      ...sitePages(urls),
      [urls[2]]: redirect('https://evil.example/')
    })
    expect(fromSitemaps(run).sort()).toEqual([...urls].sort())
    expect(
      run.value.pages.find(page => page.requested === urls[2])
    ).toMatchObject({ problem: 'redirects to another site' })
  })

  it('uses the links on the starting page when asked to', async () => {
    const run = await call(
      {
        [START]: html({
          body: '<h1>x</h1><a href="/a#top">a</a><a href="/a">a</a><a href="/b">b</a><a href="https://evil.example/">x</a><template><a href="/t">t</a></template>'
        })
      },
      { args: { seoLinks: 'true', seoSkip: 1 } }
    )
    expect(fromSitemaps(run)).toEqual([`${SITE}/b`])
    expect(run.value.sources).toMatchObject([
      { format: 'links', entries: 2, next: 2, otherSite: 0 }
    ])
  })
})

describe('sitemap formats', () => {
  const read = async (page, name = '/sitemap.xml') =>
    await call({ [ROBOTS]: `Sitemap: ${SITE}${name}`, [SITE + name]: page }, {})
  const a = `${SITE}/a`

  it.each([
    [
      'attributes on url and loc',
      xml(`<urlset><url id="1"><loc lang="en">${a}</loc></url></urlset>`)
    ],
    [
      'a namespace prefix',
      xml(
        `<sm:urlset xmlns:sm="x"><sm:url><sm:loc>${a}</sm:loc></sm:url></sm:urlset>`
      )
    ],
    [
      'comments, CDATA and image:loc',
      xml(
        `<urlset><!-- <url><loc>${SITE}/no</loc></url> --><url><loc><![CDATA[ ${a} ]]></loc><image:image><image:loc>${SITE}/i.png</image:loc></image:image><image:loc>${SITE}/j.png</image:loc></url></urlset>`
      )
    ],
    [
      'loc in the namespace of the sitemap only',
      xml(
        `<sm:urlset><sm:url><im:loc>${SITE}/no</im:loc><sm:loc>${a}</sm:loc></sm:url></sm:urlset>`
      )
    ],
    [
      'loc of the entry itself, not of a tag inside it',
      xml(
        `<urlset><url><x><loc>${SITE}/no</loc></x><loc>${a}</loc></url></urlset>`
      )
    ],
    [
      'loc without the text after it',
      xml(`<urlset><url><loc>${a}</loc>/no</url></urlset>`)
    ],
    [
      'url entries only',
      xml(
        `<urlset><other><loc>${SITE}/no</loc></other><url><loc>${a}</loc></url></urlset>`
      )
    ],
    [
      'plain text whose first bytes come apart',
      {
        type: 'text/plain',
        body: chunks(' ', '\n h', 'TTP', 's', '://example.com/a')
      }
    ],
    [
      'plain text with a byte order mark and no final newline',
      { type: 'text/plain', body: `\uFEFF\r\n${a}` }
    ],
    [
      'gzip with a plain name and type',
      xml(gzipSync(`<urlset><url><loc>${a}</loc></url></urlset>`))
    ],
    [
      'plain XML named .gz',
      {
        type: 'application/gzip',
        body: `<urlset><url><loc>${a}</loc></url></urlset>`
      },
      '/sitemap.xml.gz'
    ],
    [
      'gzip whose first byte arrives alone',
      {
        type: 'application/gzip',
        body: chunks(
          gzipSync(`<urlset><url><loc>${a}</loc></url></urlset>`).subarray(
            0,
            1
          ),
          gzipSync(`<urlset><url><loc>${a}</loc></url></urlset>`).subarray(1)
        )
      }
    ]
  ])('reads %s', async (_label, page, name) => {
    const run = await read(page, name)
    expect(fromSitemaps(run)).toEqual([a])
    expect(run.value.sources[0].problem).toBeUndefined()
  })

  it('decodes numeric and named entities', async () => {
    expect(
      fromSitemaps(
        await read(
          xml(
            `<urlset><url><loc>${SITE}/?a=1&#38;b=2&amp;c=&#x33;</loc></url></urlset>`
          )
        )
      )
    ).toEqual([`${SITE}/?a=1&b=2&c=3`])
  })

  it('accepts an empty, self-closing urlset', async () => {
    expect((await read(xml('<urlset/>'))).value.sources).toMatchObject([
      { entries: 0, next: 0 }
    ])
    expect(
      (await read(xml('<urlset/>'))).value.sources[0].problem
    ).toBeUndefined()
  })

  it.each([
    ['a web page', html(), 'not a sitemap: its first tag is html'],
    ['plain words', { type: 'text/plain', body: 'Not found' }, 'not a sitemap'],
    ['half a protocol', { type: 'text/plain', body: 'htt' }, 'not a sitemap'],
    ['nothing', xml(' \n '), 'empty'],
    ['an error', { status: 503 }, 'HTTP 503'],
    [
      'a feed',
      xml('<rss><channel/></rss>'),
      'not a sitemap: its first tag is rss'
    ]
  ])('says why it cannot read %s', async (_label, page, problem) => {
    expect((await read(page)).value.sources).toMatchObject([
      { problem, next: 0 }
    ])
  })

  it('uses complete entries from a cut-off sitemap, but not the cut-off URL', async () => {
    const run = await read(
      xml(`<urlset><url><loc>${a}</loc></url><url><loc>${SITE}/cut-o`)
    )
    expect(fromSitemaps(run)).toEqual([a])
    expect(run.value.sources[0].problem).toBe('cut off before its end')
  })

  it('gives the cursor an address without the space around it', async () => {
    const run = await read(
      xml(`<urlset><url><loc>\n  ${a}\n  </loc></url></urlset>`)
    )
    expect(run.value.sources[0].at).toBe(a)
  })

  it('does not count the blank lines of a text sitemap', async () => {
    const run = await read({
      type: 'text/plain',
      body: `${a}\n\n \n${SITE}/b\n`
    })
    expect(run.value.sources).toMatchObject([{ entries: 2, invalid: 0 }])
    expect(fromSitemaps(run)).toEqual([a, `${SITE}/b`])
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
          new TextEncoder().encode(`${a}\n${SITE}/b${' '.repeat(2000)}`)
        )
      }
    })
    const run = await read({ type: 'text/plain', body })
    expect(fromSitemaps(run)).toEqual([a])
    expect(run.value.sources[0].problem).toBe('connection lost')
  })

  it.each([
    [
      '5,000 unclosed loc tags',
      '<urlset>' + '<loc>'.repeat(5000),
      'nested too deeply'
    ],
    [
      'a huge attribute',
      '<urlset a="' + 'x'.repeat(1_500_000),
      'has a tag that is too long'
    ],
    [
      'a huge comment',
      '<urlset><!--' + 'x'.repeat(1_500_000),
      'has a tag that is too long'
    ],
    [
      'thousands of attributes',
      '<urlset ' + 'a="1" '.repeat(600),
      'too many attributes'
    ],
    [
      '480,000 spaces in loc',
      '<urlset><url><loc>' + ' '.repeat(480_000) + 'x',
      'cut off before its end'
    ]
  ])('stops safely on %s', async (_label, body, problem) => {
    const pieces = Array.from(
      { length: Math.ceil(body.length / 65_536) },
      (_, index) => body.slice(index * 65_536, (index + 1) * 65_536)
    )
    const run = await read({ type: 'application/xml', body: chunks(...pieces) })
    expect(run.value.sources[0].problem).toBe(problem)
  })

  it('reads a large ordinary sitemap that arrives as one chunk', async () => {
    const entries = Array.from(
      { length: 40_000 },
      (_, index) => `<url><loc>${SITE}/${index}</loc></url>`
    ).join('')
    const run = await call(
      { [SITEMAP]: xml(`<urlset>${entries}</urlset>`) },
      { args: { seoSitemaps: SITEMAP, seoLimit: 0 } }
    )
    expect(entries.length).toBeGreaterThan(1_000_000)
    expect(run.value.sources).toMatchObject([{ entries: 40_000 }])
    expect(run.value.sources[0].problem).toBeUndefined()
  })

  it('stops a gzip bomb at the size limit', async () => {
    const run = await read(xml(gzipSync(Buffer.alloc(60_000_000, ' '))))
    expect(run.value.sources[0].problem).toBe('too large')
  })
})

describe('noindex', () => {
  it.each(NOINDEX_CASES)(
    'reads it in the function, with the code Page Audit runs, for %s',
    async (_label, page, answer) => {
      const run = await call({ [START]: page })
      expect(run.value.pages[0].noindex).toBe(answer)
    }
  )

  it('keeps the rules it read, as the details of the row', async () => {
    const run = await call({
      [START]: {
        headers: { 'x-robots-tag': 'otherbot: nofollow, noindex' },
        body: html({
          head: '<meta name="robots" content="noindex"><meta name="googlebot" content="nofollow">'
        })
      }
    })
    expect(run.value.pages[0]).toMatchObject({
      robotsMeta: 'noindex, nofollow',
      xRobotsTag: 'otherbot: nofollow, noindex'
    })
  })
})
