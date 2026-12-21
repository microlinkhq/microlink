'use strict'

const {
  composeFunction,
  FIND_SITEMAPS,
  HTML_PARSER,
  LIMITED_PARSER,
  READ_CANONICALS,
  READ_NOINDEX,
  READ_PAGE,
  READ_ROBOTS_FILE,
  READ_SITEMAP,
  READ_TEXT,
  REQUESTS,
  SAME_SITE
} = require('./code-pieces')
const { AUDIT_LIMITS, SEO_LIMITS } = require('./limits')
const {
  AUDIT_ARGS,
  AUDIT_TOOL,
  LINKS_SOURCE,
  START_SOURCE
} = require('./protocol')

const SPACELESS =
  '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}'

const COLLECT_CONTENT = String.raw`
const OUTSIDE_MAIN = /^(title|nav|aside|footer)$/
const APP_ROOT = /^(root|app|__next|__nuxt|___gatsby)$/
const SPACELESS = /[${SPACELESS}]/gu
const countWords = text =>
  (text.match(SPACELESS) ?? []).length + (text.replace(SPACELESS, ' ').match(/[\p{L}\p{N}]+(['’-][\p{L}\p{N}]+)*/gu) ?? []).length

const collectContent = () => {
  const digest = createHash('sha256')
  const content = { words: 0, hasAppRoot: false, hasAllLinks: true, hrefs: new Set() }
  let outsideAt = 0
  let text = ' '
  let endsWithSpace = true
  let hrefsLength = 0

  const flush = () => {
    const normal = text.replace(/\s+/g, ' ').slice(endsWithSpace && /^\s/.test(text) ? 1 : 0)
    text = ''
    if (!normal) return
    endsWithSpace = normal.endsWith(' ')
    digest.update(normal)
    if (content.words < ${SEO_LIMITS.countedWords}) content.words += countWords(normal)
  }
  const add = value => {
    text += value
    if (text.length > ${SEO_LIMITS.textBuffer}) flush()
  }

  return {
    open (name, depth, { id, href }, isHidden) {
      if (isHidden) return
      if (APP_ROOT.test(id)) content.hasAppRoot = true
      if (OUTSIDE_MAIN.test(name)) outsideAt ||= depth
      add(' ')
      if (!/^(a|area)$/.test(name) || href === undefined || content.hrefs.has(href)) return
      hrefsLength += href.length
      const hasRoom = content.hrefs.size < ${SEO_LIMITS.pageLinks} && hrefsLength <= ${SEO_LIMITS.pageLinksLength}
      if (hasRoom) content.hrefs.add(href)
      else content.hasAllLinks = false
    },
    text (value, isHidden) {
      if (!isHidden && !outsideAt) add(value)
    },
    close (name, depth) {
      if (depth === outsideAt) outsideAt = 0
      add(' ')
    },
    finish () {
      flush()
      return { ...content, textHash: digest.digest('hex') }
    }
  }
}
`

const AUDIT = String.raw`
const pages = []
const sources = []
const urls = new Map()
const found = new Set(sitemaps.split(' ').filter(Boolean).map(href => URL.parse(href, url)?.href ?? href))
const isFirstCall = !sitemaps && !links
const firstSkip = Number(skip)
const maxPages = Math.min(Number(limit), ${SEO_LIMITS.auditPages})
let resultLength = 0
const isFull = () => resultLength > ${SEO_LIMITS.auditResultLength}

const urlId = href => {
  if (!urls.has(href)) {
    resultLength += href.length
    urls.set(href, urls.size)
  }
  return urls.get(href)
}

const readFacts = async (href, source) => {
  const collect = collectContent()
  const page = await readPage(href, collect)
  const { requested, url, status, redirects, hops, ms, problem } = page
  const result = { requested, url, status, redirects, ms, problem, source }
  if (redirects >= ${AUDIT_LIMITS.chainRedirects}) result.hops = hops
  if (problem || status < 200 || status > 299) return result

  const { hrefs, ...content } = collect.finish()
  const linked = new Set()
  for (const href of hrefs) {
    const target = URL.parse(href, page.base)
    if (!/^https?:$/.test(target?.protocol)) continue
    target.hash = ''
    if (target.href !== url) linked.add(target.href)
  }
  const [title = ''] = page.titles
  const [description = ''] = page.descriptions
  if (![title, description].every(isReadable)) return { ...result, problem: 'some text could not be decoded' }
  const shorten = text => text.slice(0, ${SEO_LIMITS.textLength})
  return {
    ...result,
    title: shorten(title),
    titleLength: [...title].length,
    description: shorten(description),
    descriptionLength: [...description].length,
    h1Count: page.h1Count,
    headings: page.headings,
    noindex: readNoindex(readRobotsRules(page)),
    robotsMeta: shorten(page.robots.map(({ rules }) => rules).join(', ')),
    xRobotsTag: shorten(page.robotsHeader),
    canonicals: canonicalsOf(page),
    imagesWithoutAlt: page.images.withoutAlt,
    ...content,
    linkCount: linked.size,
    links: [...linked].filter(href => isSameSite(new URL(href))).map(urlId)
  }
}

const addPages = async (hrefs, source) => {
  const results = await runAll(hrefs, async href => {
    const page = await readFacts(href, source)
    resultLength += JSON.stringify(page).length
    return page
  }, isFull)
  pages.push(...results)
  return results.length
}

const readSource = async (href, from, read) => {
  const taken = []
  const digest = createHash('sha256')
  let at
  const { entries, ...source } = await read(href, ({ index, loc, isIndex }) => {
    digest.update(loc + '\n')
    if (index === from) at = loc
    const room = isIndex ? ${SEO_LIMITS.auditChildren} : maxPages - pages.length
    if (index < from || taken.length >= room || isFull()) return
    const target = loc.length < ${SEO_LIMITS.urlLength} && URL.parse(loc)
    const isWeb = target && /^https?:$/.test(target.protocol)
    const kind = !isWeb ? 'invalid' : isSameSite(target) ? 'page' : 'otherSite'
    if (isIndex) resultLength += loc.length
    taken.push({ index, isIndex, kind, loc: kind === 'page' ? target.href.split('#')[0] : loc })
  })

  let next = from + taken.length
  const seen = new Set()
  const usable = taken.filter(({ kind, loc }) => kind === 'page' && !seen.has(loc) && seen.add(loc))
  if (usable[0]?.isIndex) {
    for (const { loc } of usable) found.add(loc)
  } else {
    const started = await addPages(usable.map(({ loc }) => loc), href)
    next = usable[started]?.index ?? next
  }
  const counts = { otherSite: 0, invalid: 0, page: 0 }
  for (const { index, kind } of taken) if (index < next) counts[kind]++
  const { otherSite, invalid } = counts
  sources.push({ ...source, entries, from, next, at, otherSite, invalid, hash: digest.digest('hex') })
}

const readStartLinks = async (href, onEntry) => {
  const { links = [], status, problem } = await readFacts(href, '${START_SOURCE}')
  const addresses = [...urls.keys()]
  links.forEach((id, index) => onEntry({ index, loc: addresses[id] }))
  const failure = problem ?? (status < 200 || status > 299 ? 'HTTP ' + status : undefined)
  return { url: href, format: '${LINKS_SOURCE}', entries: links.length, problem: failure }
}

let robots
let guessedSitemap
let site = url
if (isFirstCall) {
  await addPages([url.split('#')[0]], '${START_SOURCE}')
  const [start] = pages
  if (isSameSite(new URL(start.url))) site = start.url
  robots = await readRobots(start.problem ? url : site)
  const { listed, guess } = findSitemaps(robots)
  guessedSitemap = guess
  for (const href of guess ? [...listed, guess] : listed) found.add(href)
}

if (links) await readSource(url, firstSkip, readStartLinks)
const asked = found.size
for (const href of isFirstCall && !maxPages ? [] : found) {
  const isDone = isFull() || pages.length >= maxPages
  if (!canStart() || (sources.length && isDone) || (!isFirstCall && sources.length === asked)) break
  const from = sources.length ? 0 : firstSkip
  if (isSameSite(URL.parse(href))) await readSource(href, from, readSitemap)
  else sources.push({ url: href, problem: 'on another site', entries: 0, from, next: from, otherSite: 0, invalid: 0 })
}

const robotsFile = { status: robots?.status, problem: robots?.problem }
return { version: 1, tool: '${AUDIT_TOOL}', url: site, robots: robotsFile, guessedSitemap, pages, sources, found: [...found], urls: [...urls.keys()] }
`

const SEO_AUDIT_FUNCTION_CODE = composeFunction(
  `{ url, ${AUDIT_ARGS.sitemaps}: sitemaps = '', ${AUDIT_ARGS.skip}: skip = 0, ${AUDIT_ARGS.limit}: limit = ${SEO_LIMITS.auditPages}, ${AUDIT_ARGS.links}: links = '' }`,
  [
    `${HTML_PARSER}\nconst { createHash } = require('node:crypto')`,
    SAME_SITE,
    REQUESTS,
    READ_TEXT,
    LIMITED_PARSER,
    READ_PAGE,
    READ_CANONICALS,
    READ_NOINDEX,
    READ_ROBOTS_FILE,
    FIND_SITEMAPS,
    READ_SITEMAP,
    COLLECT_CONTENT,
    AUDIT
  ]
)

module.exports = { SEO_AUDIT_FUNCTION_CODE }
