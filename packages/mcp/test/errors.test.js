import test from 'node:test'
import assert from 'node:assert/strict'

import { asErrorResult, MicrolinkError } from '../src/microlink-client.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from '../src/free-tier.js'
import { metadata } from '../src/tools/metadata.js'

const GENERIC_API_MESSAGE =
  'The request has been not processed. See the errors above to know why.'

const PROXY_ERROR_BODY = {
  status: 'fail',
  data: {
    url: 'The URL `https://www.autoscout24.es/lst/volkswagen/golf` uses antibot protection. Upgrade to a PRO plan.'
  },
  more: 'https://microlink.io/eproxyneeded',
  code: 'EPROXYNEEDED',
  message: GENERIC_API_MESSAGE
}

const EAUTH_BODY = {
  statusCode: 403,
  status: 'fail',
  code: 'EAUTH',
  message:
    'Invalid API key. Make sure you are attaching your API key as `x-api-key` header.',
  more: 'https://microlink.io/eauth'
}

const apiError = ({ statusCode = 400, ...body }) =>
  new MicrolinkError({
    ...body,
    statusCode,
    url: 'https://api.microlink.io/?url=https%3A%2F%2Fexample.com'
  })

test('EPROXYNEEDED explains the cause and how to continue', () => {
  const result = asErrorResult(apiError(PROXY_ERROR_BODY))
  const error = JSON.parse(result.content[0].text)

  assert.equal(result.isError, true)
  assert.equal(
    error.message,
    'The URL `https://www.autoscout24.es/lst/volkswagen/golf` uses antibot protection. Upgrade to a PRO plan.'
  )
  assert.equal(error.code, 'EPROXYNEEDED')
  assert.equal(error.status, 'fail')
  assert.equal(error.statusCode, 400)
  assert.equal(error.more, 'https://microlink.io/eproxyneeded')
  assert.equal(error.details, undefined)

  // Structured fields so clients can react programmatically.
  assert.equal(error.reason, 'upgrade_required')
  assert.equal(error.capability, 'proxy')
  assert.deepEqual(error.upgrade, {
    plan: 'pro',
    url: 'https://microlink.io/#pricing'
  })

  // Agent-facing next step.
  assert.match(error.hint, /antibot protection/)
  assert.match(error.hint, /repeat the same call/)
  assert.match(error.hint, /apiKey/)
})

test('EAUTH sends the agent to the dashboard login, not to an env var', () => {
  const result = asErrorResult(
    apiError({
      statusCode: 403,
      status: 'fail',
      code: 'EAUTH',
      message:
        'Invalid API key. Make sure you are attaching your API key as `x-api-key` header.',
      more: 'https://microlink.io/eauth'
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(result.isError, true)
  assert.equal(error.code, 'EAUTH')
  assert.equal(error.statusCode, 403)
  assert.equal(error.reason, 'invalid_api_key')
  assert.match(error.hint, /microlink_login/)
  assert.match(error.hint, /connectUrl/)
  assert.match(error.hint, /until `ready`/)
  assert.doesNotMatch(error.hint, /header/)
  assert.doesNotMatch(error.hint, /MICROLINK_API_KEY/)
  assert.equal(error.capability, undefined)
  assert.equal(error.upgrade, undefined)
})

test('EAUTH tells the agent to remove the header only when the key came from one', () => {
  const result = asErrorResult(apiError(EAUTH_BODY), {
    hasApiKey: true,
    keyFromHeader: true
  })
  const error = JSON.parse(result.content[0].text)

  assert.match(error.hint, /`Authorization` or `x-api-key` header/)
  assert.match(error.hint, /remove that header/)
  assert.match(error.hint, /microlink_login/)
})

const EINTEGRATION_BODY = {
  status: 'fail',
  data: { url: 'You need a pro plan for using integrations.' },
  more: 'https://microlink.io/eintegration',
  code: 'EINTEGRATION',
  message: GENERIC_API_MESSAGE
}

test('EINTEGRATION without a key says the key is missing, and how to sign in', () => {
  const result = asErrorResult(apiError(EINTEGRATION_BODY), {
    hasApiKey: false
  })
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.reason, 'api_key_required')
  assert.equal(error.capability, undefined)
  assert.equal(error.upgrade, undefined)
  assert.match(
    error.hint,
    /needs an API key, and none was sent.*microlink_login/
  )
  assert.doesNotMatch(error.hint, /PRO plan/)
})

test('EINTEGRATION with a key points to the PRO plan requirement', () => {
  const result = asErrorResult(apiError(EINTEGRATION_BODY), {
    hasApiKey: true
  })
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.message, 'You need a pro plan for using integrations.')
  assert.equal(error.code, 'EINTEGRATION')
  assert.equal(error.reason, 'upgrade_required')
  assert.equal(error.capability, 'integration')
  assert.equal(error.upgrade.url, 'https://microlink.io/#pricing')
  assert.match(error.hint, /requires a PRO plan/)
})

test('codes without guidance keep the specific message and no upgrade fields', () => {
  const result = asErrorResult(
    apiError({
      status: 'fail',
      data: {
        url: 'The URL `notaurl` is not valid. Ensure it has protocol, hostname and is reachable.'
      },
      code: 'EINVALURL',
      more: 'https://microlink.io/einvalurl',
      message: GENERIC_API_MESSAGE
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(
    error.message,
    'The URL `notaurl` is not valid. Ensure it has protocol, hostname and is reachable.'
  )
  assert.equal(error.code, 'EINVALURL')
  assert.equal(error.reason, undefined)
  assert.equal(error.capability, undefined)
  assert.equal(error.upgrade, undefined)
  assert.equal(error.hint, undefined)
})

test('errors without data details keep the original message', () => {
  const result = asErrorResult(
    apiError({ status: 'fail', code: 'ETEST', message: 'boom' })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.message, 'boom')
  assert.equal(error.details, undefined)
})

test('a specific API description wins over auxiliary data strings', () => {
  const result = asErrorResult(
    apiError({
      status: 'fail',
      data: { url: 'https://example.com' },
      code: 'EFATAL',
      message: 'The target URL is unreachable.'
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.message, 'The target URL is unreachable.')
  assert.deepEqual(error.details, { url: 'https://example.com' })
})

test('strings moved into the message leave details, other fields stay', () => {
  const result = asErrorResult(
    apiError({
      status: 'fail',
      code: 'EFAILED',
      message: 'The request has been not processed. See the errors above.',
      data: { function: 'ReferenceError: x is not defined', line: 3 }
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.message, 'ReferenceError: x is not defined')
  assert.deepEqual(error.details, { line: 3 })
})

test('a data string too long for the message stays whole in details', () => {
  const output = 'x'.repeat(5_000)
  const result = asErrorResult(
    apiError({
      status: 'fail',
      code: 'EFAILED',
      message: 'The request has been not processed. See the errors above.',
      data: { function: output }
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.match(error.message, /^The request has been not processed/)
  assert.deepEqual(error.details, { function: output })
})

test('a data string of exactly 1,000 characters becomes the message', () => {
  const output = 'x'.repeat(1_000)
  const error = JSON.parse(
    asErrorResult(
      apiError({
        status: 'fail',
        code: 'EFAILED',
        message: 'The request has been not processed. See the errors above.',
        data: { function: output, line: 3 }
      })
    ).content[0].text
  )

  assert.equal(error.message, output)
  assert.deepEqual(error.details, { line: 3 })
})

test('a data string of 1,001 characters stays in details', () => {
  const output = 'x'.repeat(1_001)
  const error = JSON.parse(
    asErrorResult(
      apiError({
        status: 'fail',
        code: 'EFAILED',
        message: 'The request has been not processed. See the errors above.',
        data: { function: output, line: 3 }
      })
    ).content[0].text
  )

  assert.match(error.message, /^The request has been not processed/)
  assert.deepEqual(error.details, { function: output, line: 3 })
})

test('non-Error thrown values fall back to String(error)', () => {
  const result = asErrorResult('plain failure')

  assert.equal(result.isError, true)
  assert.equal(result.structuredContent, undefined)
  assert.deepEqual(JSON.parse(result.content[0].text), {
    message: 'plain failure'
  })
})

test('plain error payloads are wrapped without rewriting the message', () => {
  const payload = { message: 'Input validation failed.', issues: [] }
  const result = asErrorResult(payload)

  assert.equal(result.isError, true)
  assert.equal(result.structuredContent, undefined)
  assert.deepEqual(JSON.parse(result.content[0].text), payload)
})

test('429 keeps the quota hint and exposes a machine-readable reason', () => {
  const result = asErrorResult(
    apiError({
      statusCode: 429,
      status: 'fail',
      code: 'ERATELIMIT',
      message: 'Rate limit exceeded.'
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.message, 'Rate limit exceeded.')
  assert.equal(error.reason, 'quota_exceeded')
  assert.match(error.hint, /Free daily quota reached/)
  assert.ok(error.hint.includes(`${KEYLESS_REQUESTS_PER_DAY} requests/day`))
  assert.ok(
    error.hint.includes(
      `free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day`
    )
  )
  assert.match(error.hint, /https:\/\/microlink\.io\/#pricing/)
})

test('429 with an API key points at the key quota instead of the keyless one', () => {
  const result = asErrorResult(
    apiError({
      statusCode: 429,
      status: 'fail',
      code: 'ERATE',
      message: 'Rate limit exceeded.'
    }),
    { hasApiKey: true }
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.reason, 'quota_exceeded')
  assert.match(error.hint, /Rate limit reached on your API key/)
  assert.doesNotMatch(error.hint, /Free daily quota/)
  assert.ok(!error.hint.includes(`${KEYLESS_REQUESTS_PER_DAY} requests/day`))
})

test('non-Microlink errors only expose the message', () => {
  const result = asErrorResult(new Error('fetch failed'))

  assert.equal(result.isError, true)
  assert.equal(result.structuredContent, undefined)
  assert.deepEqual(JSON.parse(result.content[0].text), {
    message: 'fetch failed'
  })
})

test('the text content mirrors the structured error', () => {
  const result = asErrorResult(apiError(PROXY_ERROR_BODY))

  assert.equal(result.content.length, 1)
  assert.equal(result.content[0].type, 'text')
  assert.equal(result.structuredContent, undefined)
  const error = JSON.parse(result.content[0].text)
  assert.equal(error.code, 'EPROXYNEEDED')
  assert.equal(error.reason, 'upgrade_required')
  assert.match(error.hint, /repeat the same call/)
})

test('tool handlers surface actionable proxy errors end to end', async t => {
  const originalFetch = globalThis.fetch
  const originalEnvKey = process.env.MICROLINK_API_KEY

  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnvKey === undefined) delete process.env.MICROLINK_API_KEY
    else process.env.MICROLINK_API_KEY = originalEnvKey
  })

  delete process.env.MICROLINK_API_KEY
  globalThis.fetch = async () =>
    new Response(JSON.stringify(PROXY_ERROR_BODY), {
      status: 400,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    })

  const handlers = {}
  metadata({
    registerTool: (name, _config, handler) => {
      handlers[name] = handler
    }
  })

  const res = await handlers.microlink_metadata(
    { url: 'https://www.autoscout24.es/lst/volkswagen/golf' },
    {}
  )

  assert.equal(res.isError, true)
  assert.equal(res.structuredContent, undefined)
  const error = JSON.parse(res.content[0].text)
  assert.equal(error.code, 'EPROXYNEEDED')
  assert.equal(error.reason, 'upgrade_required')
  assert.match(error.message, /antibot protection/)
})

const eauthFromHandler = async (t, args, extra) => {
  const originalFetch = globalThis.fetch
  const originalEnvKey = process.env.MICROLINK_API_KEY

  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnvKey === undefined) delete process.env.MICROLINK_API_KEY
    else process.env.MICROLINK_API_KEY = originalEnvKey
  })

  process.env.MICROLINK_API_KEY = 'env_rejected_key'
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ...EAUTH_BODY, statusCode: undefined }), {
      status: 403,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    })

  const handlers = {}
  metadata({
    registerTool: (name, _config, handler) => {
      handlers[name] = handler
    }
  })

  const res = await handlers.microlink_metadata(
    { url: 'https://example.com', ...args },
    extra
  )
  return JSON.parse(res.content[0].text)
}

test('an EAUTH for a key sent as an x-api-key header says to remove the header', async t => {
  const error = await eauthFromHandler(
    t,
    {},
    {
      requestInfo: { headers: { 'x-api-key': 'header_rejected_key' } }
    }
  )

  assert.equal(error.code, 'EAUTH')
  assert.match(error.hint, /remove that header/)
})

test('an EAUTH for a key sent as an Authorization Bearer header says to remove the header', async t => {
  const error = await eauthFromHandler(
    t,
    {},
    {
      requestInfo: { headers: { authorization: 'Bearer header_rejected_key' } }
    }
  )

  assert.equal(error.code, 'EAUTH')
  assert.match(error.hint, /remove that header/)
})

test('an EAUTH for a stdio key from the environment does not mention headers', async t => {
  const error = await eauthFromHandler(t, {}, {})

  assert.equal(error.code, 'EAUTH')
  assert.doesNotMatch(error.hint, /header/)
  assert.match(error.hint, /microlink_login/)
})

test('an EAUTH for an apiKey argument does not blame the header it overrode', async t => {
  const error = await eauthFromHandler(
    t,
    { apiKey: 'input_rejected_key' },
    {
      requestInfo: { headers: { 'x-api-key': 'header_key' } }
    }
  )

  assert.equal(error.code, 'EAUTH')
  assert.doesNotMatch(error.hint, /header/)
})

const API_UPGRADE_MESSAGES = {
  'The function exceeded the 10s free plan timeout. Upgrade to pro for up to 1.5s with retries.':
    'The function exceeded the 10s free plan timeout.',
  'Function exceeded the 128MB free plan memory limit. Upgrade to pro for 1024MB.':
    'Function exceeded the 128MB free plan memory limit.',
  'Function code exceeds the 10000 bytes free plan limit. Upgrade to pro for larger functions.':
    'Function code exceeds the 10000 bytes free plan limit.',
  'Function attempted a cross-origin network request. Upgrade to pro for outgoing requests in functions.':
    'Function attempted a cross-origin network request.',
  'Function set a custom user agent or request headers. Upgrade to pro for custom headers in functions.':
    'Function set a custom user agent or request headers.',
  'Function used page.goal or page.extract with an instruction. Upgrade to pro for AI agents in functions.':
    'Function used page.goal or page.extract with an instruction.',
  'The request exceeded the 28s free plan limit. Upgrade to pro for up to 60s.':
    'The request exceeded the 28s free plan limit.',
  'Too many concurrent function executions (limit: 1). Upgrade to pro for higher concurrency.':
    'Too many concurrent function executions (limit: 1).',
  'The URL `https://example.com` uses antibot protection. Upgrade to a PRO plan.':
    'The URL `https://example.com` uses antibot protection.',
  'The URL `https://example.com` shows its price and availability only to visitors in ES, so it needs a proxy there. Upgrade to a PRO plan.':
    'The URL `https://example.com` shows its price and availability only to visitors in ES, so it needs a proxy there.',
  'Too many concurrent requests (limit: 2). Wait for one to finish or upgrade to a PRO plan.':
    'Too many concurrent requests (limit: 2). Wait for one to finish.',
  'Too many concurrent requests (limit: 2). Wait for one to finish or upgrade to pro for up to 1.5x throughput.':
    'Too many concurrent requests (limit: 2). Wait for one to finish.',
  'Your daily rate limit has been reached. Upgrade to a PRO plan.':
    'Your daily rate limit has been reached.',
  'Your daily rate limit has been reached. Upgrade to a PRO plan. It resets at midnight UTC.':
    'Your daily rate limit has been reached. It resets at midnight UTC.',
  'Wait for one to finish or upgrade to a PRO plan. Retry in a second.':
    'Wait for one to finish. Retry in a second.',
  'The animated screenshot did not finish within the 30s free plan limit. Upgrade to a plan.':
    'The animated screenshot did not finish within the 30s free plan limit.',
  'Your daily rate limit has been reached. Upgrade to a PRO plan!':
    'Your daily rate limit has been reached.',
  'Your daily rate limit has been reached. Upgrade to a PRO plan! It resets at midnight UTC.':
    'Your daily rate limit has been reached. It resets at midnight UTC.',
  'Your daily rate limit has been reached. Upgrade to a PRO plan':
    'Your daily rate limit has been reached.',
  'Wait for one to finish or upgrade to a PRO plan? Retry in a second.':
    'Wait for one to finish? Retry in a second.',
  'Your daily rate limit has been reached.\nUpgrade to a PRO plan.':
    'Your daily rate limit has been reached.',
  'Wait for one to finish\nor upgrade to a PRO plan.': 'Wait for one to finish.'
}

const errorPayload = (body, context) =>
  JSON.parse(asErrorResult(apiError(body), context).content[0].text)

const messageOf = (message, context) =>
  errorPayload({ status: 'fail', code: 'EFAIL', message }, context).message

const remoteMessageOf = message => messageOf(message, { hints: 'remote' })

test('remote errors keep the limit the API states and drop its upgrade prompt', () => {
  for (const [message, limit] of Object.entries(API_UPGRADE_MESSAGES)) {
    assert.equal(remoteMessageOf(message), limit)

    const fromDetails = errorPayload(
      {
        status: 'fail',
        code: 'EFAIL',
        message: 'Failed.',
        data: { url: message, attempts: 2 }
      },
      { hints: 'remote' }
    )
    assert.deepEqual(fromDetails.details, { url: limit, attempts: 2 })
  }
})

test('a remote error whose whole message is an upgrade prompt does not fall back to it', () => {
  assert.doesNotMatch(remoteMessageOf('Upgrade to a PRO plan.'), /upgrade/i)
})

test('remote errors keep a sentence about an upgrade that is not a plan', () => {
  for (const message of [
    'The site upgrade to HTTP/2 broke the page. Retry later.',
    'Upgrade to HTTP/2 failed. Retry later.',
    'The page asks visitors to upgrade to a premium browser.',
    'The server refused HTTP/1.1. Retry or upgrade to HTTP/2.',
    'Upgrade to professional mode failed. Retry later.',
    'The window closed. Wait or upgrade to a planned window.'
  ]) {
    assert.equal(remoteMessageOf(message), message)
  }
})

test('a remote error keeps a message the API sends as an object', () => {
  const message = { cause: 'Upgrade to a PRO plan.' }
  assert.deepEqual(remoteMessageOf(message), message)
})

const SCRUB_BUDGET_MS = 250

test('a long remote error with no sentence end is scrubbed in linear time', () => {
  for (const message of [
    ' or upgrade to pro'.repeat(8000),
    ' Upgrade to pro'.repeat(10000),
    `${' '.repeat(150_000)}x`
  ]) {
    const started = performance.now()
    remoteMessageOf(message)
    assert.ok(performance.now() - started < SCRUB_BUDGET_MS)
  }
})

test('local errors keep the upgrade prompt the API sends', () => {
  for (const message of Object.keys(API_UPGRADE_MESSAGES)) {
    assert.equal(messageOf(message), message)
  }
})

const FIREWALL_PAGE =
  '<!DOCTYPE html>\n<html><head><title>Attention Required! | Cloudflare</title></head><body><h1>Sorry, you have been blocked</h1><span id="cf-footer-ip">203.0.113.7</span></body></html>'

test('a firewall block on the API is named, actionable, and carries no HTML', () => {
  const error = new MicrolinkError({
    status: 'error',
    code: 'EFATALCLIENT',
    message: FIREWALL_PAGE,
    data: { url: FIREWALL_PAGE },
    statusCode: 403,
    url: 'https://pro.microlink.io/?url=https%3A%2F%2Fexample.com'
  })
  const result = asErrorResult(error)
  const text = result.content[0].text
  const payload = JSON.parse(text)

  assert.equal(result.isError, true)
  assert.equal(payload.reason, 'firewall_blocked')
  assert.match(
    payload.message,
    /firewall in front of the Microlink API blocked this request \(403 block page\)/
  )
  assert.match(payload.hint, /`catch \{` with no binding/)
  assert.match(
    payload.hint,
    /the trigger is unknown: do not retry the same parameters/
  )
  assert.match(payload.hint, /microlink_function/)
  assert.equal(payload.statusCode, 403)
  assert.equal(payload.details, undefined)
  assert.doesNotMatch(text, /DOCTYPE|203\.0\.113\.7/)
})

test('an EAUTH 403 keeps its invalid-key guidance', () => {
  const result = asErrorResult(apiError(EAUTH_BODY))
  const payload = JSON.parse(result.content[0].text)

  assert.equal(payload.reason, 'invalid_api_key')
})

const fatalClientError = (statusCode, html) =>
  new MicrolinkError({
    status: 'error',
    code: 'EFATALCLIENT',
    message: html,
    data: { url: html },
    statusCode,
    url: 'https://pro.microlink.io/?url=https%3A%2F%2Fexample.com'
  })

test('a 2xx page that is not JSON keeps its status and stays out of the details', () => {
  const page = `<html>${'a'.repeat(5 * 1024 * 1024)}</html>`
  const error = new MicrolinkError({
    status: 'error',
    code: 'EFATALCLIENT',
    message: `${page.slice(0, 1_000)}…`,
    data: { url: page },
    statusCode: 200,
    url: 'https://pro.microlink.io/?url=https%3A%2F%2Fexample.com'
  })
  const payload = JSON.parse(asErrorResult(error).content[0].text)

  assert.equal(payload.code, 'EFATALCLIENT')
  assert.equal(payload.statusCode, 200)
  assert.equal(payload.message, `${page.slice(0, 1_000)}…`)
  assert.equal(payload.details, undefined)
})

test('either Cloudflare firewall phrase alone is enough to name the block', () => {
  for (const page of [
    '<html><title>Attention Required! | Cloudflare</title></html>',
    '<html><h1>Sorry, you have been blocked</h1></html>'
  ]) {
    const payload = JSON.parse(
      asErrorResult(fatalClientError(403, page)).content[0].text
    )
    assert.equal(payload.reason, 'firewall_blocked', page)
  }
})

test('an EFATALCLIENT 403 with another HTML page is not called a firewall block', () => {
  const page = '<html><title>502 Bad Gateway</title></html>'
  const payload = JSON.parse(
    asErrorResult(fatalClientError(403, page)).content[0].text
  )

  assert.notEqual(payload.reason, 'firewall_blocked')
  assert.match(payload.message, /502 Bad Gateway/)
})

test('the firewall page on a status other than 403 is not called a firewall block', () => {
  const payload = JSON.parse(
    asErrorResult(fatalClientError(500, FIREWALL_PAGE)).content[0].text
  )

  assert.notEqual(payload.reason, 'firewall_blocked')
})

test('a JSON 403 that quotes a Cloudflare title keeps its own guidance', () => {
  const result = asErrorResult(
    apiError({
      ...PROXY_ERROR_BODY,
      statusCode: 403,
      message:
        'The target answered "Attention Required! | Cloudflare". Upgrade to a PRO plan.',
      data: {
        url: 'The target answered "Attention Required! | Cloudflare". Upgrade to a PRO plan.'
      }
    })
  )
  const payload = JSON.parse(result.content[0].text)

  assert.equal(payload.reason, 'upgrade_required')
  assert.equal(payload.capability, 'proxy')
})
