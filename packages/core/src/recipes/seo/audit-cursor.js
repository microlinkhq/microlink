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

const sitemapsArg = sitemaps => ({ [AUDIT_ARGS.sitemaps]: sitemaps.join(' ') })

const LONGEST_ARGS = {
  [AUDIT_ARGS.limit]: String(SEO_LIMITS.auditPages),
  [AUDIT_ARGS.skip]: String(SEO_LIMITS.sitemapEntries)
}

/** Only a first call can read no pages: it lists the sitemaps. */
const pagesPerCall = (limit, isNextCall) =>
  Math.max(
    isNextCall ? 1 : 0,
    Math.min(Math.ceil(limit), SEO_LIMITS.auditPages)
  )

const fitsAlone = (url, sitemap) =>
  fitsRequest(url, { ...LONGEST_ARGS, ...sitemapsArg([sitemap]) })

/**
 * The function arguments of one audit call, and the sitemaps of the cursor left
 * for later. A call can only skip entries of its first sitemap, so a later one
 * that was half read waits for its turn.
 */
const auditCall = (url, { cursor = {}, limit }) => {
  const { skips = {}, links = false } = cursor
  const { origin } = new URL(url)
  const sitemaps = (cursor.sitemaps ?? []).map(href => sitemapArg(href, origin))
  const skip = links ? cursor.skip : skips[sitemaps[0]]
  const base = {
    [AUDIT_ARGS.limit]: String(
      pagesPerCall(limit, sitemaps.length > 0 || links)
    ),
    ...(skip > 0 && { [AUDIT_ARGS.skip]: String(skip) }),
    ...(links && { [AUDIT_ARGS.links]: 'true' })
  }
  if (sitemaps.length === 0) return { args: base, waiting: [] }

  let sent = 1
  while (
    sent < Math.min(sitemaps.length, SEO_LIMITS.auditSitemapsPerCall) &&
    !Object.hasOwn(skips, sitemaps[sent]) &&
    fitsRequest(url, { ...base, ...sitemapsArg(sitemaps.slice(0, sent + 1)) })
  ) {
    sent++
  }
  const args = { ...base, ...sitemapsArg(sitemaps.slice(0, sent)) }
  if (!fitsRequest(url, args)) {
    throw new RangeError(`The sitemap address is too long: ${sitemaps[0]}`)
  }
  return { args, waiting: sitemaps.slice(sent) }
}

const isUnfinished = ({ next, entries }) => next < entries

/**
 * Where the next call starts, or null when the audit is done. It carries the
 * sitemaps already read: indexes can list each other, or one read before.
 */
const nextCursor = ({ sources, found, pages }, { url, cursor, waiting }) => {
  const { origin } = new URL(url)
  const toArg = href => sitemapArg(href, origin)
  const foundPages =
    cursor?.foundPages === true ||
    pages.some(({ source }) => source !== START_SOURCE)

  const [first] = sources
  if (first?.format === LINKS_SOURCE) {
    return {
      next: isUnfinished(first)
        ? { links: true, skip: first.next, foundPages }
        : null,
      skippedSitemaps: []
    }
  }

  const unfinished = sources
    .filter(isUnfinished)
    .map(({ url, next }) => [toArg(url), next])
    .reverse()
  const pending = new Map(unfinished)
  const done = new Set([
    ...(cursor?.done ?? []),
    ...sources.map(({ url }) => toArg(url)).filter(href => !pending.has(href))
  ])
  const unread = [...new Set([...waiting, ...found.map(toArg)])].filter(
    href => !done.has(href) && !pending.has(href)
  )
  const [current, ...later] = pending.keys()
  const sitemaps = [current, ...unread, ...later].filter(
    href => href !== undefined && fitsAlone(url, href)
  )
  const skippedSitemaps = [...pending.keys(), ...unread].filter(
    href => !fitsAlone(url, href)
  )
  const known = { ...cursor?.skips, ...Object.fromEntries(unfinished) }
  const skips = Object.fromEntries(
    Object.entries(known).filter(
      ([href, skip]) => skip > 0 && sitemaps.includes(href)
    )
  )

  if (sitemaps.length > 0) {
    return {
      next: { sitemaps, skips, done: [...done], foundPages },
      skippedSitemaps
    }
  }
  return {
    next: foundPages ? null : { links: true, skip: 0, foundPages },
    skippedSitemaps
  }
}

const toPage = ({ links, textHash, ...page }) => ({
  ...page,
  ...(textHash && { textHash: textHash.slice(0, TEXT_HASH_LENGTH) })
})

const toSitemap = ({ hash, at, ...source }) => source

/** `next` goes first, so a result cut to a size limit never loses it. */
const auditBatch = (result, call) => {
  const { next, skippedSitemaps } = nextCursor(result, call)
  return {
    next,
    ...(!call.cursor && {
      url: result.url,
      robots: result.robots,
      guessedSitemap: result.guessedSitemap
    }),
    sitemaps: result.sources.map(toSitemap),
    ...(skippedSitemaps.length > 0 && { skippedSitemaps }),
    pages: result.pages.map(toPage)
  }
}

module.exports = { auditCall, auditBatch }
