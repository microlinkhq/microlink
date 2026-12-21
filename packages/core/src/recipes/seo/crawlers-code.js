'use strict'

const {
  composeFunction,
  FIND_FAILURE,
  READ_ROBOTS_FILE,
  READ_UTF8,
  REPORT,
  REQUESTS,
  ROBOTS_MISSING,
  SAME_SITE,
  SITE_OF
} = require('./code-pieces')
const { SEO_CRAWLERS } = require('./crawlers')
const { ROBOTS_PARSER_VERSION, SEO_LIMITS } = require('./limits')

const CRAWLERS = String.raw`
const { compileRobotsText } = await import('@trybyte/robotstxt-parser@${ROBOTS_PARSER_VERSION}')
const crawlers = '${SEO_CRAWLERS.map(({ name }) => name).join(' ')}'.split(' ')

const start = await load(url)
flagFailure(start.url, start)
const site = siteOf(start)
const [robots, llms] = await Promise.all([readRobots(site), load(new URL('/llms.txt', site).href)])
const wildcards = robots.text.split('*').length - 1
if (wildcards * url.length > ${
  SEO_LIMITS.robotsMatchWork
}) robots.problem ??= 'too many wildcards to check safely'
const failure = !isRobotsMissing(robots) && findFailure(robots)
if (failure) flag('robots-unclear', new URL('/robots.txt', site).href, failure.evidence)

const [google, rfc] = ['google', 'rfc9309'].map(policy => compileRobotsText(robots.text, { policy }))
const describe = ({ evidence: { kind, lineNumber, directive, pattern } }) =>
  kind === 'rule' ? 'line ' + lineNumber + ': ' + directive + ' ' + pattern : 'no matching rule'

const check = (name, address) => {
  if (failure) return { access: 'unchecked', rule: '' }
  const [first, second] = [google, rfc].map(robots => robots.forCrawler(name).match(address))
  if (first.allowed !== second.allowed) {
    const rule = 'Google: ' + describe(first) + '. RFC 9309: ' + describe(second)
    flag('robots-unclear', address, name + ': ' + rule)
    return { access: 'unclear', rule }
  }
  const rule = describe(second)
  if (!second.allowed) flag('crawler-blocked', address, name + ': ' + rule)
  return { access: second.allowed ? 'allowed' : 'blocked', rule }
}

const { pathname, search } = new URL(url)
const root = new URL('/', site).href
const entered = Object.assign(new URL(root), { pathname, search }).href
const rows = crawlers.map(name => {
  const page = check(name, entered)
  return { name, root: root === entered ? page : check(name, root), page }
})

const unchecked = failure ? crawlers.length : 0
const coverage = { found: crawlers.length, foundIsMinimum: false, checked: crawlers.length - unchecked, unchecked, notTried: 0, otherSite: 0 }
const describeFile = ({ status, problem, type }) => ({ status, problem, type })
return createReport('seocrawlers', site, coverage, { robots: describeFile(robots), llms: describeFile(llms), entered, rows })
`

const SEO_CRAWLERS_FUNCTION_CODE = composeFunction('{ url }', [
  SAME_SITE,
  SITE_OF,
  REQUESTS,
  FIND_FAILURE,
  REPORT,
  READ_UTF8,
  READ_ROBOTS_FILE,
  ROBOTS_MISSING,
  CRAWLERS
])

module.exports = { SEO_CRAWLERS_FUNCTION_CODE }
