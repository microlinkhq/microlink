'use strict'

const { HTMLPARSER_VERSION, SEO_LIMITS } = require('./limits')
const { REDIRECT_LOOP } = require('./protocol')

function indent (code) {
  return code
    .trim()
    .split('\n')
    .map(line => (line === '' ? line : `  ${line}`))
    .join('\n')
}

function composeFunction (args, pieces) {
  return `async (${args}) => {\n${pieces.map(indent).join('\n\n')}\n}`
}

const HTML_PARSER = `const { Parser } = require('htmlparser2@${HTMLPARSER_VERSION}')`

const SAME_SITE = String.raw`
const bareHost = ({ host }) => host.replace(/^www\./, '')
const isSameSite = target =>
  /^https?:$/.test(target?.protocol) && !target.username && !target.password && bareHost(target) === bareHost(new URL(url))
`

const SITE_OF = String.raw`
const siteOf = page => isSameSite(new URL(page.url)) ? page.url : url
`

const REQUESTS = String.raw`
const deadline = Date.now() + ${SEO_LIMITS.runMs}
const canStart = () => Date.now() < deadline - ${SEO_LIMITS.requestMs}

const load = async (href, read) => {
  const result = { url: href, redirects: 0, hops: [] }
  try {
    const signal = AbortSignal.timeout(Math.max(1, Math.min(${SEO_LIMITS.requestMs}, deadline - Date.now())))
    while (result.redirects <= ${SEO_LIMITS.redirects}) {
      const target = URL.parse(result.url)
      if (!isSameSite(target)) return { ...result, problem: result.redirects ? 'redirects to another site' : 'this address cannot be requested' }
      target.hash = ''
      result.url = target.href
      if (result.hops.includes(result.url)) return { ...result, problem: '${REDIRECT_LOOP}' }
      result.hops.push(result.url)
      const startedAt = Date.now()
      const response = await fetch(target, { redirect: 'manual', signal })
      const { status, headers, body } = response
      result.status = status
      result.ms = Date.now() - startedAt
      result.type = headers.get('content-type')?.slice(0, ${SEO_LIMITS.textLength})
      const location = status > 299 && status < 400 && headers.get('location')
      if (!location && status > 199 && status < 300 && read) result.problem = await read(response)
      body?.cancel().catch(() => {})
      if (!location) return result
      const next = URL.parse(location, target)
      if (!next) return { ...result, problem: 'redirect address is not valid' }
      result.url = next.href
      result.redirects++
    }
    return { ...result, problem: 'too many redirects' }
  } catch (error) {
    return { ...result, problem: error?.name === 'TimeoutError' ? 'timed out' : String(error?.message ?? error).slice(0, ${SEO_LIMITS.textLength}) }
  }
}

const runAll = async (items, work, isFull = () => false) => {
  const results = []
  let next = 0
  const worker = async () => {
    while (next < items.length && canStart() && !isFull()) {
      const index = next++
      results[index] = await work(items[index])
    }
  }
  await Promise.all(Array.from({ length: ${SEO_LIMITS.concurrency} }, worker))
  return results
}
`

const FIND_FAILURE = String.raw`
const findFailure = ({ status, problem }) => {
  if (status === 404 || status === 410) return { id: 'not-found', evidence: 'HTTP ' + status }
  if (status > 499) return { id: 'server-error', evidence: 'HTTP ' + status }
  if (problem) return { id: 'not-checked', evidence: problem }
  if (status < 200 || status > 299) return { id: 'not-checked', evidence: 'HTTP ' + status }
}
`

const REPORT = String.raw`
const issues = new Map()
const flag = (id, address, evidence) => {
  const issue = issues.get(id) ?? { id, count: 0, items: [] }
  issue.count++
  if (issue.items.length < ${SEO_LIMITS.issueItems}) {
    issue.items.push({ url: address.slice(0, ${SEO_LIMITS.urlLength}), evidence: evidence.slice(0, ${SEO_LIMITS.textLength}) })
  }
  issues.set(id, issue)
}
const flagFailure = (address, result) => {
  const failure = findFailure(result)
  if (failure) flag(failure.id, address, failure.evidence)
  return failure
}
const setCount = (id, count) => {
  issues.get(id).count = count
}
const createReport = (tool, site, coverage, data) =>
  ({ version: 1, tool, url: site, coverage, issues: [...issues.values()], data })
`

/** robots.txt is always UTF-8 (RFC 9309), so it needs no encoding checks. */
const READ_UTF8 = String.raw`
const readText = async ({ body }, maxBytes, onText) => {
  const decoder = new TextDecoder()
  let bytes = 0
  for await (const chunk of body ?? []) {
    bytes += chunk.length
    if (bytes > maxBytes) throw Error('too large')
    onText(decoder.decode(chunk, { stream: true }))
  }
  onText(decoder.decode())
}
`

const READ_TEXT = String.raw`
const ensure = (isWithinLimit, problem) => {
  if (!isWithinLimit) throw Error(problem)
}

const createDecoder = (type, start) => {
  const text = start.toString('latin1').slice(0, ${SEO_LIMITS.sniffBytes}).replace(/<!--[^]*?-->/g, '')
  const marks = { '\xEF\xBB\xBF': 'utf-8', '\xFE\xFF': 'utf-16be', '\xFF\xFE': 'utf-16le' }
  const mark = Object.keys(marks).find(bytes => text.startsWith(bytes))
  const header = /charset\s*=\s*["']?([\w-]+)/i.exec(type)
  const tag = /<meta\s[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(text) ?? /^<\?xml\s[^>]*encoding\s*=\s*["']([\w-]+)/i.exec(text)
  for (const label of [marks[mark], header?.[1], tag?.[1]]) {
    try {
      if (label) return new TextDecoder(label)
    } catch {}
  }
  return new TextDecoder()
}

const readText = async ({ headers, body }, maxBytes, onText) => {
  if (!body) return
  const [copy, rest] = body.tee()
  let start = Buffer.alloc(0)
  const reader = copy.getReader()
  while (start.length < ${SEO_LIMITS.sniffBytes}) {
    const { done, value } = await reader.read()
    if (done) break
    start = Buffer.concat([start, value])
  }
  reader.cancel().catch(() => {})
  const isGzip = start[0] === 0x1f && start[1] === 0x8b
  const decoder = createDecoder(headers.get('content-type'), start)
  let bytes = 0
  for await (const chunk of isGzip ? rest.pipeThrough(new DecompressionStream('gzip')) : rest) {
    bytes += chunk.length
    ensure(bytes <= maxBytes, 'too large')
    onText(decoder.decode(chunk, { stream: true }))
  }
  onText(decoder.decode())
}
`

const LIMITED_PARSER = String.raw`
const createParser = (on, options) => {
  let depth = 0
  let attributes = 0
  let quiet = 0
  const parser = new Parser({
    onattribute () {
      quiet = 0
      ensure(++attributes <= ${SEO_LIMITS.attributes}, 'too many attributes')
    },
    onopentagname () {
      quiet = attributes = 0
      ensure(++depth <= ${SEO_LIMITS.depth}, 'nested too deeply')
    },
    onopentag: (name, attribs) => on.open?.(name, depth, attribs),
    ontext (text) {
      quiet = 0
      on.text?.(text, depth)
    },
    onclosetag (name) {
      quiet = 0
      on.close?.(name, depth--)
    }
  }, options)
  return {
    write (text) {
      for (let start = 0; start < text.length; start += ${SEO_LIMITS.parserChunk}) {
        const piece = text.slice(start, start + ${SEO_LIMITS.parserChunk})
        quiet += piece.length
        ensure(quiet <= ${SEO_LIMITS.charsWithoutParserEvent}, 'has a tag that is too long')
        parser.write(piece)
      }
    },
    end: () => parser.end()
  }
}
`

const READ_PAGE = String.raw`
const HEAD_TAGS = /^(html|head|base|link|meta|title|style|script|noscript|template)$/
const HIDDEN_TAGS = /^(template|svg|math|script|style|noscript|iframe)$/
const ROBOTS_NAMES = /^(robots|googlebot|bingbot)$/i
const clean = (text = '') => text.replace(/\s+/g, ' ').trim()

const readPage = async (href, collect = {}) => {
  const page = { titles: [], descriptions: [], h1: [], h1Count: 0, headings: '', canonicals: [], robots: [], images: { total: 0, withoutAlt: 0, emptyAlt: 0, missing: [] } }
  const keep = (list, value) => list.length < ${SEO_LIMITS.valuesPerTag} && list.push(value.slice(0, ${SEO_LIMITS.urlLength}))
  let base
  let isHead = true
  let hiddenAt = 0
  let figures = 0
  let capture

  const parser = createParser({
    open (name, depth, attribs) {
      if (!HEAD_TAGS.test(name)) isHead = false
      collect.open?.(name, depth, attribs, hiddenAt > 0)
      if (hiddenAt) return
      if (HIDDEN_TAGS.test(name)) {
        hiddenAt = depth
        return
      }
      if (name === 'title' || name === 'h1') capture ??= { name, depth, text: '' }
      if (/^h[1-6]$/.test(name) && page.headings.length < ${SEO_LIMITS.headings}) page.headings += name[1]
      if (name === 'figure') figures++
      if (name === 'img') {
        const { alt, title = '', src = '' } = attribs
        if (capture) capture.text += alt ?? ''
        page.images.total++
        if (alt?.trim() === '') page.images.emptyAlt++
        if (alt === undefined && !title.trim() && !figures) {
          page.images.withoutAlt++
          if (page.images.missing.length < ${SEO_LIMITS.issueItems}) page.images.missing.push(src.slice(0, ${SEO_LIMITS.urlLength}))
        }
      }
      if (name === 'base' && attribs.href) base ??= attribs.href
      const metaName = name === 'meta' && clean(attribs.name)
      if (/^description$/i.test(metaName)) keep(page.descriptions, clean(attribs.content))
      const isRobots = ROBOTS_NAMES.test(metaName) && page.robots.length < ${SEO_LIMITS.robotsTags}
      if (isRobots) page.robots.push({ from: 'meta', crawler: metaName.toLowerCase(), rules: clean(attribs.content).slice(0, ${SEO_LIMITS.urlLength}) })
      const isCanonical = name === 'link' && isHead && /(^|\s)canonical(\s|$)/i.test(attribs.rel)
      if (isCanonical && attribs.href && attribs.href.length <= ${SEO_LIMITS.urlLength}) keep(page.canonicals, attribs.href.trim())
    },
    text (text) {
      collect.text?.(text, hiddenAt > 0)
      if (hiddenAt) return
      if (!capture && text.trim()) isHead = false
      if (capture && capture.text.length < ${SEO_LIMITS.urlLength}) capture.text = (capture.text + text).replace(/\s+/g, ' ').trimStart()
    },
    close (name, depth) {
      collect.close?.(name, depth)
      if (depth === hiddenAt) hiddenAt = 0
      else if (name === 'figure' && !hiddenAt) figures--
      if (depth !== capture?.depth) return
      const text = clean(capture.text)
      if (name === 'title') keep(page.titles, text)
      else if (text) {
        page.h1Count++
        keep(page.h1, text)
      }
      capture = undefined
    }
  })

  const result = await load(href, async response => {
    const { headers } = response
    if (!/html/i.test(headers.get('content-type') ?? 'html')) return 'not HTML'
    page.robotsHeader = headers.get('x-robots-tag') ?? ''
    page.linkHeader = headers.get('link') ?? ''
    await readText(response, ${SEO_LIMITS.pageBytes}, text => parser.write(text))
    parser.end()
  })
  base = URL.parse(base, result.url)?.href ?? result.url
  return { requested: href, ...result, ...page, base }
}
`

const READ_CANONICALS = String.raw`
const canonicalsOf = page => {
  const fromHeader = [...page.linkHeader.matchAll(/<([^<>]*)>([^<>]*)/g)]
    .filter(([, , params]) => /;\s*rel\s*=\s*"?[^"]*\bcanonical\b/i.test(params))
    .map(([, href]) => URL.parse(href, page.url))
  const fromHtml = page.canonicals.map(href => URL.parse(href, page.base))
  return [...new Set([...fromHtml, ...fromHeader].filter(Boolean).map(target => {
    target.hash = ''
    return target.href
  }))]
}

const isReadable = text => !text.includes('\uFFFD')
`

const READ_NOINDEX = String.raw`
const readRobotsHeader = header => {
  const rules = []
  let crawler = 'all crawlers'
  for (const part of header.split(',')) {
    const [, name, rule] = /^\s*([\w-]+)\s*:(.*)$/.exec(part) ?? []
    const isCrawler = name && !/^(max-|unavailable_after)/i.test(name)
    if (isCrawler) rules.push({ from: 'header', crawler: name.toLowerCase(), rules: clean(rule) })
    else if (part.trim()) rules.push({ from: 'header', crawler, rules: clean(part) })
    if (isCrawler) crawler = 'unclear'
  }
  return rules
}

const noindexIn = ({ crawler, rules }) => {
  const names = rules.toLowerCase().split(',').map(rule => rule.trim())
  if (names.includes('noindex') || names.includes('none')) return crawler === 'unclear' ? 'unclear' : 'yes'
  return names.some(rule => !rule.includes(':') && /(^|\s)(noindex|none)(\s|$)/.test(rule)) ? 'unclear' : 'no'
}

const readRobotsRules = page => [...page.robots, ...readRobotsHeader(page.robotsHeader)]

const readNoindex = rules => {
  const answers = rules.map(noindexIn)
  return answers.includes('yes') ? 'yes' : answers.includes('unclear') ? 'unclear' : 'no'
}
`

const READ_SIGNALS = String.raw`
const describeRules = rules => rules.map(({ from, crawler, rules }) => from + ' (' + crawler + '): ' + rules)

const readSignals = page => {
  const rules = readRobotsRules(page)
  const noindexRules = describeRules(rules.filter(rule => noindexIn(rule) !== 'no')).join('; ')
  return { noindex: readNoindex(rules), noindexRules: noindexRules.slice(0, ${SEO_LIMITS.textLength}), canonicals: canonicalsOf(page) }
}
`

const READ_ROBOTS_FILE = String.raw`
const readRobots = async start => {
  let text = ''
  const read = response => readText(response, ${SEO_LIMITS.robotsBytes}, chunk => { text += chunk })
  const file = await load(new URL('/robots.txt', start).href, read)
  return { ...file, text }
}
`

const ROBOTS_MISSING = String.raw`
const isRobotsMissing = ({ status }) => status > 399 && status < 500 && status !== 429
`

const FIND_SITEMAPS = String.raw`
const findSitemaps = robots => {
  const listed = robots.text.split(/\r\n?|\n/)
    .map(line => /^\s*sitemap\s*:\s*([^\s#]+)/i.exec(line)?.[1])
    .filter(Boolean)
    .map(href => URL.parse(href, robots.url)?.href ?? href)
  const isUsable = listed.some(href => isSameSite(URL.parse(href)))
  return { listed, guess: isUsable ? undefined : new URL('/sitemap.xml', robots.hops.at(-1) ?? robots.url).href }
}
`

const READ_SITEMAP = String.raw`
const ENTRY_TAGS = { urlset: 'url', sitemapindex: 'sitemap' }

const readSitemap = async (href, onEntry) => {
  const sitemap = { url: href, format: '', entries: 0 }
  let prefix = ''
  let entry = {}
  let field = ''
  let isClosed = false
  let pending = ''
  const add = (loc, lastmod = '') => {
    const isIndex = sitemap.format === 'sitemapindex'
    onEntry({ index: sitemap.entries++, loc: loc.trim(), lastmod: lastmod.trim(), isIndex })
  }

  const parser = createParser({
    open (name, depth) {
      if (depth === 1) {
        sitemap.format = name.split(':').pop()
        prefix = name.slice(0, -sitemap.format.length)
        ensure(ENTRY_TAGS[sitemap.format], 'not a sitemap: its first tag is ' + name.slice(0, 50))
      }
      if (depth === 2) entry = { loc: '', lastmod: '' }
      field = depth === 3 && name.startsWith(prefix) ? name.slice(prefix.length) : ''
    },
    text (text, depth) {
      const isField = depth === 3 && Object.hasOwn(entry, field)
      if (isField && entry[field].length <= ${SEO_LIMITS.urlLength}) entry[field] = (entry[field] + text).trimStart()
    },
    close (name, depth) {
      if (depth === 1) isClosed = true
      if (depth === 2 && name === prefix + ENTRY_TAGS[sitemap.format]) add(entry.loc, entry.lastmod)
      field = ''
    }
  }, { xmlMode: true })

  const readLines = text => {
    const lines = (pending + text).split(/\r\n?|\n/)
    pending = lines.pop().slice(0, ${SEO_LIMITS.urlLength} * 2)
    for (const line of lines.filter(line => line.trim())) add(line)
  }

  const read = text => {
    if (!sitemap.format) {
      pending += text
      if (!pending.trim()) {
        pending = ''
        return
      }
      const isXml = pending.trimStart().startsWith('<')
      ensure(isXml || /^\s*https?:/i.test(pending), 'not a sitemap')
      sitemap.format = isXml ? 'xml' : 'text'
      text = pending
      pending = ''
    }
    if (sitemap.format === 'text') readLines(text)
    else parser.write(text)
  }

  const { url, status, problem } = await load(href, response => readText(response, ${SEO_LIMITS.sitemapBytes}, read))
  const isRead = status > 199 && status < 300 && !problem
  if (isRead && sitemap.format === 'text' && pending.trim()) add(pending)
  const isWhole = sitemap.format === 'text' || isClosed
  const missing = !sitemap.format ? 'empty' : isWhole ? undefined : 'cut off before its end'
  return { ...sitemap, finalUrl: url, status, problem: problem ?? (isRead ? missing : 'HTTP ' + status) }
}
`

const READ_LINKS = String.raw`
const readLinks = async href => {
  const hrefs = new Set()
  let isLimited = false
  const page = await readPage(href, {
    open (name, depth, { href: link }, isHidden) {
      if (isHidden || !/^(a|area)$/.test(name) || link === undefined) return
      const address = link.trim().slice(0, ${SEO_LIMITS.urlLength})
      if (hrefs.size < ${SEO_LIMITS.links}) hrefs.add(address)
      else if (!hrefs.has(address)) isLimited = true
    }
  })
  const links = [...hrefs].map(link => URL.parse(link, page.base)?.href.split('#')[0] ?? link)
  return { page, links: [...new Set(links)], isLimited }
}
`

module.exports = {
  composeFunction,
  HTML_PARSER,
  SAME_SITE,
  SITE_OF,
  REQUESTS,
  FIND_FAILURE,
  REPORT,
  READ_UTF8,
  READ_TEXT,
  LIMITED_PARSER,
  READ_PAGE,
  READ_CANONICALS,
  READ_NOINDEX,
  READ_SIGNALS,
  READ_ROBOTS_FILE,
  ROBOTS_MISSING,
  FIND_SITEMAPS,
  READ_SITEMAP,
  READ_LINKS
}
