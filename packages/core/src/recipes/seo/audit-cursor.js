'use strict'

const { AUDIT_ARGS, LINKS_SOURCE, START_SOURCE } = require('./protocol')
const { SEO_LIMITS } = require('./limits')

const TEXT_HASH_LENGTH = 12

const sitemapArg = (href, origin) => {
  const url = URL.parse(href)
  if (url === null || url.origin !== origin) return href
  const path = url.href.slice(origin.length)
  return path.startsWith('//') ? href : path
}

const argsLength = args => new URLSearchParams(args).toString().length

const fitsRequest = (url, args) =>
  argsLength({ url, ...args }) + SEO_LIMITS.auditCodeInUrl <=
  SEO_LIMITS.requestUrlLength

/**
 * The function arguments of one audit call, and the sitemaps of the cursor
 * that do not fit in its request URL.
 */
const auditCall = (url, { cursor = {}, limit }) => {
  const { sitemaps = [], skip = 0, links = false } = cursor
  const { origin } = new URL(url)
  const base = {
    [AUDIT_ARGS.limit]: String(limit),
    ...(skip > 0 && { [AUDIT_ARGS.skip]: String(skip) }),
    ...(links && { [AUDIT_ARGS.links]: 'true' })
  }
  if (links || sitemaps.length === 0) return { args: base, waiting: [] }

  let args
  let sent = 0
  while (sent < Math.min(sitemaps.length, SEO_LIMITS.auditSitemapsPerCall)) {
    const list = sitemaps
      .slice(0, sent + 1)
      .map(href => sitemapArg(href, origin))
      .join(' ')
    const longer = { ...base, [AUDIT_ARGS.sitemaps]: list }
    if (!fitsRequest(url, longer)) break
    args = longer
    sent++
  }
  if (args === undefined) {
    throw new RangeError(`The sitemap address is too long: ${sitemaps[0]}`)
  }
  return { args, waiting: sitemaps.slice(sent) }
}

const INDEX_FORMAT = 'sitemapindex'

const toUrl = ({ url }) => url

const isUnfinished = ({ next, entries }) => next < entries

/**
 * Where the next call starts, or null when the audit is done. It carries the
 * sitemap indexes already read, so two that list each other cannot loop.
 */
const nextCursor = ({ sources, found, pages }, { cursor, waiting }) => {
  const indexes = [
    ...(cursor?.indexes ?? []),
    ...sources.filter(({ format }) => format === INDEX_FORMAT).map(toUrl)
  ]
  const read = new Set([...indexes, ...sources.map(toUrl)])
  const unread = [...found, ...waiting].filter(href => !read.has(href))
  const unfinished = sources.find(isUnfinished)
  const foundPages =
    cursor?.foundPages === true ||
    pages.some(({ source }) => source !== START_SOURCE)

  if (unfinished?.format === LINKS_SOURCE) {
    return { links: true, skip: unfinished.next, foundPages }
  }
  const sitemaps = [
    ...new Set([...(unfinished ? [unfinished.url] : []), ...unread])
  ]
  if (sitemaps.length > 0) {
    return {
      sitemaps,
      skip: unfinished?.next ?? 0,
      foundPages,
      ...(indexes.length > 0 && { indexes: [...new Set(indexes)] })
    }
  }
  const canFollowLinks = !foundPages && cursor?.links !== true
  return canFollowLinks ? { links: true, skip: 0, foundPages } : null
}

const toPage = ({ links, textHash, ...page }) => ({
  ...page,
  ...(textHash && { textHash: textHash.slice(0, TEXT_HASH_LENGTH) })
})

const toSitemap = ({ hash, at, ...source }) => source

/** `next` goes first, so a result cut to a size limit never loses it. */
const auditBatch = (result, call) => ({
  next: nextCursor(result, call),
  url: result.url,
  robots: result.robots,
  guessedSitemap: result.guessedSitemap,
  sitemaps: result.sources.map(toSitemap),
  pages: result.pages.map(toPage)
})

module.exports = { auditCall, auditBatch }
