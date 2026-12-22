'use strict'

const HTMLPARSER_VERSION = '12.0.0'
const ROBOTS_PARSER_VERSION = '2.0.0'

const SEO_LIMITS = {
  runMs: 30_000,
  requestMs: 10_000,
  concurrency: 10,
  /** How many redirects Google says its crawlers follow. */
  redirects: 10,
  pageBytes: 5_000_000,
  /** The size limit in the sitemaps.org protocol. */
  sitemapBytes: 52_428_800,
  sitemapEntries: 50_000,
  /** The length limit in the sitemaps.org protocol. */
  urlLength: 2048,
  /** RFC 9309 asks for at least 500 KiB, and Google reads no more. */
  robotsBytes: 512_000,
  robotsMatchWork: 2_000_000,
  depth: 500,
  attributes: 500,
  charsWithoutParserEvent: 1_000_000,
  parserChunk: 65_536,
  textLength: 300,
  valuesPerTag: 5,
  jsonLdTypes: 50,
  robotsTags: 50,
  headings: 500,
  sniffBytes: 1024,
  links: 5000,
  checkedLinks: 500,
  sitemapFiles: 100,
  issueItems: 200,
  listedItems: 500,
  jsonLdLength: 500_000,
  pageLinks: 1000,
  pageLinksLength: 50_000,
  textBuffer: 8192,
  countedWords: 1000,
  auditPages: 1000,
  auditChildren: 1000,
  auditSitemapsPerCall: 50,
  /** Pages in progress can add about 800 KB after this, and a Vercel response holds 4.5 MB. */
  auditResultLength: 2_000_000,
  /** The API answers 414 from about 8200 characters; the rest is for other options. */
  requestUrlLength: 8000,
  /** The minified Site Audit code as the SDK puts it in the URL, gzip compressed. */
  auditCodeInUrl: 6700
}

const AUDIT_LIMITS = {
  chainRedirects: 2
}

module.exports = {
  HTMLPARSER_VERSION,
  ROBOTS_PARSER_VERSION,
  SEO_LIMITS,
  AUDIT_LIMITS
}
