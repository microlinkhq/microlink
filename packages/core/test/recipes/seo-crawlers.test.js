import { describe, expect, it } from 'vitest'
import { compileRobotsText } from '@trybyte/robotstxt-parser'
import { html, redirect, runSeoFunction } from './test-site.js'
import {
  ROBOTS_PARSER_VERSION,
  SEO_CRAWLERS,
  SEO_CRAWLERS_FUNCTION_CODE,
  SEO_LIMITS
} from '../../src/recipes/index.js'
import cases from './fixtures/robots-cases.json'

const SITE = 'https://www.example.com'
const ROBOTS = `${SITE}/robots.txt`

async function read (robots, path = '/', site = {}, options = {}) {
  const url = SITE + path
  const run = await runSeoFunction(
    SEO_CRAWLERS_FUNCTION_CODE,
    url,
    { [url.split('#')[0]]: html(), [ROBOTS]: robots, ...site },
    options
  )
  const report = run.value
  return {
    report,
    rows: report.data.rows,
    requests: run.requests,
    clockMs: run.clockMs,
    packages: run.packages
  }
}

const rowOf = (rows, name = 'GPTBot') => rows.find(row => row.name === name)
const text = (...lines) => ({ type: 'text/plain', body: lines.join('\n') })

/** The real parser, counting how often the code compiles a file and matches an address, the work that grows with the input. */
function countingParser () {
  const work = { compiles: 0, matches: 0 }
  const countingCompile = (...args) => {
    work.compiles++
    const robots = compileRobotsText(...args)
    return {
      forCrawler: name => {
        const rules = robots.forCrawler(name)
        return {
          match: address => {
            work.matches++
            return rules.match(address)
          }
        }
      }
    }
  }
  return {
    modules: {
      [`@trybyte/robotstxt-parser@${ROBOTS_PARSER_VERSION}`]: {
        compileRobotsText: countingCompile
      }
    },
    work
  }
}

/** Each crawler is matched on the entered page and the root, under both the Google and the RFC 9309 policy. */
const MATCHES_FOR_TWO_ADDRESSES = SEO_CRAWLERS.length * 2 * 2

// Our own decision: where the Google mode of the package differs from RFC 9309, the answer is "Unclear".
const MODES_DISAGREE = [
  '2.2.2 /robots.txt is allowed',
  'Figure 4: %62%61%7A matches baz',
  'Figure 6: %2A matches * (SHOULD)',
  'Figure 6: %24 matches $ (SHOULD)'
]

describe('RFC 9309 cases, through the exact function', () => {
  it.each(cases.rfc9309.cases)(
    '$label',
    async ({ label, txt, url, expected }) => {
      const path = url.slice(SITE.length)
      const { rows } = await read(
        text(txt.replaceAll(/ExampleBot/gi, 'GPTBot')),
        path,
        path === '/robots.txt' ? {} : {}
      )
      const answer = expected ? 'allowed' : 'blocked'
      expect(rowOf(rows).page.access).toBe(
        MODES_DISAGREE.includes(label) ? 'unclear' : answer
      )
    }
  )
})

describe("Google's own parser tests, in the package's Google mode", () => {
  const isGoogleOnly = ({ label }) => label.startsWith('GoogleOnly_')
  const check = ({ txt, bot, url, expected }) => {
    expect(
      compileRobotsText(txt, { policy: 'google' })
        .forCrawler(bot)
        .isAllowed(url)
    ).toBe(expected)
  }
  const testable = cases.google.cases.filter(({ bot }) => !bot.includes(' '))

  it('covers every check except the one whose crawler name has a space, which the package rejects', () => {
    expect(cases.google.cases.length - testable.length).toBe(1)
  })

  describe('shared behaviour', () => {
    it.each(testable.filter(item => !isGoogleOnly(item)))(
      '$label $bot $url',
      check
    )
  })
  describe('Google-only behaviour', () => {
    it.each(testable.filter(isGoogleOnly))('$label $bot $url', check)
  })
})

describe('matching rules', () => {
  it('gives the rule and its line number for / and for the entered path', async () => {
    const { rows, report } = await read(
      text(
        'User-agent: *',
        'Disallow: /private # secret',
        'Allow: /private/ok'
      ),
      '/private/x?y=1#top'
    )
    expect(rowOf(rows)).toEqual({
      name: 'GPTBot',
      root: { access: 'allowed', rule: 'no matching rule' },
      page: { access: 'blocked', rule: 'line 2: disallow /private' }
    })
    expect(report.issues).toMatchObject([
      { id: 'crawler-blocked', count: SEO_CRAWLERS.length }
    ])
    expect(report.issues[0].items[0]).toEqual({
      url: `${SITE}/private/x?y=1`,
      evidence: `${SEO_CRAWLERS[0].name}: line 2: disallow /private`
    })
  })

  it('shows what each reading says when the two disagree, and never calls it allowed', async () => {
    const { rows, report } = await read(
      text('User-agent: *', 'Disallow: /foo/%62%61%7A'),
      '/foo/baz'
    )
    expect(rowOf(rows).page).toEqual({
      access: 'unclear',
      rule: 'Google: no matching rule. RFC 9309: line 2: disallow /foo/%62%61%7A'
    })
    expect(report.issues).toMatchObject([
      { id: 'robots-unclear', count: SEO_CRAWLERS.length }
    ])
  })

  it('checks the path the user entered, on the host it redirects to', async () => {
    const start = 'https://example.com/old'
    const run = await runSeoFunction(SEO_CRAWLERS_FUNCTION_CODE, start, {
      [start]: redirect(`${SITE}/new`),
      [`${SITE}/new`]: html(),
      [ROBOTS]: text('User-agent: *', 'Disallow: /old')
    })
    expect(run.value.url).toBe(`${SITE}/new`)
    expect(rowOf(run.value.data.rows).page.access).toBe('blocked')
  })
})

describe('when robots.txt cannot be read', () => {
  it.each([400, 401, 403, 404, 410, 499])(
    'treats HTTP %i as no restrictions',
    async status => {
      const { rows, report } = await read({
        status,
        body: 'User-agent: *\nDisallow: /'
      })
      expect(
        new Set(rows.flatMap(({ root, page }) => [root.access, page.access]))
      ).toEqual(new Set(['allowed']))
      expect(report.data.robots).toMatchObject({ status })
      expect(report.coverage).toMatchObject({
        checked: SEO_CRAWLERS.length,
        unchecked: 0
      })
    }
  )

  it.each([
    ['HTTP 500', { status: 500 }, 'HTTP 500'],
    [
      'HTTP 429, which Google reads as a server error',
      { status: 429 },
      'HTTP 429'
    ],
    ['a redirect loop', redirect('/robots.txt'), 'redirect loop'],
    [
      'a redirect to another site',
      redirect('https://other.example/robots.txt'),
      'redirects to another site'
    ],
    ['a redirect with no address', { status: 302 }, 'HTTP 302'],
    [
      'HTTP 399, just below the 4xx answers that mean no file',
      { status: 399 },
      'HTTP 399'
    ],
    ['no answer', { hangs: true }, 'timed out'],
    [
      'a file over 500 KiB, which the RFC and Google may read differently',
      { type: 'text/plain', body: '#'.repeat(512_001) },
      'too large'
    ]
  ])('never says allowed after %s', async (_label, robots, problem) => {
    const { rows, report, clockMs } = await read(robots, '/', {}, { speed: 20 })
    expect(
      new Set(rows.flatMap(({ root, page }) => [root.access, page.access]))
    ).toEqual(new Set(['unchecked']))
    expect(report.issues).toEqual([
      {
        id: 'robots-unclear',
        count: 1,
        items: [{ url: ROBOTS, evidence: problem }]
      }
    ])
    expect(report.coverage).toMatchObject({
      checked: 0,
      unchecked: SEO_CRAWLERS.length
    })
    expect(clockMs).toBeLessThan(35_000)
  })
})

describe('crawler report', () => {
  it('loads only the robots.txt parser, and covers every crawler in order', async () => {
    const { rows, packages } = await read(text('User-agent: *', 'Allow: /'))
    expect(rows.map(({ name }) => name)).toEqual(
      SEO_CRAWLERS.map(({ name }) => name)
    )
    expect(packages).toEqual(['@trybyte/robotstxt-parser@2.0.0'])
  })

  it('reports llms.txt only as a fact', async () => {
    const llms = `${SITE}/llms.txt`
    const found = await read(text(''), '/', {
      [llms]: { type: 'text/plain', body: '# Site' }
    })
    const page = await read(text(''), '/', { [llms]: html() })
    const missing = await read(text(''))
    expect(
      [found, page, missing].map(({ report }) => report.data.llms)
    ).toMatchObject([
      { status: 200, type: 'text/plain' },
      { status: 200, type: 'text/html; charset=utf-8' },
      { status: 404 }
    ])
    for (const { report } of [found, page, missing]) {
      expect(report.issues).toEqual([])
    }
  })

  it.each([
    ['404', 404, 'not-found'],
    ['500', 500, 'server-error'],
    ['403', 403, 'not-checked']
  ])('reports a starting page that answers %s', async (_label, status, id) => {
    const { report } = await read(text('User-agent: *'), '/', {
      [`${SITE}/`]: { status }
    })
    expect(report.issues).toEqual([
      { id, count: 1, items: [{ url: `${SITE}/`, evidence: `HTTP ${status}` }] }
    ])
  })

  it.each([
    [
      '300 agents sharing many rules',
      [
        ...Array.from({ length: 300 }, (_, index) => `User-agent: bot${index}`),
        'User-agent: *',
        ...Array.from({ length: 20_000 }, (_, index) => `Disallow: /${index}`)
      ]
    ],
    ['165,000 unusual line separators', ['\u2028'.repeat(165_000)]],
    [
      'wildcards just under the limit',
      [
        'User-agent: *',
        ...Array.from({ length: 90 }, () => `Disallow: /${'*a'.repeat(50)}b`)
      ]
    ]
  ])(
    'reads %s with one parse per policy and a match per crawler and address',
    async (_label, lines) => {
      const path = `/${'a'.repeat(400)}`
      const robotsText = lines.join('\n')
      const wildcards = robotsText.split('*').length - 1
      expect(wildcards * (SITE + path).length).toBeLessThanOrEqual(
        SEO_LIMITS.robotsMatchWork
      )
      const { modules, work } = countingParser()
      const { rows } = await read(text(...lines), path, {}, { modules })
      expect(work).toEqual({ compiles: 2, matches: MATCHES_FOR_TWO_ADDRESSES })
      expect(rowOf(rows).root.access).toBe('allowed')
    }
  )

  it.each([
    [0, false],
    [1, true]
  ])(
    'refuses wildcards times address length only past the limit, counting the agent line (%i over: %s)',
    async (over, refused) => {
      const addressLength = 400
      const path = `/${'a'.repeat(addressLength - SITE.length - 1)}`
      expect(SEO_LIMITS.robotsMatchWork % addressLength).toBe(0)
      const wildcards = SEO_LIMITS.robotsMatchWork / addressLength - 1 + over
      const lines = Array.from(
        { length: Math.ceil(wildcards / 50) },
        (_, index) =>
          `Disallow: /${'*a'.repeat(Math.min(50, wildcards - index * 50))}b`
      )
      const { report } = await read(text('User-agent: *', ...lines), path)
      const evidence = report.issues.flatMap(({ items }) =>
        items.map(item => item.evidence)
      )
      expect(evidence.includes('too many wildcards to check safely')).toBe(
        refused
      )
    }
  )

  it('says it could not check a file with too many wildcards for the path, and matches nothing', async () => {
    const { modules, work } = countingParser()
    const { rows, report } = await read(
      text(
        'User-agent: *',
        ...Array.from({ length: 2000 }, () => `Disallow: /${'*a'.repeat(50)}b`)
      ),
      `/${'a'.repeat(400)}`,
      {},
      { modules }
    )
    expect(work).toEqual({ compiles: 2, matches: 0 })
    expect(
      new Set(rows.flatMap(({ root, page }) => [root.access, page.access]))
    ).toEqual(new Set(['unchecked']))
    expect(report.issues).toMatchObject([
      {
        id: 'robots-unclear',
        items: [{ url: ROBOTS, evidence: 'too many wildcards to check safely' }]
      }
    ])
  })
})
