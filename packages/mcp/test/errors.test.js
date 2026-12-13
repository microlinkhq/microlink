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

test('EINTEGRATION points to the PRO plan requirement', () => {
  const result = asErrorResult(
    apiError({
      status: 'fail',
      data: { url: 'You need a pro plan for using integrations.' },
      more: 'https://microlink.io/eintegration',
      code: 'EINTEGRATION',
      message: GENERIC_API_MESSAGE
    })
  )
  const error = JSON.parse(result.content[0].text)

  assert.equal(error.message, 'You need a pro plan for using integrations.')
  assert.equal(error.code, 'EINTEGRATION')
  assert.equal(error.reason, 'upgrade_required')
  assert.equal(error.capability, 'integration')
  assert.equal(error.upgrade.url, 'https://microlink.io/#pricing')
  assert.match(error.hint, /PRO plan/)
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
