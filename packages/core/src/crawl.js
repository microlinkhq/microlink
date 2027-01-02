'use strict'

const { MicrolinkError } = require('@microlink/mql')

const Paged = require('./paged')

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

const LONGEST_CRAWL = 25 * HOUR
const LONGEST_RETRY_AFTER = 24 * HOUR
const PAUSE_WITHOUT_RETRY_AFTER = 5 * MINUTE

const FIRST_PAUSE = 2 * SECOND
const LONGEST_PAUSE = 5 * MINUTE
const RETRIES_TO_START = 5
const RETRIES_ONCE_STARTED = 12

const QUOTA_CODES = ['ERATE', 'ECREDITS']

const KEPT_FOR =
  'for the `ttl` of the call that started it, counted from its end, or 24 hours without one, and never past 30 days and 1 hour after its start'

const IS_KEPT = `The crawl is kept in the API: the same call joins it while it runs, and reads its pages ${KEPT_FOR}, without paying for them again. Once it is not kept, the same call starts another crawl and pays for every page, unless you pass \`start: false\`.`

const IS_GONE = `The API does not keep this crawl anymore: its pages can be read ${KEPT_FOR}. No page was requested or paid for again. A new call to \`crawl\`, without \`start: false\`, starts another crawl and pays for every page.`

const NOT_FOUND =
  'There is no crawl to read: it never started, or it is not kept anymore. This call started none. A new call without `start: false` starts one, and pays for every page.'

const NOTHING_YET = {
  total: null,
  completed: 0,
  failed: 0,
  stopped: null,
  truncated: false,
  disallowed: 0,
  endedAt: null,
  expiresAt: null
}

const pause = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })

const retryAfterOf = headers => {
  const value = headers?.get?.('retry-after') ?? headers?.['retry-after']
  const seconds = Number(value)
  const ms = Number.isNaN(seconds)
    ? Date.parse(value) - Date.now()
    : seconds * SECOND
  return ms > 0 ? Math.min(ms, LONGEST_RETRY_AFTER) : undefined
}

const isOutOfQuota = ({ code }) => QUOTA_CODES.includes(code)

const isPassing = error => {
  const { code, statusCode } = error
  if (statusCode === undefined || statusCode < 300) {
    return code === 'EFATALCLIENT'
  }
  if (statusCode === 429) return !isOutOfQuota(error)
  return statusCode >= 500 || statusCode === 408
}

const asSentence = text => text.replace(/[^.!?]$/, '$&.')

const withIsKept = error =>
  new MicrolinkError({
    ...error,
    message: `${asSentence(error.description)} ${IS_KEPT}`,
    ...(error.data && { data: { ...error.data, crawl: IS_KEPT } }),
    cause: error
  })

const notFoundError = (error, message) =>
  new MicrolinkError({
    ...error,
    message,
    data: undefined,
    cause: error
  })

const stillRunningError = url =>
  new MicrolinkError({
    status: 'fail',
    code: 'EDETACHPENDING',
    message: `The crawl was still running after ${
      LONGEST_CRAWL / HOUR
    } hours. ${IS_KEPT}`,
    url
  })

const withoutCrawlError = url =>
  new MicrolinkError({
    status: 'fail',
    code: 'ENOCRAWL',
    message:
      'The API answered without `crawl`, so there are no pages to read. If you use `filter`, leave it out: that starts another crawl, which pays for every page.',
    url
  })

const explain = (error, isKept) => {
  if (error.code === 'ECRAWLNOTFOUND') {
    return notFoundError(error, isKept ? IS_GONE : NOT_FOUND)
  }
  if (!isKept) return error
  return isPassing(error) || isOutOfQuota(error) ? withIsKept(error) : error
}

const remember = (seen, { started, ...crawl }) =>
  Object.assign(seen, NOTHING_YET, crawl, {
    isKept: seen.isKept || (started ?? crawl.total > 0)
  })

const readAnswer = async (
  { url, send, signal, isWebhook, seen, sleep = pause },
  cursor
) => {
  let retries = seen.isKept ? RETRIES_ONCE_STARTED : RETRIES_TO_START
  let waited = 0

  const wait = async ms => {
    await sleep(ms, signal)
    waited += ms
  }

  const ask = async (failures = 0) => {
    try {
      return await send({
        ...(seen.isKept && { start: false }),
        ...(cursor && { cursor })
      })
    } catch (error) {
      signal?.throwIfAborted()
      if (!isPassing(error) || failures === retries) {
        throw explain(error, seen.isKept)
      }
      const shortest = retryAfterOf(error.headers) ?? FIRST_PAUSE
      const grown = Math.min(shortest * 2 ** failures, LONGEST_PAUSE)
      await wait(Math.max(shortest, grown))
      return ask(failures + 1)
    }
  }

  while (true) {
    const { status, data, response } = await ask()
    const crawl = data?.crawl
    if (crawl) remember(seen, crawl)
    if (status === 'pending' && isWebhook && seen.isKept) return
    if (!crawl && status !== 'pending') throw withoutCrawlError(url)
    if (status !== 'pending') return crawl
    if (waited >= LONGEST_CRAWL) throw stillRunningError(url)
    retries = RETRIES_ONCE_STARTED
    await wait(retryAfterOf(response.headers) ?? PAUSE_WITHOUT_RETRY_AFTER)
  }
}

class Crawl extends Paged {
  #seen

  constructor (query) {
    const seen = { isKept: false, ...NOTHING_YET }
    super({
      items: 'pages',
      ask: ({ cursor }) => readAnswer({ ...query, seen }, cursor)
    })
    this.#seen = seen
  }

  get total () {
    return this.#seen.total
  }

  get completed () {
    return this.#seen.completed
  }

  get failed () {
    return this.#seen.failed
  }

  get stopped () {
    return this.#seen.stopped
  }

  get truncated () {
    return this.#seen.truncated
  }

  get disallowed () {
    return this.#seen.disallowed
  }

  get endedAt () {
    return this.#seen.endedAt
  }

  get expiresAt () {
    return this.#seen.expiresAt
  }
}

module.exports = Crawl
