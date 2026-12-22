import { describe, expect, it } from 'vitest'
import { html, redirect, runSeoFunction } from './test-site.js'
import { SEO_LIMITS, SEO_LINKS_FUNCTION_CODE } from '../../src/recipes/index.js'

const SITE = 'https://example.com'
const START = `${SITE}/`

async function check (body, site = {}, options = {}) {
  const run = await runSeoFunction(
    SEO_LINKS_FUNCTION_CODE,
    START,
    { [START]: html({ body }), ...site },
    options
  )
  const report = run.value
  return {
    report,
    requests: run.requests,
    maxConcurrent: run.maxConcurrent,
    clockMs: run.clockMs
  }
}

const link = (...hrefs) => hrefs.map(href => `<a href="${href}">x</a>`).join('')

describe('broken links', () => {
  it('checks each same-site link once without its fragment, and only counts other sites', async () => {
    const { report, requests } = await check(
      link(
        '/a',
        '/a#x',
        'http://www.example.com/c',
        'https://other.example/',
        'mailto:a@b.c',
        'javascript:void(0)',
        'http://'
      ) +
        '<map><area href="/b"></map><svg><a href="/icon">x</a></svg><template><a href="/later">x</a></template>',
      {
        [`${SITE}/a`]: 'ok',
        [`${SITE}/b`]: 'ok',
        'http://www.example.com/c': 'ok'
      }
    )
    expect(requests.sort()).toEqual(
      [START, `${SITE}/a`, `${SITE}/b`, 'http://www.example.com/c'].sort()
    )
    expect(report.coverage).toEqual({
      found: 4,
      foundIsMinimum: false,
      checked: 3,
      unchecked: 0,
      notTried: 0,
      otherSite: 1
    })
    expect(report.data).toMatchObject({ unsupported: 3 })
    expect(report.issues).toEqual([])
  })

  it.each([
    [SEO_LIMITS.links, false],
    [SEO_LIMITS.links + 1, true]
  ])(
    'with %i different links, says whether there may be more: %s',
    async (count, foundIsMinimum) => {
      const others = Array.from(
        { length: count },
        (_, index) => `https://other.example/${index}`
      )
      const { report } = await check(link(...others, others[0]))
      expect(report.coverage).toMatchObject({
        found: SEO_LIMITS.links,
        foundIsMinimum,
        otherSite: SEO_LIMITS.links
      })
    }
  )

  it.each([
    [404, 'not-found', 1],
    [410, 'not-found', 1],
    [500, 'server-error', 1],
    [503, 'server-error', 1],
    [401, 'not-checked', 0],
    [403, 'not-checked', 0],
    [405, 'not-checked', 0],
    [429, 'not-checked', 0]
  ])('reports HTTP %i as %s', async (status, id, checked) => {
    const { report } = await check(link('/target'), {
      [`${SITE}/target`]: { status }
    })
    expect(report.issues).toEqual([
      {
        id,
        count: 1,
        items: [{ url: `${SITE}/target`, evidence: `HTTP ${status}` }]
      }
    ])
    expect(report.coverage).toMatchObject({ checked, unchecked: 1 - checked })
  })

  it('uses a known status even if the body never finishes', async () => {
    const stalled = new ReadableStream({
      start: controller => controller.enqueue(new Uint8Array(10))
    })
    const { report } = await check(link('/slow-body'), {
      [`${SITE}/slow-body`]: () => ({ body: stalled })
    })
    expect(report.coverage).toMatchObject({ checked: 1, unchecked: 0 })
  })

  it('shows where a redirect ends, and never requests another site', async () => {
    const { report } = await check(link('/moved', '/away', '/gone'), {
      [`${SITE}/moved`]: redirect('/final'),
      [`${SITE}/final`]: 'ok',
      [`${SITE}/away`]: redirect('https://other.example/'),
      [`${SITE}/gone`]: redirect('/nowhere')
    })
    expect(report.issues).toEqual(
      [
        {
          id: 'not-checked',
          count: 1,
          items: [
            { url: `${SITE}/away`, evidence: 'redirects to another site' }
          ]
        },
        {
          id: 'not-found',
          count: 1,
          items: [{ url: `${SITE}/gone`, evidence: 'HTTP 404' }]
        }
      ].sort((a, b) => a.id.localeCompare(b.id))
    )
    expect(report.data.links[0]).toMatchObject({ finalUrl: `${SITE}/final` })
  })

  it('resolves links against the first base', async () => {
    const run = await runSeoFunction(SEO_LINKS_FUNCTION_CODE, START, {
      [START]: html({ head: '<base href="/docs/">', body: link('a') }),
      [`${SITE}/docs/a`]: 'ok'
    })
    expect(run.requests).toContain(`${SITE}/docs/a`)
  })

  it.each([
    ['no base', ''],
    ['a base without an address', '<base target="_blank">'],
    ['a base with a broken address', '<base href="https://[">'],
    ['an empty base before another', '<base href=""><base href="/b/">']
  ])('resolves links against the page itself with %s', async (_, head) => {
    const run = await runSeoFunction(SEO_LINKS_FUNCTION_CODE, START, {
      [START]: html({ head, body: link('#top', '', '?page=2') }),
      [`${START}?page=2`]: 'ok'
    })
    expect(run.value.data.links.map(({ url }) => url)).toEqual([
      START,
      `${START}?page=2`
    ])
    expect(run.value.issues).toEqual([])
  })

  it('takes the first base that has an address', async () => {
    const head = '<base target="_blank"><base href="/docs/"><base href="/b/">'
    const run = await runSeoFunction(SEO_LINKS_FUNCTION_CODE, START, {
      [START]: html({ head, body: link('a') }),
      [`${SITE}/docs/a`]: 'ok'
    })
    expect(run.requests).toContain(`${SITE}/docs/a`)
  })

  it('stops at its limit, counts the rest as not tried, and lists every link it checked', async () => {
    const hrefs = Array.from(
      { length: SEO_LIMITS.checkedLinks + 10 },
      (_, index) => `/${index}`
    )
    const { report, maxConcurrent } = await check(link(...hrefs))
    expect(maxConcurrent).toBeLessThanOrEqual(10)
    expect(report.coverage).toMatchObject({
      found: hrefs.length,
      checked: SEO_LIMITS.checkedLinks,
      notTried: 10
    })
    expect(report.issues[0]).toMatchObject({
      id: 'not-found',
      count: SEO_LIMITS.checkedLinks
    })
    expect(report.data.links).toHaveLength(SEO_LIMITS.checkedLinks)
  })

  it('returns before it is stopped when every link hangs, and calls none of them broken', async () => {
    const hrefs = Array.from({ length: 50 }, (_, index) => `/${index}`)
    const { report, clockMs } = await check(
      link(...hrefs),
      Object.fromEntries(hrefs.map(href => [SITE + href, { hangs: true }])),
      { speed: 100 }
    )
    expect(clockMs).toBeLessThan(35_000)
    expect(report.issues.map(({ id }) => id)).toEqual(['not-checked'])
    expect(report.coverage.notTried).toBeGreaterThan(0)
  })

  it.each([
    ['a starting page that is missing', { status: 404 }, 'not-found'],
    [
      'a starting page that is a PDF',
      { type: 'application/pdf' },
      'not-checked'
    ],
    [
      'a starting page that redirects to another site',
      redirect('https://other.example/'),
      'not-checked'
    ]
  ])(
    'reports %s, and never says there are no links',
    async (_label, page, id) => {
      const { report } = await check('', { [START]: page })
      expect(report.issues.map(issue => issue.id)).toEqual([id])
      expect(report.coverage).toMatchObject({ found: 0, foundIsMinimum: true })
    }
  )

  it.each([
    [
      'a same-site redirect, where it ends',
      {
        [START]: redirect('https://www.example.com/home'),
        'https://www.example.com/home': html()
      },
      'https://www.example.com/home'
    ],
    [
      'a redirect to another site, the address entered',
      { [START]: redirect('https://other.example/') },
      START
    ]
  ])('reports the site of %s', async (_label, site, url) => {
    expect((await check('', site)).report.url).toBe(url)
  })
})
