'use strict'

const {
  composeFunction,
  FIND_FAILURE,
  FIND_SITEMAPS,
  HTML_PARSER,
  LIMITED_PARSER,
  READ_ROBOTS_FILE,
  READ_SITEMAP,
  READ_TEXT,
  REPORT,
  REQUESTS,
  ROBOTS_MISSING,
  SAME_SITE,
  SITE_OF
} = require('./code-pieces')
const { SEO_LIMITS } = require('./limits')

const SITEMAP = String.raw`
const W3C_DATE = /^\d{4}(-\d\d(-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d))?)?)?$/
const isDate = text => {
  if (!W3C_DATE.test(text) || Number.isNaN(Date.parse(text))) return false
  const day = text.slice(0, 10)
  return new Date(day).toISOString().startsWith(day)
}

const start = await load(url)
flagFailure(start.url, start)
const site = siteOf(start)
const robots = await readRobots(site)
const robotsFailure = !isRobotsMissing(robots) && findFailure(robots)
if (robotsFailure) flag('robots-unclear', new URL('/robots.txt', site).href, robotsFailure.evidence)

const { listed, guess } = findSitemaps(robots)
const parents = new Map(listed.map(href => [href, 'robots.txt']))
if (guess) parents.set(guess, 'usual address')
const pages = []
const sitemaps = []
let pageCount = 0
let otherSitePages = 0

const readEntry = (href, { loc, lastmod, isIndex }) => {
  const isLong = loc.length >= ${SEO_LIMITS.urlLength}
  const target = isLong ? undefined : URL.parse(loc)
  if (!/^https?:$/.test(target?.protocol)) {
    flag('sitemap-invalid', loc || href, isLong ? 'address too long' : 'not a full web address')
    return
  }
  if (lastmod && !isDate(lastmod)) flag('sitemap-invalid', loc, 'invalid lastmod: ' + lastmod.slice(0, 50))
  const address = target.href.split('#')[0]
  if (!isIndex) {
    if (!isSameSite(target)) otherSitePages++
    else if (++pageCount <= ${
      SEO_LIMITS.listedItems
    }) pages.push([address, lastmod.slice(0, 50), href])
  } else if (!parents.has(address) && parents.size < ${
    SEO_LIMITS.sitemapEntries
  }) {
    parents.set(address, href)
  }
}

let checked = 0
let unchecked = 0
let otherSite = 0
for (const [href, parent] of parents) {
  if (!isSameSite(URL.parse(href))) {
    otherSite++
    if (sitemaps.length < ${
      SEO_LIMITS.listedItems
    }) sitemaps.push({ url: href, parent, format: '', entries: 0, problem: 'on another site' })
    continue
  }
  if (checked + unchecked === ${
    SEO_LIMITS.sitemapFiles
  } || !canStart()) continue
  const { format, entries, status, problem = '' } = await readSitemap(href, entry => readEntry(href, entry))
  if (href === guess && (status === 404 || status === 410)) {
    parents.delete(href)
    continue
  }
  sitemaps.push({ url: href, parent, format, entries, problem })
  if (problem) unchecked++
  else checked++
  if (problem) flag('sitemap-not-read', href, problem)
  if (entries > ${
    SEO_LIMITS.sitemapEntries
  }) flag('sitemap-invalid', href, entries + ' entries, and the limit is ${SEO_LIMITS.sitemapEntries.toLocaleString(
  'en-US'
)}')
}

const found = parents.size
const notTried = found - checked - unchecked - otherSite
const foundIsMinimum = Boolean(robotsFailure || unchecked || notTried || otherSite || !checked)
return createReport('seositemap', site, { found, foundIsMinimum, checked, unchecked, notTried, otherSite }, {
  pageCount,
  otherSitePages,
  pages,
  sitemaps
})
`

const SEO_SITEMAP_FUNCTION_CODE = composeFunction('{ url }', [
  HTML_PARSER,
  SAME_SITE,
  SITE_OF,
  REQUESTS,
  FIND_FAILURE,
  REPORT,
  READ_TEXT,
  LIMITED_PARSER,
  READ_ROBOTS_FILE,
  ROBOTS_MISSING,
  FIND_SITEMAPS,
  READ_SITEMAP,
  SITEMAP
])

module.exports = { SEO_SITEMAP_FUNCTION_CODE }
