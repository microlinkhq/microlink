/* eslint-disable no-new-func */

import { createRequire } from 'node:module'
import {
  HTMLPARSER_VERSION,
  ROBOTS_PARSER_VERSION,
  SEO_AUDIT_FUNCTION_CODE,
  SEO_AUDIT_FUNCTION_MINIFIED_CODE
} from '../../src/recipes/index.js'

/** The audit suites run once per version of its code: see vitest.config.mjs. */
export const AUDIT_CODE =
  process.env.AUDIT_CODE === 'minified'
    ? SEO_AUDIT_FUNCTION_MINIFIED_CODE
    : SEO_AUDIT_FUNCTION_CODE

const nodeRequire = createRequire(import.meta.url)

class ForbiddenRequestError extends Error {
  name = 'ForbiddenRequestError'
}

export function html ({
  title = 'Page title',
  description = 'Page description',
  head = '',
  body = '<h1>Heading</h1>'
} = {}) {
  return [
    '<!doctype html><html lang="en"><head>',
    title == null ? '' : `<title>${title}</title>`,
    description == null
      ? ''
      : `<meta name="description" content="${description}">`,
    `${head}</head><body>${body}</body></html>`
  ].join('')
}

export function xml (body, headers = {}) {
  return { type: 'application/xml', body, headers }
}

export function urlset (...urls) {
  return xml(
    `<?xml version="1.0"?><urlset>${urls
      .map(url => `<url><loc>${url}</loc></url>`)
      .join('')}</urlset>`
  )
}

export function sitemapIndex (...urls) {
  return xml(
    `<sitemapindex>${urls
      .map(url => `<sitemap><loc>${url}</loc></sitemap>`)
      .join('')}</sitemapindex>`
  )
}

export function redirect (location, status = 301) {
  return { status, headers: { location } }
}

export function chunks (...pieces) {
  const encoder = new TextEncoder()
  const bytes = pieces.map(piece =>
    typeof piece === 'string' ? encoder.encode(piece) : piece
  )
  return new ReadableStream({
    start (controller) {
      for (const piece of bytes) controller.enqueue(piece)
      controller.close()
    }
  })
}

async function abortedBy (signal) {
  return await new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true
    })
  })
}

function sameSiteOrigins (start) {
  const bare = new URL(start).host.replace(/^www\./, '')
  return ['http:', 'https:'].flatMap(protocol =>
    [bare, `www.${bare}`].map(name => `${protocol}//${name}`)
  )
}

function responseFor (page) {
  const {
    status = 200,
    type = 'text/html; charset=utf-8',
    headers = {},
    body = ''
  } = typeof page === 'string' ? { body: page } : page
  const init = {
    status,
    headers: { ...(type == null ? {} : { 'content-type': type }), ...headers }
  }
  const isNullBody = status === 204 || status === 304
  const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body
  return new Response(isNullBody ? null : bytes, init)
}

export async function runSeoFunction (code, url, site, options = {}) {
  const {
    args = {},
    allowed = sameSiteOrigins(url),
    speed = 1,
    modules = {}
  } = options
  const requests = []
  const packages = []
  const forbidden = []
  let active = 0
  let maxConcurrent = 0

  const fakeFetch = async (input, init = {}) => {
    const target = new URL(input)
    requests.push(target.href)
    const isPlain =
      init.redirect === 'manual' &&
      init.signal != null &&
      init.headers === undefined &&
      init.method === undefined
    if (
      !isPlain ||
      !allowed.includes(target.origin) ||
      target.username !== ''
    ) {
      forbidden.push(target.href)
    }
    if (forbidden.length > 0) throw new TypeError('fetch failed')
    const signal = init.signal
    maxConcurrent = Math.max(maxConcurrent, ++active)
    try {
      await new Promise(resolve => setImmediate(resolve))
      signal.throwIfAborted()
      const entry = site[target.href] ?? { status: 404 }
      const page = typeof entry === 'function' ? entry() : entry
      if (typeof page !== 'string' && page.hangs === true) {
        return await abortedBy(signal)
      }
      return responseFor(page)
    } finally {
      active--
    }
  }

  const load = specifier => {
    packages.push(specifier)
    const known = {
      'node:crypto': 'node:crypto',
      [`htmlparser2@${HTMLPARSER_VERSION}`]: 'htmlparser2',
      [`@trybyte/robotstxt-parser@${ROBOTS_PARSER_VERSION}`]:
        '@trybyte/robotstxt-parser'
    }
    if (known[specifier] == null) {
      throw new Error(`Unexpected package: ${specifier}`)
    }
    return known[specifier]
  }
  const startedAt = performance.now()
  const elapsed = () => Math.round((performance.now() - startedAt) * speed)
  class FakeDate extends Date {
    static now = elapsed
  }
  const FakeAbortSignal = {
    timeout: ms => AbortSignal.timeout(Math.ceil(ms / speed))
  }

  const provide = (specifier, importPackage) => {
    const name = load(specifier)
    return modules[specifier] ?? importPackage(name)
  }

  const body = `return (${code.replaceAll(
    'await import(',
    'await loadModule('
  )})`
  const compiled = new Function(
    'require',
    'loadModule',
    'fetch',
    'Date',
    'AbortSignal',
    body
  )(
    specifier => provide(specifier, nodeRequire),
    specifier =>
      provide(specifier, async name => await import(/* @vite-ignore */ name)),
    fakeFetch,
    FakeDate,
    FakeAbortSignal
  )
  const result = await compiled({ url, ...args })
  if (forbidden.length > 0) {
    throw new ForbiddenRequestError(forbidden.join(', '))
  }
  return {
    value: JSON.parse(JSON.stringify(result)),
    requests,
    maxConcurrent,
    packages,
    clockMs: elapsed()
  }
}
