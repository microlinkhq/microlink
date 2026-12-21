'use strict'

const {
  composeFunction,
  FIND_FAILURE,
  HTML_PARSER,
  LIMITED_PARSER,
  READ_LINKS,
  READ_PAGE,
  READ_TEXT,
  REPORT,
  REQUESTS,
  SAME_SITE,
  SITE_OF
} = require('./code-pieces')
const { SEO_LIMITS } = require('./limits')

const LINKS = String.raw`
const { page: start, links, isLimited } = await readLinks(url)
const failure = flagFailure(url, start)
const targets = failure ? [] : links.map(href => ({ href, target: URL.parse(href) }))
const isWeb = ({ target }) => /^https?:$/.test(target?.protocol)
const sameSite = targets.filter(({ target }) => isSameSite(target)).map(({ href }) => href)
const otherSite = targets.filter(isWeb).length - sameSite.length

const queue = sameSite.slice(0, ${SEO_LIMITS.checkedLinks})
const results = await runAll(queue, async href => ({ requested: href, ...await load(href) }))

let unchecked = 0
for (const result of results) {
  const problem = flagFailure(result.requested, result)
  if (problem?.id === 'not-checked') unchecked++
}

const found = sameSite.length + otherSite
const site = siteOf(start)
return createReport('seolinks', site, {
  found,
  foundIsMinimum: Boolean(failure) || isLimited,
  checked: results.length - unchecked,
  unchecked,
  notTried: sameSite.length - results.length,
  otherSite
}, {
  unsupported: targets.length - found,
  links: results.map(({ requested, url: finalUrl, status, problem }) => ({ url: requested, finalUrl, status, problem }))
})
`

const SEO_LINKS_FUNCTION_CODE = composeFunction('{ url }', [
  HTML_PARSER,
  SAME_SITE,
  SITE_OF,
  REQUESTS,
  FIND_FAILURE,
  REPORT,
  READ_TEXT,
  LIMITED_PARSER,
  READ_PAGE,
  READ_LINKS,
  LINKS
])

module.exports = { SEO_LINKS_FUNCTION_CODE }
