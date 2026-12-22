import { describe, expect, it } from 'vitest'
import { html, runSeoFunction } from './test-site.js'
import { SEO_PAGE_FUNCTION_CODE } from '../../src/recipes/index.js'

const URL = 'https://example.com/page'

async function check (page) {
  const { value } = await runSeoFunction(SEO_PAGE_FUNCTION_CODE, URL, {
    [URL]: page
  })
  const issues = value.issues.flatMap(({ id, items }) =>
    items.map(({ evidence }) => ({ id, evidence }))
  )
  return { issues, title: value.data.title }
}

const idsOf = async page => (await check(page)).issues.map(({ id }) => id)
const meta = (content, name = 'robots') =>
  html({ head: `<meta name="${name}" content="${content}">` })
const header = value => ({ headers: { 'x-robots-tag': value }, body: html() })

// Google: robots meta tag. fixtures/robots-rules.ts holds the cases both audits must agree on.
describe('robots rules', () => {
  it('names the crawler and where the rule is', async () => {
    expect((await check(meta('noindex', 'bingbot'))).issues[0].evidence).toBe(
      'meta (bingbot): noindex'
    )
    expect((await check(header('googlebot: noindex'))).issues[0].evidence).toBe(
      'header (googlebot): noindex'
    )
    const mixed = await check(
      html({
        head: '<meta name="robots" content="max-snippet:1"><meta name="robots" content="noindex">'
      })
    )
    expect(mixed.issues.find(({ id }) => id === 'noindex')?.evidence).toBe(
      'meta (robots): noindex'
    )
  })
})

// HTML Standard: title, base, template and SVG content. Google: canonical only counts in the head.
describe('page content', () => {
  it.each([
    [
      'title-missing',
      'only an SVG title',
      html({ title: null, body: '<svg><title>Icon</title></svg><h1>x</h1>' })
    ],
    ['title-missing', 'only spaces', html({ title: ' '.repeat(5000) })],
    ['title-multiple', 'two titles', html({ head: '<title>Second</title>' })],
    ['description-missing', 'no description', html({ description: null })],
    [
      'h1-missing',
      'an h1 in a template and an empty h1',
      html({ body: '<template><h1>x</h1></template><h1> </h1>' })
    ],
    [
      'canonical-elsewhere',
      'a canonical on another site',
      html({ head: '<link rel="canonical" href="https://other.example/a">' })
    ],
    [
      'canonical-elsewhere',
      'a canonical in the Link header',
      {
        headers: {
          link: '</next>; rel="next", <https://example.com/a>; rel="canonical"'
        },
        body: html()
      }
    ],
    [
      'canonical-elsewhere',
      'a canonical among other relations of a Link header',
      {
        headers: {
          link: '<https://example.com/a>; title="x"; rel="shortlink canonical"'
        },
        body: html()
      }
    ],
    [
      'canonical-elsewhere',
      'a canonical with an escaped letter in the Link header',
      {
        headers: { link: '<https://example.com/a>; rel="\\canonical"' },
        body: html()
      }
    ],
    [
      'canonical-elsewhere',
      'a canonical after angle brackets in another parameter',
      {
        headers: {
          link: '<https://example.com/a>; title="x \\"> <y"; rel="canonical"'
        },
        body: html()
      }
    ],
    [
      'canonical-conflict',
      'an HTML and a header canonical that differ',
      {
        headers: { link: '<https://example.com/a>; REL=Canonical' },
        body: html({ head: '<link rel="Canonical" href="/b">' })
      }
    ]
  ])('reports %s for %s', async (id, _label, page) => {
    expect(await idsOf(page)).toEqual([id])
  })

  it.each([
    ['no canonical, which is optional', html()],
    [
      'a Link header that says canonical outside its rel',
      {
        headers: {
          link: '</a>; rel=next; title=canonical, </b>; title="x; rel=canonical", </c>; rel="not-canonical", </d>; rev=canonical, </e>; title="\\"; rel=canonical; x=\\"", </f>; rel="\\\\canonical", </g>; rel="canonical\\\\", </h>; rel="\\"canonical", </i>; title="</j>; rel=canonical"'
        },
        body: html()
      }
    ],
    [
      'a canonical in the body',
      html({ body: '<h1>x</h1><link rel="canonical" href="/other">' })
    ],
    [
      'a canonical after text in the head',
      html({ head: 'text<link rel="canonical" href="/other">' })
    ],
    [
      'a relative canonical to itself, using the first base',
      html({
        head: '<base href="/nested/"><base href="/wrong/deep/"><link rel="canonical" href="../page#top">'
      })
    ],
    [
      'an h1 after many empty ones',
      html({
        body:
          '<h1></h1>'.repeat(20) + '<h2>a</h2>'.repeat(60) + '<h1><b>x</b></h1>'
      })
    ],
    [
      'an h1 that is an image with alt text',
      html({ body: '<h1><img src="/logo.png" alt="Logo"></h1>' })
    ],
    ['a title after spaces', html({ title: ' \n'.repeat(5000) + 'Title' })]
  ])('accepts %s', async (_label, page) => {
    expect((await check(page)).issues).toEqual([])
  })
})

// HTML Standard: a byte order mark comes first, then the header, then the meta tag.
describe('text encodings', () => {
  const bytes = text => Uint8Array.from(text, char => char.charCodeAt(0))
  const latin = head => html({ title: 'Café', head })
  const shiftJis = Uint8Array.from([
    ...bytes('<meta charset="shift_jis"><title>'),
    0x93,
    0xfa,
    0x96,
    0x7b,
    ...bytes('</title><meta name="description" content="d"><h1>x</h1>')
  ])

  it.each([
    [
      'Latin-1 from the header',
      { type: 'text/html; charset=ISO-8859-1', body: bytes(latin('')) },
      'Café'
    ],
    [
      'Latin-1 from a meta tag',
      { type: 'text/html', body: bytes('<meta charset="latin1">' + latin('')) },
      'Café'
    ],
    [
      'Shift_JIS from a meta tag',
      { type: 'text/html', body: shiftJis },
      '日本'
    ],
    [
      'a byte order mark over a wrong header',
      {
        type: 'text/html; charset=latin1',
        body: new TextEncoder().encode('﻿' + latin(''))
      },
      'Café'
    ],
    [
      'an unknown charset name',
      { type: 'text/html; charset=nope', body: latin('') },
      'Café'
    ]
  ])('reads %s', async (_label, page, title) => {
    expect(await check(page)).toMatchObject({ title, issues: [] })
  })

  it('says when it cannot decode the text, instead of reporting what it read', async () => {
    const page = await check({
      type: 'text/html; charset=utf-8',
      body: bytes(latin(''))
    })
    expect(page.title).toBeUndefined()
    expect(page.issues).toEqual([
      { id: 'not-checked', evidence: 'Some text could not be decoded' }
    ])
  })
})

describe('pages that cannot be checked', () => {
  it.each([
    ['404', { status: 404 }, 'not-found', 'HTTP 404'],
    ['410', { status: 410 }, 'not-found', 'HTTP 410'],
    ['503', { status: 503 }, 'server-error', 'HTTP 503'],
    ['403', { status: 403 }, 'not-checked', 'HTTP 403'],
    ['429', { status: 429 }, 'not-checked', 'HTTP 429'],
    ['a PDF', { type: 'application/pdf' }, 'not-checked', 'not HTML'],
    [
      'a redirect to itself',
      { status: 301, headers: { location: '/page' } },
      'not-checked',
      'redirect loop'
    ],
    [
      '14,900 unclosed b tags',
      '<b>'.repeat(14_900),
      'not-checked',
      'nested too deeply'
    ],
    [
      '5,000 attributes',
      `<div ${'a=1 '.repeat(5000)}>`,
      'not-checked',
      'too many attributes'
    ],
    [
      'a page over the size limit',
      'a '.repeat(2_600_000),
      'not-checked',
      'too large'
    ]
  ])(
    'reports %s as its own result, never as a pass',
    async (_label, page, id, evidence) => {
      expect((await check(page)).issues).toEqual([{ id, evidence }])
    }
  )

  it('does not count 14,900 unclosed li tags as nesting', async () => {
    expect(
      await idsOf(html({ body: '<h1>x</h1>' + '<li>'.repeat(14_900) }))
    ).toEqual([])
  })
})
