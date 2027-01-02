'use strict'

const { flattie: flatten } = require('flattie')

const {
  createRedact,
  isURL,
  redactStrings,
  redactUrl,
  redactUserinfo
} = require('./redact')

const {
  VERSION,
  USER_AGENT,
  RETRY_STATUS_CODES,
  RETRY_AFTER_STATUS_CODES
} = require('./constants')

const ENDPOINT = {
  FREE: 'https://api.microlink.io/',
  PRO: 'https://pro.microlink.io/'
}

const STREAM_RESPONSE_TYPE = 'arrayBuffer'

const ERROR_MESSAGE_MAX_LENGTH = 1_000

const DETACH_PENDING_STATUS = 202
const DETACH_DEFAULT_RETRY_AFTER_SECONDS = 5
const DETACH_BACKOFF = 1.5
const DETACH_MAX_WAIT_MS = 30_000
const DETACH_JITTER = 0.5
const DETACH_DEADLINE_MS = 60 * 60_000

let kyInstance

const getKy = async () => {
  if (!kyInstance) {
    const { default: ky } = await import('ky')
    kyInstance = ky.extend({
      headers: { 'user-agent': USER_AGENT },
      retry: {
        statusCodes: RETRY_STATUS_CODES,
        afterStatusCodes: RETRY_AFTER_STATUS_CODES
      }
    })
  }
  return kyInstance
}

const isObject = input => input !== null && typeof input === 'object'

const isBuffer = input =>
  typeof input?.constructor?.isBuffer === 'function' &&
  input.constructor.isBuffer(input)

const rootCause = error => {
  let cause = error
  while (cause?.cause instanceof Error) cause = cause.cause
  return cause
}

const truncate = text =>
  text.length > ERROR_MESSAGE_MAX_LENGTH
    ? `${text
      .slice(0, ERROR_MESSAGE_MAX_LENGTH)
      .replace(/[\uD800-\uDBFF]$/, '')}…`
    : text

const fatalBody = (raw, url, message = raw) => ({
  status: 'error',
  data: { url: raw },
  more: 'https://microlink.io/efatalclient',
  code: 'EFATALCLIENT',
  message,
  url
})

class UnreadableAnswer {
  constructor (cause, response, data) {
    this.cause = cause
    this.response = response
    this.data = data
  }
}

const unparsedBody = (input, error, { ok, url, redact }) => {
  const raw = input || rootCause(error).message
  const message = redact(raw)
  return fatalBody(raw, url, ok ? truncate(message) : message)
}

const jsonBody = (body, { url, redact }) => ({
  ...redactStrings(body, redact),
  url
})

const parseBody = (input, error, answer) => {
  if (!answer.ok) {
    try {
      return jsonBody(JSON.parse(input), answer)
    } catch (_) {}
  }
  return unparsedBody(input, error, answer)
}

class MicrolinkError extends Error {
  constructor ({ cause, ...props }) {
    super(undefined, cause ? { cause } : undefined)
    this.name = 'MicrolinkError'
    Object.assign(this, props)
    if (typeof this.url === 'string') this.url = redactUserinfo(this.url)
    this.description = this.message
    this.message = this.code
      ? `${this.code}, ${this.description}`
      : this.description
  }
}

const assertUrl = (url = '') => {
  if (!isURL(url)) {
    const message = `The \`url\` as \`${redactUserinfo(
      String(url)
    )}\` is not valid. Ensure it has protocol (http or https) and hostname.`
    throw new MicrolinkError({
      status: 'fail',
      data: { url: message },
      more: 'https://microlink.io/einvalurlclient',
      code: 'EINVALURLCLIENT',
      message,
      url
    })
  }
}

const mapRules = rules => {
  if (!isObject(rules)) return
  return Object.fromEntries(
    Object.entries(flatten(rules)).map(([key, value]) => [
      `data.${key}`,
      value.toString()
    ])
  )
}

const readJson = async response => {
  const text = await response.text()
  response.text = async () => text
  try {
    const isDecoratedByKy = Object.hasOwn(response, 'json')
    return await (isDecoratedByKy ? response.json() : JSON.parse(text))
  } catch (cause) {
    throw new UnreadableAnswer(cause, response, text)
  }
}

const doFetch = async (apiUrl, { responseType, ...opts }) => {
  if (opts.timeout === undefined) opts.timeout = false
  const ky = await getKy()
  const response = await ky(apiUrl, opts)
  const body =
    responseType === 'json'
      ? await readJson(response)
      : await response[responseType]()
  const { headers, status: statusCode } = response
  return { url: response.url, body, headers, statusCode }
}

const recordRequests = (requests, fetch) => {
  const send = fetch ?? globalThis.fetch.bind(globalThis)
  return (request, init) => {
    requests.push(request)
    return send(request, init)
  }
}

const fetchFromApi = async (apiUrl, opts = {}) => {
  const requests = []
  try {
    const response = await doFetch(apiUrl, {
      ...opts,
      fetch: recordRequests(requests, opts.fetch)
    })
    return opts.responseType === STREAM_RESPONSE_TYPE
      ? response
      : { ...response.body, response }
  } catch (thrown) {
    const error = thrown instanceof UnreadableAnswer ? thrown.cause : thrown
    const { response = {}, data } = thrown
    const { statusCode: responseStatusCode, status } = response
    const {
      body: rawBody,
      headers: responseHeaders,
      url: uri = apiUrl
    } = response

    const statusCode = responseStatusCode ?? status
    const headers =
      typeof responseHeaders?.entries === 'function'
        ? Object.fromEntries(responseHeaders.entries())
        : responseHeaders || {}

    let bodyInput = data ?? rawBody
    const isBodyReadableStream = typeof bodyInput?.getReader === 'function'

    if (
      (bodyInput === undefined || isBodyReadableStream) &&
      typeof response.text === 'function'
    ) {
      try {
        bodyInput = await response.text()
      } catch (_) {
        bodyInput = undefined
      }
    }

    const redact = createRedact([
      { url: String(apiUrl), headers: opts.headers },
      ...requests
    ])
    const answer = {
      ok: response.ok,
      url: redactUrl(String(uri), redact),
      redact
    }
    const isBodyBuffer = isBuffer(bodyInput)
    const body =
      isObject(bodyInput) && !isBodyBuffer
        ? jsonBody(bodyInput, answer)
        : parseBody(
          isBodyBuffer ? bodyInput.toString() : bodyInput,
          error,
          answer
        )

    throw new MicrolinkError({
      ...body,
      statusCode,
      headers: redactStrings(headers, redact),
      cause: error
    })
  }
}

const networkPatterns = ({ network, function: code }) => {
  const isFunctionArgument = code != null
  if (network == null || isFunctionArgument) return
  const patterns = [network].flat()
  return patterns.length > 0 ? patterns : ['']
}

const getApiUrl = (
  url,
  { data, apiKey, endpoint, ...opts } = {},
  { responseType = 'json', headers: reqHeaders = {}, ...gotOpts } = {}
) => {
  const isPro = !!apiKey
  const apiEndpoint = endpoint || ENDPOINT[isPro ? 'PRO' : 'FREE']

  const patterns = networkPatterns(opts)
  const flat = flatten(patterns ? { ...opts, network: undefined } : opts)
  const emptyBrand =
    isObject(opts.brand) &&
    !Array.isArray(opts.brand) &&
    !Object.keys(flat).some(key => key.startsWith('brand.'))
  const query = emptyBrand ? { ...flat, brand: true } : flat

  const searchParams = new URLSearchParams({ url, ...mapRules(data), ...query })
  for (const pattern of patterns ?? []) searchParams.append('network', pattern)
  const apiUrl = `${apiEndpoint}?${searchParams}`

  const headers = isPro ? { ...reqHeaders, 'x-api-key': apiKey } : reqHeaders

  if (opts.stream || opts.embed) responseType = STREAM_RESPONSE_TYPE

  return [apiUrl, { ...gotOpts, responseType, headers }]
}

const createMql = defaultOpts => async (url, opts, gotOpts) => {
  assertUrl(url)
  const [apiUrl, fetchOpts] = getApiUrl(url, opts, {
    ...defaultOpts,
    ...gotOpts
  })
  return fetchFromApi(apiUrl, fetchOpts)
}

const retryAfterMs = headers => {
  const raw =
    typeof headers?.get === 'function'
      ? headers.get('retry-after')
      : headers?.['retry-after']
  const seconds = Number(raw)
  if (
    typeof raw === 'string' &&
    raw.trim() !== '' &&
    Number.isFinite(seconds) &&
    seconds >= 0
  ) {
    return seconds * 1000
  }
  const date = Date.parse(raw)
  if (Number.isFinite(date)) return Math.max(0, date - Date.now())
  return DETACH_DEFAULT_RETRY_AFTER_SECONDS * 1000
}

const sleep = (ms, signal) =>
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

const throwIfAborted = signal => {
  if (signal?.aborted) throw signal.reason
}

const detachPendingError = url =>
  new MicrolinkError({
    status: 'fail',
    code: 'EDETACHPENDING',
    message: `The request was still pending after ${
      DETACH_DEADLINE_MS / 60_000
    } minutes. Sending the same request later collects its answer.`,
    url
  })

const isThrottled = error =>
  error.code === 'ECONCURRENCY' && error.data?.function === undefined

const isSendAgain = error => error.code === 'EDETACHQUEUE' || isThrottled(error)

const withJitter = ms => ms * (1 + DETACH_JITTER * Math.random())

const isWebhook = opts => isObject(opts?.detach)

const sendDetached = async (send, url, opts, gotOpts, deadline) => {
  const signal = gotOpts?.signal
  const remaining = deadline - Date.now()
  const requested = gotOpts?.timeout
  const budget = Math.max(remaining, DETACH_DEFAULT_RETRY_AFTER_SECONDS * 1000)
  const shorter =
    typeof requested === 'number' && requested > 0 && requested < budget
  try {
    const result = await send(
      url,
      { ...opts, detach: isWebhook(opts) ? opts.detach : true },
      { ...gotOpts, retry: 0, timeout: shorter ? requested : budget }
    )
    const response = result.response ?? result
    return response.statusCode === DETACH_PENDING_STATUS
      ? { queued: result, pendingHeaders: response.headers }
      : { result }
  } catch (error) {
    throwIfAborted(signal)
    if (!shorter && error.cause?.name === 'TimeoutError') {
      throw detachPendingError(url)
    }
    if (!isSendAgain(error)) throw error
    return { pendingHeaders: error.headers }
  }
}

const createDetached = send => async (url, opts, gotOpts) => {
  const deadline = Date.now() + DETACH_DEADLINE_MS
  const signal = gotOpts?.signal
  let wait = 0
  while (true) {
    const { result, queued, pendingHeaders } = await sendDetached(
      send,
      url,
      opts,
      gotOpts,
      deadline
    )
    if (result) return result
    if (queued && isWebhook(opts)) return queued
    const left = deadline - Date.now()
    if (left <= 0) throw detachPendingError(url)
    const grown = Math.max(retryAfterMs(pendingHeaders), wait * DETACH_BACKOFF)
    const slept = Math.min(withJitter(grown), DETACH_MAX_WAIT_MS, left)
    wait = grown === 0 ? DETACH_DEFAULT_RETRY_AFTER_SECONDS * 1000 : slept
    await sleep(slept, signal)
  }
}

const mql = createMql()

mql.extend = createMql
mql.MicrolinkError = MicrolinkError
mql.getApiUrl = getApiUrl
mql.fetchFromApi = fetchFromApi
mql.mapRules = mapRules
mql.version = VERSION
mql.detached = createDetached(mql)
mql.stream = async (...args) => {
  const ky = await getKy()
  return ky(...args).then(res => res.body)
}

module.exports = mql
module.exports.arrayBuffer = mql.extend({ responseType: STREAM_RESPONSE_TYPE })
module.exports.buffer = module.exports.arrayBuffer
module.exports.detached = mql.detached
module.exports.extend = mql.extend
module.exports.fetchFromApi = mql.fetchFromApi
module.exports.getApiUrl = mql.getApiUrl
module.exports.mapRules = mql.mapRules
module.exports.MicrolinkError = mql.MicrolinkError
module.exports.version = mql.version
