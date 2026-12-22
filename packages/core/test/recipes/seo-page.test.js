import { describe, expect, it } from 'vitest'
import { html, redirect, runSeoFunction } from './test-site.js'
import { SEO_LIMITS, SEO_PAGE_FUNCTION_CODE } from '../../src/recipes/index.js'

const SITE = 'https://example.com'
const PAGE = `${SITE}/page`

async function audit (page, site = {}) {
  const run = await runSeoFunction(SEO_PAGE_FUNCTION_CODE, PAGE, {
    [PAGE]: page,
    ...site
  })
  const report = run.value
  return { report, requests: run.requests, packages: run.packages }
}

const jsonLd = (...blocks) =>
  html({
    head: blocks
      .map(block => `<script type="application/LD+json">${block}</script>`)
      .join('')
  })

describe('page audit', () => {
  it('finds nothing wrong with a good page, and returns every value it found', async () => {
    const { report, requests, packages } = await audit({
      headers: {
        'x-robots-tag': 'max-snippet: 20',
        link: '<https://example.com/page>; rel="canonical"'
      },
      body: html({
        head: [
          '<meta name="robots" content="index, follow">',
          '<link rel="canonical" href="/page">',
          '<meta property="og:title" content="Social title"><meta name="twitter:card" content="summary">',
          '<link rel="alternate" hreflang="es" href="/es/page">',
          '<script type="application/ld+json">{"@graph":[{"@type":["Article","Person"]},null]}</script>'
        ].join(''),
        body: '<h1>Main <em>heading</em></h1><h2>Second <img alt="mark" src="c.png"></h2><svg><h3>Icon</h3></svg><img src="a.png" alt="A"><img src="b.png" alt="">'
      })
    })
    expect(report.issues).toEqual([])
    expect(report.coverage).toEqual({
      found: 1,
      foundIsMinimum: false,
      checked: 1,
      unchecked: 0,
      notTried: 0,
      otherSite: 0
    })
    expect(requests).toEqual([PAGE])
    expect(packages).toEqual(['htmlparser2@12.0.0'])
    expect(report.data).toEqual({
      status: 200,
      redirects: 0,
      title: 'Page title',
      description: 'Page description',
      canonicals: [PAGE],
      robots: [
        'meta (robots): index, follow',
        'header (all crawlers): max-snippet: 20'
      ],
      headings: [
        ['h1', 'Main heading'],
        ['h2', 'Second mark']
      ],
      social: [
        ['og:title', 'Social title'],
        ['twitter:card', 'summary']
      ],
      hreflang: [['es', `${SITE}/es/page`]],
      jsonLd: [['Article, Person', '']],
      lang: 'en',
      images: { total: 3, withoutAlt: 0, emptyAlt: 1 }
    })
  })

  it('reports page problems with the same rules as Site Audit', async () => {
    const { report } = await audit(
      html({
        title: null,
        head: '<meta name="googlebot" content="noindex">',
        body: ''
      })
    )
    expect(report.issues.map(({ id }) => id).sort()).toEqual([
      'h1-missing',
      'noindex',
      'title-missing'
    ])
    for (const { items } of report.issues) expect(items[0].url).toBe(PAGE)
  })

  it('counts every h1, even after 60 other headings', async () => {
    const { report } = await audit(
      html({ body: '<h2>x</h2>'.repeat(60) + '<h1>Title</h1>' })
    )
    expect(report.issues).toEqual([])
    expect(report.data.headings).toHaveLength(61)
  })

  it('follows redirects on the same site and shows where they end', async () => {
    const { report } = await audit(redirect('/final'), {
      [`${SITE}/final`]: html()
    })
    expect(report.url).toBe(`${SITE}/final`)
    expect(report.data).toMatchObject({ redirects: 1 })
  })

  it.each([
    ['404', { status: 404 }, 'not-found', 'HTTP 404'],
    ['a PDF', { type: 'application/pdf' }, 'not-checked', 'not HTML'],
    [
      'a redirect to another site',
      redirect('https://other.example/'),
      'not-checked',
      'redirects to another site'
    ]
  ])(
    'reports only what happened for %s',
    async (_label, page, id, evidence) => {
      const { report } = await audit(page)
      expect(report.issues).toEqual([
        { id, count: 1, items: [{ url: PAGE, evidence }] }
      ])
      expect(report.coverage).toEqual({
        found: 1,
        foundIsMinimum: false,
        checked: id === 'not-checked' ? 0 : 1,
        unchecked: id === 'not-checked' ? 1 : 0,
        notTried: 0,
        otherSite: 0
      })
      expect(report.data.title).toBeUndefined()
      expect(report.url).toBe(PAGE)
    }
  )
})

// RFC 8259: any JSON value is valid JSON, so an unusual shape is not a JSON error.
describe('JSON-LD', () => {
  it.each([
    ['a null inside a graph', '{"@graph":[null]}', ''],
    ['a list', '[{"@type":"FAQPage"},{"@type":"Article"}]', 'FAQPage, Article'],
    [
      'a nested item',
      '{"@type":"Product","offers":{"@type":"Offer"}}',
      'Product, Offer'
    ],
    ['a list of types', '{"@type":["A","B"]}', 'A, B'],
    ['null', 'null', ''],
    ['a number', '5', '']
  ])('accepts %s', async (_label, block, types) => {
    const { report } = await audit(jsonLd(block))
    expect(report.issues).toEqual([])
    expect(report.data.jsonLd).toEqual([[types, '']])
  })

  it('says where and why each block is not valid', async () => {
    const { report } = await audit(jsonLd('{"@type":', '', '{"a":1}'))
    const [issue] = report.issues
    expect(issue).toMatchObject({ id: 'jsonld-invalid', count: 2 })
    expect(issue.items[0].evidence).toMatch(/^block 1: .*JSON/)
    expect(issue.items[1].evidence).toMatch(/^block 2: .*JSON/)
  })

  it('does not call a block invalid when it is too large to check', async () => {
    const { report } = await audit(
      jsonLd(`{"a":"${'x'.repeat(SEO_LIMITS.jsonLdLength)}"}`)
    )
    expect(report.issues).toEqual([
      {
        id: 'not-checked',
        count: 1,
        items: [{ url: PAGE, evidence: 'JSON-LD block 1 is too large' }]
      }
    ])
  })

  it('lists the first 50 distinct types of a block', async () => {
    const graph = `{"@graph":[${Array.from(
      { length: 60 },
      (_, index) => `{"@type":"T${index}"}`
    ).join()}]}`
    const { report } = await audit(jsonLd(graph))
    const [[types]] = report.data.jsonLd
    expect(types.split(', ')).toEqual(
      Array.from({ length: 50 }, (_, index) => `T${index}`)
    )
  })

  it('reads deeply nested and very wide JSON without failing', async () => {
    const deep = '['.repeat(5000) + ']'.repeat(5000)
    const wide = `[${Array.from(
      { length: 20_000 },
      () => '{"@type":"T"}'
    ).join()}]`
    const { report } = await audit(jsonLd(deep, wide))
    expect(report.issues).toEqual([])
    expect(report.data.jsonLd[1][0].length).toBeLessThanOrEqual(
      SEO_LIMITS.textLength
    )
  })
})

// HTML Standard, guidance for conformance checkers: these images can leave alt out.
describe('images', () => {
  it('reports images without alt, with a name for those that have no address, but not the allowed exceptions', async () => {
    const { report } = await audit(
      html({
        head: '<base href="/img/">',
        body:
          '<h1>x</h1><img src="a.png"><img><img src="b.png" alt=""><img src="c.png" title="Chart">' +
          '<figure><div><img src="d.png"></div><figcaption>Caption</figcaption></figure><svg><img src="e.png"></svg><img src="f.png">'
      })
    )
    expect(report.issues).toEqual([
      {
        id: 'image-alt-missing',
        count: 3,
        items: [
          { url: `${SITE}/img/a.png` },
          { url: PAGE },
          { url: `${SITE}/img/f.png` }
        ].map(({ url }) => ({
          url,
          evidence:
            url === PAGE ? 'An image with no address' : 'No alt attribute'
        }))
      }
    ])
    expect(report.data.images).toEqual({ total: 6, withoutAlt: 3, emptyAlt: 1 })
  })

  it('counts every image without alt when it lists only the first ones', async () => {
    const extra = SEO_LIMITS.issueItems + 1
    const { report } = await audit(
      html({ body: '<h1>x</h1>' + '<img src="a.png">'.repeat(extra) })
    )
    const [issue] = report.issues
    expect(issue).toMatchObject({ id: 'image-alt-missing', count: extra })
    expect(issue.items).toHaveLength(SEO_LIMITS.issueItems)
  })
})

it('keeps the report small when every value is hostile', async () => {
  const long = 'x'.repeat(2100)
  const { report } = await audit(
    html({
      title: long,
      description: long,
      head:
        `<meta property="og:title" content="${long}">`.repeat(400) +
        `<link rel="alternate" hreflang="${long}" href="/${long}">`.repeat(
          400
        ) +
        `<link rel="canonical" href="/${'y'.repeat(1900)}">`.repeat(5),
      body: `<h1>${long}</h1>`.repeat(600) + '<img src="x.png">'.repeat(5000)
    })
  )
  expect(report.data.headings).toHaveLength(SEO_LIMITS.listedItems)
  expect(report.data.social).toHaveLength(400)
  expect(report.data.images.total).toBe(5000)
  expect(JSON.stringify(report)).not.toContain('too large')
  expect(JSON.stringify(report).length).toBeLessThan(1_500_000)
})
