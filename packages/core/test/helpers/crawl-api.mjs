import http from 'http'

export const SITE = 'https://shop.com'

const MAX_PAGES = 10_000

const NOT_IN_THE_NAME = ['crawl.cursor', 'detach', 'detach.webhook', 'timeout']

const NEVER_WITH_CRAWL = ['force', 'embed', 'stream', 'sitemap']

export const createPages = (size, override = () => ({})) =>
  Array.from({ length: size }, (_, index) => ({
    url: `${SITE}/p/${index}`,
    statusCode: 200,
    data: { title: `Page ${index}` },
    error: null,
    ...override(index)
  }))

const encode = from => Buffer.from(JSON.stringify({ from })).toString('base64url')

const decode = cursor => JSON.parse(Buffer.from(cursor, 'base64url')).from

const invalid = message => ({
  statusCode: 400,
  body: { status: 'fail', code: 'EINVALQUERY', message }
})

const refusalOf = params => {
  const limit = Number(params.get('crawl.limit'))
  if (!params.has('crawl.limit')) return invalid('`crawl.limit` is required')
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGES) {
    return invalid('`crawl.limit` must be a whole number from 1 to 10000')
  }
  if (params.get('detach') === 'false') {
    return invalid('`detach` cannot be `false` with `crawl`')
  }
  const names = [...params.keys()].map(name => name.split('.')[0])
  const other = NEVER_WITH_CRAWL.find(name => names.includes(name))
  if (other) return invalid(`\`crawl\` cannot be combined with \`${other}\``)
}

const nameOf = params => {
  const named = new URLSearchParams(params)
  for (const name of NOT_IN_THE_NAME) named.delete(name)
  named.sort()
  return named.toString()
}

/**
 * The `crawl` parameter as its contract describes it, on a local server.
 *
 * The call that starts a crawl and the `checks` calls after it answer `202`
 * with the progress, and the ones after them read the pages, `answerSize` at a
 * time. `retryAfter` is in seconds. `faultAt(call)` answers something else for
 * one call: `{ statusCode, body, headers }`, or `'drop'` to close the
 * connection. A dropped or failed call does not move the crawl. `expiresAt` is
 * the call from which the crawl is not kept anymore. `requests` has the
 * parameters and the time of each call, and `started` the name of each crawl.
 */
export const serveCrawl = async (
  t,
  {
    pages = [],
    checks = 0,
    answerSize = Infinity,
    retryAfter = 0.01,
    stopped = null,
    total = pages.length,
    errors = [],
    faultAt = () => undefined,
    expiresAt = Infinity
  } = {}
) => {
  const requests = []
  const started = []
  const crawls = new Map()

  const progressOf = checked => {
    const completed = Math.floor((pages.length * checked) / (checks + 1))
    return { total, completed, failed: 0 }
  }

  const pending = crawl => ({
    statusCode: 202,
    headers: { 'retry-after': String(retryAfter), 'cache-control': 'no-store' },
    body: { status: 'pending', data: { crawl } }
  })

  const ended = from => {
    const next = from + Math.min(answerSize, pages.length - from)
    const failed = pages.filter(({ error }) => error).length
    return {
      statusCode: 200,
      headers: { 'cache-control': 'no-store' },
      body: {
        status: 'success',
        data: {
          crawl: {
            total,
            completed: pages.length - failed,
            failed,
            stopped,
            pages: pages.slice(from, next),
            cursor: next < pages.length ? encode(next) : null,
            ...(errors.length > 0 && { errors })
          }
        }
      }
    }
  }

  const answer = (params, call) => {
    const refusal = refusalOf(params)
    if (refusal) return refusal
    if (call === expiresAt) crawls.clear()
    const name = nameOf(params)
    const cursor = params.get('crawl.cursor')
    if (!crawls.has(name)) {
      if (cursor) return invalid('`crawl.cursor` belongs to a crawl that is not kept anymore')
      started.push(name)
      crawls.set(name, 0)
      if (total === 0) crawls.set(name, checks + 1)
      else return pending(progressOf(0))
    }
    const checked = crawls.get(name)
    if (checked < checks) {
      crawls.set(name, checked + 1)
      return pending(progressOf(checked + 1))
    }
    return ended(cursor ? decode(cursor) : 0)
  }

  const server = http.createServer((req, res) => {
    const params = new URL(req.url, 'http://localhost').searchParams
    requests.push({ params: Object.fromEntries(params), headers: req.headers, at: Date.now() })
    const call = requests.length
    const fault = faultAt(call)
    if (fault === 'drop') return req.socket.destroy()
    const { statusCode, headers = {}, body } = fault ?? answer(params, call)
    res.writeHead(statusCode, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(body))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  return { requests, started, endpoint: `http://127.0.0.1:${server.address().port}` }
}
