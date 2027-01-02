import http from 'http'
import ms from 'ms'

export const SITE = 'https://shop.com'

const MAX_PAGES = 10_000

const MAX_DEPTH = 5

const NOT_IN_THE_NAME = [
  'crawl.cursor',
  'crawl.pageSize',
  'crawl.start',
  'detach',
  'detach.webhook',
  'retry',
  'staleTtl',
  'timeout',
  'ttl'
]

const TTL_DEFAULT_MS = ms('24h')

const TTL_MIN_MS = ms('1m')

export const TTL_MAX_MS = ms('31d')

const KEPT_MOST_MS = ms('30d') + ms('1h')

const TTL_ALIASES = new Map([
  ['min', TTL_MIN_MS],
  ['max', TTL_MAX_MS]
])

/** The milliseconds of a `ttl` as the API reads it, `undefined` when it reads none. */
export const ttlToMs = (ttl = TTL_DEFAULT_MS) => {
  const duration =
    TTL_ALIASES.get(ttl) ?? (Number(ttl) || (ttl && ms(String(ttl))))
  return duration > 0 ? duration : undefined
}

const NEVER_WITH_CRAWL = ['force', 'embed', 'stream', 'sitemap']

const SINGLE_OPTIONS = ['limit', 'depth', 'cursor', 'pageSize', 'start']

export const CRAWL_OPTIONS = [...SINGLE_OPTIONS, 'include', 'exclude']

const CRAWL_OPTION = new RegExp(
  `^crawl\\.(${SINGLE_OPTIONS.join('|')}|(include|exclude)(\\.\\d+)?)$`
)

const UNAVAILABLE = {
  statusCode: 503,
  headers: { 'retry-after': '0.01' },
  body: {
    status: 'fail',
    code: 'ECRAWLQUEUE',
    message: 'The request could not be queued. Send it again.'
  }
}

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

const refused = (code, message) => ({
  statusCode: 400,
  body: { status: 'fail', code, message }
})

const invalid = message => refused('EINVALQUERY', message)

const NOT_FOUND = {
  statusCode: 404,
  body: {
    status: 'fail',
    code: 'ECRAWLNOTFOUND',
    message:
      'There is no crawl to read: it never started or is not kept anymore. Send the request without `crawl.cursor` and `crawl.start` to start it.'
  }
}

const NOT_STARTED = { started: false, total: null, completed: 0, failed: 0 }

const ttlRefusalOf = (params, headers) => {
  if (!params.has('ttl')) return
  const ttl = ttlToMs(params.get('ttl'))
  if (ttl === undefined) {
    return invalid('`ttl` must be a duration like `1h` or a number of milliseconds')
  }
  if (ttl < TTL_MIN_MS || ttl > TTL_MAX_MS) {
    return refused('EINVALTTL', 'The `ttl` should be a value between 1m to 31d range.')
  }
  if (ttl !== TTL_DEFAULT_MS && !headers['x-api-key']) {
    return refused('ETTL', 'You need a pro plan for using `ttl` query parameter.')
  }
}

const isPageCount = value =>
  Number.isInteger(value) && value >= 1 && value <= MAX_PAGES

const isDepth = value =>
  Number.isInteger(value) && value >= 1 && value <= MAX_DEPTH

const refusalOf = params => {
  if (!params.has('crawl.limit')) return invalid('`crawl.limit` is required')
  if (!isPageCount(Number(params.get('crawl.limit')))) {
    return invalid('`crawl.limit` must be a whole number from 1 to 10000')
  }
  if (params.has('crawl.pageSize') && !isPageCount(Number(params.get('crawl.pageSize')))) {
    return invalid('`crawl.pageSize` must be a whole number from 1 to 10000')
  }
  if (params.has('crawl.depth') && !isDepth(Number(params.get('crawl.depth')))) {
    return invalid('`crawl.depth` must be a whole number from 1 to 5')
  }
  if (params.get('detach') === 'false') {
    return invalid('`detach` cannot be `false` with `crawl`')
  }
  const unknown = [...params.keys()].find(
    name => name.startsWith('crawl.') && !CRAWL_OPTION.test(name)
  )
  if (unknown) return invalid(`\`${unknown}\` is not an option of \`crawl\``)
  if (!['true', 'false', null].includes(params.get('crawl.start'))) {
    return invalid('`crawl.start` must be `true` or `false`')
  }
  const sent = [...params]
    .filter(([name, value]) => name === 'sitemap' || value !== 'false')
    .map(([name]) => name.split('.')[0])
  const other = NEVER_WITH_CRAWL.find(name => sent.includes(name))
  if (other) return invalid(`\`crawl\` cannot be combined with \`${other}\``)
}

const PATTERN = /^crawl\.(in|ex)clude(\.\d+)?$/

const NAMING_HEADER = /^x-api-(key|header-.+)$/

const withoutOrder = ([name, value]) =>
  PATTERN.test(name) ? [name.replace(/\.\d+$/, ''), value] : [name, value]

const nameOf = (params, headers) => {
  const named = [
    ...[...params].filter(([name]) => !NOT_IN_THE_NAME.includes(name)),
    ...Object.entries(headers).filter(([name]) => NAMING_HEADER.test(name))
  ].map(entry => JSON.stringify(withoutOrder(entry)))
  return [...new Set(named)].sort().join()
}

/**
 * The `crawl` parameter as its contract describes it, on a local server.
 *
 * The call that starts a crawl and the `checks` calls after it answer `202`
 * with the progress, and the ones after them read the pages, at most
 * `answerSize` or `crawl.pageSize` at a time.
 *
 * - `startingFor`: the plain calls that answer `started: false`, because another
 *   call is still starting the crawl. None is kept until then. A call with a
 *   webhook answers `503` instead.
 * - `listedAfter`: the checks until `total` is a number.
 * - `foundBy(checked)`: the `total` of each pending answer, which grows in a crawl
 *   with `crawl.depth`.
 * - The `ttl` of the call that starts a crawl sets its `expiresAt`, never later
 *   than 30 days and 1 hour after that call. A `ttl` the API cannot read, out of
 *   its range, or longer than the default without `x-api-key` answers `400`.
 * - `lasts`: the milliseconds a crawl runs, even with no `checks` left.
 * - A crawl has the first `crawl.limit` of `pages`.
 * - `retryAfter`: in seconds, or a function of the checks made.
 * - `faultAt(call)`: something else for one call, `{ statusCode, body, headers }`,
 *   or `'drop'` to close the connection. It does not move the crawl.
 * - `expiresAt`: the call from which the crawl is not kept anymore. A plain call
 *   then starts another one, and a call with `crawl.cursor` or
 *   `crawl.start=false` answers `ECRAWLNOTFOUND`.
 *
 * `requests` has the parameters, the headers and the time of each call, and
 * `started` the name of each crawl that was started.
 */
export const serveCrawl = async (
  t,
  {
    pages = [],
    checks = 0,
    startingFor = 0,
    listedAfter = 0,
    lasts = 0,
    answerSize = Infinity,
    retryAfter = 0.01,
    stopped = null,
    total,
    foundBy = () => undefined,
    errors = [],
    truncated = errors.length > 0,
    disallowed = 0,
    faultAt = () => undefined,
    expiresAt = Infinity
  } = {}
) => {
  const endedAt = Date.now()
  const requests = []
  const started = []
  const crawls = new Map()
  let startingCalls = 0

  const progressOf = (checked, kept, done = checked / (checks + 1)) => ({
    started: true,
    total: checked < listedAfter ? null : foundBy(checked) ?? total ?? kept.length,
    completed: Math.floor(kept.length * done),
    failed: 0
  })

  const waitOf = checked =>
    typeof retryAfter === 'function' ? retryAfter(checked) : retryAfter

  const pending = (checked, progress) => ({
    statusCode: 202,
    headers: {
      'retry-after': String(waitOf(checked)),
      'cache-control': 'no-store'
    },
    body: { status: 'pending', data: { crawl: progress } }
  })

  const ended = (kept, from, pageSize, { keptFor, startedAt } = {}) => {
    const next = Math.min(from + Math.min(answerSize, pageSize), kept.length)
    const failed = kept.filter(({ error }) => error).length
    const found = total ?? kept.length
    return {
      statusCode: 200,
      headers: { 'cache-control': 'no-store' },
      body: {
        status: 'success',
        data: {
          crawl: {
            total: found,
            completed: kept.length - failed,
            failed,
            stopped,
            pages: kept.slice(from, next),
            cursor: next < kept.length ? encode(next) : null,
            errors,
            truncated: truncated || kept.length < pages.length,
            disallowed,
            endedAt: found === 0 ? null : new Date(endedAt).toISOString(),
            expiresAt:
              found === 0
                ? null
                : new Date(
                  Math.min(endedAt + keptFor, startedAt + KEPT_MOST_MS)
                ).toISOString()
          }
        }
      }
    }
  }

  const answer = ({ params, headers }, call) => {
    const refusal = refusalOf(params) ?? ttlRefusalOf(params, headers)
    if (refusal) return refusal
    if (call === expiresAt) crawls.clear()
    const name = nameOf(params, headers)
    const cursor = params.get('crawl.cursor')
    const webhook = params.get('detach.webhook')
    const kept = pages.slice(0, Number(params.get('crawl.limit')))
    if (!crawls.has(name)) {
      if (cursor || params.get('crawl.start') === 'false') return NOT_FOUND
      if (startingCalls < startingFor) {
        startingCalls++
        if (webhook) return UNAVAILABLE
        return pending(0, NOT_STARTED)
      }
      started.push(name)
      if ((total ?? kept.length) === 0) return ended(kept, 0, Infinity)
      const startedAt = Date.now()
      crawls.set(name, {
        checked: 0,
        webhook,
        startedAt,
        keptFor: ttlToMs(params.get('ttl') ?? undefined),
        endsAt: startedAt + lasts
      })
      return pending(0, progressOf(0, kept))
    }
    const crawl = crawls.get(name)
    const left = crawl.endsAt - Date.now()
    if (crawl.checked < checks || left > 0) {
      if (webhook && webhook !== crawl.webhook) {
        return invalid(
          '`detach.webhook` must be the one this crawl started with, which is still running'
        )
      }
      crawl.checked++
      const done = lasts ? Math.min(1 - left / lasts, 1) : undefined
      return pending(crawl.checked, progressOf(crawl.checked, kept, done))
    }
    return ended(
      kept,
      cursor ? decode(cursor) : 0,
      Number(params.get('crawl.pageSize') ?? Infinity),
      crawl
    )
  }

  const server = http.createServer((req, res) => {
    const params = new URL(req.url, 'http://localhost').searchParams
    requests.push({ params: Object.fromEntries(params), headers: req.headers, at: Date.now() })
    const call = requests.length
    const fault = faultAt(call)
    if (fault === 'drop') return req.socket.destroy()
    const { statusCode, headers = {}, body } = fault ?? answer({ params, headers: req.headers }, call)
    res.writeHead(statusCode, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(body))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  return { requests, started, endpoint: `http://127.0.0.1:${server.address().port}` }
}
