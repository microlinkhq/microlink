import http from 'http'

export const SITE = 'https://shop.com'

export const MAX_PAGES_PER_ANSWER = 50_000

const DEFAULT_LIMIT = 10_000

const ERROR_STATUS = 400

const QUEUED_STATUS = 202

const FORCE_WITH_DETACH = {
  status: 'fail',
  code: 'EINVALQUERY',
  message: 'The `detach` query parameter cannot be combined with `force`.'
}

const urlOf = index => `${SITE}/p/${String(index).padStart(6, '0')}`

export const createSite = size =>
  Array.from({ length: size }, (_, index) => ({
    url: urlOf(index),
    lastmod: index % 2 ? null : '2026-12-01'
  }))

const encode = after => Buffer.from(JSON.stringify({ after })).toString('base64url')

const decode = cursor => JSON.parse(Buffer.from(cursor, 'base64url')).after

const answerPart = ({ pages, params, answerSize, errors, source }) => {
  const limit = Number(params.get('sitemap.limit') ?? DEFAULT_LIMIT)
  const isValidLimit =
    Number.isInteger(limit) && limit >= 1 && limit <= MAX_PAGES_PER_ANSWER
  if (!isValidLimit) {
    return {
      status: 'fail',
      code: 'EINVALQUERY',
      message: '`sitemap.limit` must be a whole number from 1 to 50000'
    }
  }
  const cursor = params.get('sitemap.cursor')
  const start = cursor
    ? pages.filter(({ url }) => url <= decode(cursor)).length
    : 0
  const end = Math.min(start + Math.min(limit, answerSize), pages.length)
  return {
    status: 'success',
    data: {
      sitemap: {
        ...(source && { source }),
        total: pages.length,
        pages: pages.slice(start, end),
        cursor: end < pages.length ? encode(pages[end - 1].url) : null,
        errors
      }
    }
  }
}

export const OUT_OF_TIME = {
  url: `${SITE}/slow.xml`,
  message: 'The sitemap was not read in time'
}

export const BLOCKED = {
  url: `${SITE}/sitemap.xml`,
  message: 'The sitemap answered 429'
}

const FILES_READ_IN_TIME = 3

/** A call that read one file of each few lists fewer pages, from further ahead. */
const readInPart = pages =>
  pages.filter((_, index) => index % FILES_READ_IN_TIME === 0)

const listen = async (t, server) => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  return { endpoint: `http://127.0.0.1:${server.address().port}` }
}

export const serveAnswer = async (t, body) => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(body))
  })
  return listen(t, server)
}

/**
 * The `sitemap` parameter as its contract describes it, on a local server.
 * `answerSize` is where an answer stops below the limit, as the 8 MB cap does,
 * and `failAt` is the first call that fails. The time of a call ends early when
 * `isPartialAt(call)`. `sourceOf(call)` is the `source` of an answer, which old
 * cached ones do not have. The answer to a call is cached, unless it has `force`.
 */
export const serveSitemap = async (
  t,
  { pages, answerSize = Infinity, errorsOf = () => [], sourceOf = () => undefined, failAt = Infinity, isQueued = () => false, isPartialAt = () => false, isBlockedAt = () => false, blockedErrors = [BLOCKED] }
) => {
  const requests = []
  const cache = new Map()
  const server = http.createServer((req, res) => {
    const params = new URL(req.url, 'http://localhost').searchParams
    requests.push(Object.fromEntries(params))
    const call = requests.length
    res.setHeader('content-type', 'application/json')
    const isDetached = params.has('detach') || params.has('detach.webhook')
    if (isDetached && params.has('force')) {
      res.statusCode = ERROR_STATUS
      return res.end(JSON.stringify(FORCE_WITH_DETACH))
    }
    if (isQueued(params)) {
      res.statusCode = QUEUED_STATUS
      return res.end(JSON.stringify({ status: 'pending' }))
    }
    const isForced = params.has('force')
    params.delete('force')
    const key = params.toString()
    const answer = () => {
      if (call >= failAt) {
        return { status: 'fail', code: 'EUNREACHABLE', message: 'The site is down' }
      }
      if (!isForced && cache.has(key)) return cache.get(key)
      if (isBlockedAt(call)) {
        return answerPart({ pages: [], params, answerSize, errors: blockedErrors })
      }
      const errors = errorsOf(call)
      const source = sourceOf(call)
      return isPartialAt(call)
        ? answerPart({
          pages: readInPart(pages),
          params,
          answerSize,
          errors: [...errors, OUT_OF_TIME],
          source
        })
        : answerPart({ pages, params, answerSize, errors, source })
    }
    const body = answer()
    cache.set(key, body)
    res.statusCode = body.status === 'success' ? 200 : ERROR_STATUS
    res.end(JSON.stringify(body))
  })
  return { requests, ...(await listen(t, server)) }
}
