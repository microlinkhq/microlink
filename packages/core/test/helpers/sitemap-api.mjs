import http from 'http'

export const SITE = 'https://shop.com'

export const MAX_PAGES_PER_ANSWER = 50_000

const DEFAULT_LIMIT = 10_000

const ERROR_STATUS = 400

const QUEUED_STATUS = 202

const urlOf = index => `${SITE}/p/${String(index).padStart(6, '0')}`

export const createSite = size =>
  Array.from({ length: size }, (_, index) => ({
    url: urlOf(index),
    lastmod: index % 2 ? null : '2026-12-01'
  }))

const encode = after => Buffer.from(JSON.stringify({ after })).toString('base64url')

const decode = cursor => JSON.parse(Buffer.from(cursor, 'base64url')).after

const answerPart = ({ pages, params, answerSize, errors }) => {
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
    ? pages.findIndex(({ url }) => url === decode(cursor)) + 1
    : 0
  const end = Math.min(start + Math.min(limit, answerSize), pages.length)
  return {
    status: 'success',
    data: {
      sitemap: {
        total: pages.length,
        pages: pages.slice(start, end),
        cursor: end < pages.length ? encode(pages[end - 1].url) : null,
        errors
      }
    }
  }
}

/**
 * The `sitemap` parameter as its contract describes it, on a local server.
 * `answerSize` is where an answer stops below the limit, as the 8 MB cap does,
 * and `failAt` is the first call that fails.
 */
export const serveSitemap = async (
  t,
  { pages, answerSize = Infinity, errorsOf = () => [], failAt = Infinity, isQueued = () => false }
) => {
  const requests = []
  const server = http.createServer((req, res) => {
    const params = new URL(req.url, 'http://localhost').searchParams
    requests.push(Object.fromEntries(params))
    const call = requests.length
    res.setHeader('content-type', 'application/json')
    if (isQueued(params)) {
      res.statusCode = QUEUED_STATUS
      return res.end(JSON.stringify({ status: 'pending' }))
    }
    const body =
      call >= failAt
        ? { status: 'fail', code: 'EUNREACHABLE', message: 'The site is down' }
        : answerPart({ pages, params, answerSize, errors: errorsOf(call) })
    res.statusCode = body.status === 'success' ? 200 : ERROR_STATUS
    res.end(JSON.stringify(body))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  return { requests, endpoint: `http://127.0.0.1:${server.address().port}` }
}
