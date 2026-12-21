import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { RECIPES } from 'microlink.io/recipes'

import { login, resetLogins } from '../src/dashboard-login.js'
import { resolveApiKey } from '../src/microlink-client.js'
import { outputSchemas } from '../src/output-schemas.js'
import { signIn } from '../src/tools/login.js'
import { configFile, savedApiKey, writeSavedApiKey } from './saved-config.js'

const CONNECT_TOKEN = 'connect_secret'
const ONLY_KEY = { label: 'default', maskedKey: 'ml_…aaaa', apiKey: 'ml_only' }
const PRODUCTION_KEY = {
  label: 'production',
  maskedKey: 'ml_pr…',
  apiKey: 'ml_production'
}
const STAGING_KEY = {
  label: 'staging',
  maskedKey: 'ml_st…',
  apiKey: 'ml_staging'
}

let tail = Promise.resolve()

function serial (name, fn) {
  test(name, async t => {
    const previous = tail
    let release
    tail = new Promise(resolve => {
      release = resolve
    })
    await previous
    rmSync(configFile(), { force: true })
    try {
      await fn(t)
    } finally {
      resetLogins()
      rmSync(configFile(), { force: true })
      release()
    }
  })
}

const handler = captureTool(signIn).microlink_login

test('the login description names every tool that needs a key', () => {
  let description
  signIn({
    registerTool: (_name, config) => {
      description = config.description
    }
  })
  const runsFunction = Object.entries(RECIPES)
    .filter(([, actions]) =>
      Object.values(actions).some(({ method }) => method === 'function')
    )
    .map(([site]) => (site === 'page' ? 'load_metrics' : site))
  for (const tool of ['search', 'function', ...runsFunction]) {
    assert.ok(description.includes(`\`microlink_${tool}\``), tool)
  }
})

function captureTool (registerTool) {
  const handlers = {}
  registerTool({
    registerTool: (name, _config, toolHandler) => {
      handlers[name] = toolHandler
    }
  })
  return handlers
}

async function callLogin (input = {}) {
  const result = await handler(input, {})
  return {
    result,
    data: result.structuredContent?.data,
    error: result.isError ? JSON.parse(result.content[0].text) : undefined,
    text: result.content[0].text
  }
}

function jsonResponse (body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function stubDashboard (t, respond) {
  const originalFetch = globalThis.fetch
  const requests = []
  t.after(() => {
    globalThis.fetch = originalFetch
  })
  globalThis.fetch = async (input, options) => {
    const url = String(input)
    if (url.startsWith('http://127.0.0.1:')) {
      return originalFetch(input, options)
    }
    requests.push({ url, options })
    return respond(url, options)
  }
  return requests
}

function postConnect (connectUrl, body) {
  const url = new URL(connectUrl)
  return fetch(`http://127.0.0.1:${url.searchParams.get('port')}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: url.origin },
    body: JSON.stringify({ state: url.searchParams.get('state'), ...body })
  })
}

async function pollUntil (sessionId, expectedState) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const polled = await callLogin({ sessionId })
    if (polled.error || polled.data.state === expectedState) return polled
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error(`login never reached ${expectedState}`)
}

async function signInWith (t, keysBody) {
  const requests = stubDashboard(t, () => jsonResponse(keysBody))
  const started = await callLogin()
  const callback = await postConnect(started.data.connectUrl, {
    token: CONNECT_TOKEN
  })
  assert.equal(callback.status, 204)
  return { requests, started }
}

test('microlink_login saves a key, so it is not annotated read-only', () => {
  let annotations
  signIn({
    registerTool: (_name, config) => {
      annotations = config.annotations
    }
  })

  assert.deepEqual(annotations, {
    title: 'Sign in to Microlink',
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: true
  })
})

serial(
  'microlink_login opens a dashboard Connect URL with no plan',
  async t => {
    const requests = stubDashboard(t, () => jsonResponse({}))

    const { result, data } = await callLogin()

    outputSchemas.login.parse(data)
    assert.equal(result.isError, false)
    assert.equal(requests.length, 0)
    assert.match(data.sessionId, /^ln_/)
    assert.equal(data.state, 'open')
    const url = new URL(data.connectUrl)
    assert.equal(url.origin, 'https://dashboard.microlink.io')
    assert.equal(url.pathname, '/connect')
    assert.match(url.searchParams.get('port'), /^[0-9]+$/)
    assert.match(url.searchParams.get('state'), /^[0-9a-f]{32}$/)
    assert.equal(url.searchParams.has('plan'), false)
    assert.ok(data.expiresAt > Date.now() / 1000)

    const polled = await callLogin({ sessionId: data.sessionId })
    assert.equal(polled.data.state, 'open')
    assert.equal(polled.data.connectUrl, data.connectUrl)
  }
)

serial(
  'a single key is fetched with the Connect token, saved, and never returned',
  async t => {
    const { requests, started } = await signInWith(t, { keys: [ONLY_KEY] })

    const ready = await pollUntil(started.data.sessionId, 'ready')

    outputSchemas.login.parse(ready.data)
    assert.deepEqual(ready.data, {
      sessionId: started.data.sessionId,
      state: 'ready',
      label: 'default',
      maskedKey: 'ml_…aaaa',
      configPath: configFile()
    })
    assert.equal(
      requests[0].url,
      'https://dashboard.microlink.io/api/v1/connect/keys'
    )
    assert.equal(
      requests[0].options.headers.authorization,
      `Bearer ${CONNECT_TOKEN}`
    )
    assert.equal(savedApiKey(), 'ml_only')
    assert.equal(ready.text.includes('ml_only'), false)
    assert.equal(ready.text.includes(CONNECT_TOKEN), false)
  }
)

serial('the keys endpoint may answer a bare array', async t => {
  const { started } = await signInWith(t, [ONLY_KEY])

  await pollUntil(started.data.sessionId, 'ready')

  assert.equal(savedApiKey(), 'ml_only')
})

serial(
  'several keys wait for the human to choose one by label or maskedKey',
  async t => {
    const { started } = await signInWith(t, {
      keys: [PRODUCTION_KEY, STAGING_KEY]
    })
    const { sessionId } = started.data

    const choose = await pollUntil(sessionId, 'choose')
    outputSchemas.login.parse(choose.data)
    assert.deepEqual(choose.data.keys, [
      { label: 'production', maskedKey: 'ml_pr…' },
      { label: 'staging', maskedKey: 'ml_st…' }
    ])
    assert.equal(choose.text.includes('ml_production'), false)
    assert.equal(choose.text.includes('ml_staging'), false)
    assert.equal(savedApiKey(), undefined)

    const wrong = await callLogin({ sessionId, key: 'nope' })
    assert.equal(wrong.error.reason, 'unknown_api_key')
    assert.deepEqual(wrong.error.keys, choose.data.keys)
    assert.equal(wrong.text.includes('ml_staging'), false)

    const picked = await callLogin({ sessionId, key: 'ml_st…' })
    assert.equal(picked.data.state, 'ready')
    assert.equal(picked.data.label, 'staging')
    assert.equal(savedApiKey(), 'ml_staging')
  }
)

serial(
  'a key that matches several API keys is refused instead of saving the first',
  async t => {
    const { started } = await signInWith(t, {
      keys: [
        { label: 'primary', apiKey: 'ml_shared_prefix_one' },
        { label: 'backup', apiKey: 'ml_shared_prefix_two' }
      ]
    })
    const { sessionId } = started.data

    const choose = await pollUntil(sessionId, 'choose')
    assert.deepEqual(choose.data.keys, [
      { label: 'primary', maskedKey: 'ml_sh…' },
      { label: 'backup', maskedKey: 'ml_sh…' }
    ])

    const ambiguous = await callLogin({ sessionId, key: 'ml_sh…' })
    assert.equal(ambiguous.error.reason, 'ambiguous_api_key')
    assert.deepEqual(ambiguous.error.keys, choose.data.keys)
    assert.equal(ambiguous.text.includes('ml_shared_prefix'), false)
    assert.equal(savedApiKey(), undefined)

    const picked = await callLogin({ sessionId, key: 'backup' })
    assert.equal(picked.data.state, 'ready')
    assert.equal(savedApiKey(), 'ml_shared_prefix_two')
  }
)

serial(
  'a key without a dashboard mask is masked like the dashboard, by its first five characters',
  async t => {
    const { started } = await signInWith(t, {
      keys: [{ label: 'raw', apiKey: 'ml_raw_secret_9z9z' }]
    })

    const ready = await pollUntil(started.data.sessionId, 'ready')

    assert.equal(ready.data.maskedKey, 'ml_ra…')
    assert.equal(ready.text.includes('ml_raw_secret'), false)
  }
)

serial('an account without keys explains how to get one', async t => {
  const { started } = await signInWith(t, { keys: [] })

  const failed = await pollUntil(started.data.sessionId, 'never')

  assert.equal(failed.result.isError, true)
  assert.equal(failed.error.reason, 'no_api_keys')
  assert.match(failed.error.hint, /signup/)
  assert.match(failed.error.hint, /microlink_create_checkout_session/)
  assert.equal(savedApiKey(), undefined)
})

serial('a rejected Connect token surfaces the dashboard error', async t => {
  stubDashboard(t, () => jsonResponse({ error: 'Invalid token' }, 401))
  const started = await callLogin()
  await postConnect(started.data.connectUrl, { token: CONNECT_TOKEN })

  const failed = await pollUntil(started.data.sessionId, 'never')

  assert.equal(failed.error.message, 'Invalid token')
  assert.equal(failed.error.statusCode, 401)
  assert.match(failed.error.hint, /without arguments to start a new login/)
  assert.equal(savedApiKey(), undefined)
})

serial('a network failure fetching keys tells the agent to retry', async t => {
  stubDashboard(t, () => {
    throw new TypeError('fetch failed')
  })
  const started = await callLogin()
  await postConnect(started.data.connectUrl, { token: CONNECT_TOKEN })

  const failed = await pollUntil(started.data.sessionId, 'never')

  assert.equal(failed.error.message, 'fetch failed')
  assert.equal(failed.error.reason, 'dashboard_request_failed')
  assert.match(failed.error.hint, /^Check network access/)
})

serial('a second Connect callback is refused', async t => {
  const { started } = await signInWith(t, { keys: [ONLY_KEY] })

  const again = await postConnect(started.data.connectUrl, {
    token: CONNECT_TOKEN
  }).catch(error => error)

  assert.equal(again.status, 409)
})

serial('an unanswered login expires and closes its listener', async t => {
  withConnectTimeout(t, 30)
  stubDashboard(t, () => jsonResponse({ keys: [ONLY_KEY] }))
  const started = await callLogin()

  await new Promise(resolve => setTimeout(resolve, 80))
  const polled = await callLogin({ sessionId: started.data.sessionId })

  assert.equal(polled.data.state, 'expired')
  const late = await postConnect(started.data.connectUrl, {
    token: CONNECT_TOKEN
  }).catch(error => error)
  assert.ok(late instanceof Error)
  assert.equal(savedApiKey(), undefined)
})

function withConnectTimeout (t, ms) {
  const previous = process.env.MICROLINK_CONNECT_TIMEOUT_MS
  process.env.MICROLINK_CONNECT_TIMEOUT_MS = String(ms)
  t.after(() => {
    if (previous == null) delete process.env.MICROLINK_CONNECT_TIMEOUT_MS
    else process.env.MICROLINK_CONNECT_TIMEOUT_MS = previous
  })
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

serial(
  'a login past its deadline while fetching keys never reports expired and then saves',
  async t => {
    withConnectTimeout(t, 150)
    let releaseKeys
    stubDashboard(t, async () => {
      await new Promise(resolve => {
        releaseKeys = resolve
      })
      return jsonResponse({ keys: [ONLY_KEY] })
    })
    const started = await callLogin()
    await postConnect(started.data.connectUrl, { token: CONNECT_TOKEN })
    await sleep(200)

    const inFlight = await callLogin({ sessionId: started.data.sessionId })
    assert.equal(inFlight.data.state, 'open')

    releaseKeys()
    const ready = await pollUntil(started.data.sessionId, 'ready')
    assert.equal(ready.data.state, 'ready')
    assert.equal(savedApiKey(), 'ml_only')
  }
)

serial('choosing a key gets its own window after a late approval', async t => {
  withConnectTimeout(t, 200)
  stubDashboard(t, () => jsonResponse({ keys: [PRODUCTION_KEY, STAGING_KEY] }))
  const started = await callLogin()
  await sleep(150)
  await postConnect(started.data.connectUrl, { token: CONNECT_TOKEN })
  const choose = await pollUntil(started.data.sessionId, 'choose')
  assert.ok(choose.data.expiresAt >= started.data.expiresAt)

  await sleep(100)
  const picked = await callLogin({
    sessionId: started.data.sessionId,
    key: 'production'
  })

  assert.equal(picked.data.state, 'ready')
  assert.equal(savedApiKey(), 'ml_production')
})

serial(
  'an unwritable config fails the login as config_write_failed, not a network error',
  async t => {
    const configDir = dirname(configFile())
    mkdirSync(configDir, { recursive: true })
    chmodSync(configDir, 0o500)
    t.after(() => chmodSync(configDir, 0o700))
    const { started } = await signInWith(t, { keys: [ONLY_KEY] })

    const failed = await pollUntil(started.data.sessionId, 'never')

    assert.equal(failed.error.reason, 'config_write_failed')
    assert.match(failed.error.message, /EACCES/)
    assert.match(failed.error.hint, /microlink login/)
    assert.match(failed.error.hint, /without arguments to start a new login/)
    assert.doesNotMatch(failed.error.hint, /poll this checkout/)
    assert.equal(failed.text.includes('ml_only'), false)
  }
)

serial(
  'a key shorter than fifteen characters is not revealed by its mask',
  async t => {
    const { started } = await signInWith(t, {
      keys: [
        { label: 'x', apiKey: 'abc' },
        { label: 'fourteen', apiKey: 'abcdefghijklmn' },
        { label: 'fifteen', apiKey: 'abcdefghijklmno' }
      ]
    })

    const choose = await pollUntil(started.data.sessionId, 'choose')

    assert.deepEqual(choose.data.keys, [
      { label: 'x', maskedKey: '…' },
      { label: 'fourteen', maskedKey: '…' },
      { label: 'fifteen', maskedKey: 'abcde…' }
    ])
  }
)

serial(
  'malformed key entries are skipped and missing fields get defaults',
  async t => {
    const { started } = await signInWith(t, {
      keys: [
        null,
        { label: 'numeric', apiKey: 42 },
        { label: 'empty', apiKey: '' },
        { apiKey: 'ml_unlabeled_secret', maskedKey: '' }
      ]
    })

    const ready = await pollUntil(started.data.sessionId, 'ready')

    assert.equal(ready.data.label, 'default')
    assert.equal(ready.data.maskedKey, 'ml_un…')
    assert.equal(savedApiKey(), 'ml_unlabeled_secret')
  }
)

serial('a keys response without a keys list means no keys', async t => {
  const { started } = await signInWith(t, { keys: 'ml_not_a_list' })

  const failed = await pollUntil(started.data.sessionId, 'never')

  assert.equal(failed.error.reason, 'no_api_keys')
  assert.equal(savedApiKey(), undefined)
})

serial('a key passed before the human signs in is ignored', async t => {
  stubDashboard(t, () => jsonResponse({ keys: [PRODUCTION_KEY] }))
  const started = await callLogin()

  const polled = await callLogin({
    sessionId: started.data.sessionId,
    key: 'production'
  })

  assert.equal(polled.data.state, 'open')
  assert.equal(savedApiKey(), undefined)
})

serial(
  'an unanswered choice expires and a late pick saves nothing',
  async t => {
    withConnectTimeout(t, 100)
    const { started } = await signInWith(t, {
      keys: [PRODUCTION_KEY, STAGING_KEY]
    })
    const { sessionId } = started.data
    await pollUntil(sessionId, 'choose')

    await sleep(150)
    const expired = await callLogin({ sessionId })
    const late = await callLogin({ sessionId, key: 'production' })

    assert.deepEqual(expired.data, { sessionId, state: 'expired' })
    assert.equal(late.data.state, 'expired')
    assert.equal(savedApiKey(), undefined)
  }
)

serial(
  'a poll past the deadline expires the login before its timer fires',
  async t => {
    withConnectTimeout(t, 30)
    const listenWithoutTimer = async () => ({ port: 1, close: () => {} })
    const started = await login({ listen: listenWithoutTimer })

    await sleep(50)
    const polled = await login({ sessionId: started.sessionId })

    assert.equal(polled.state, 'expired')
  }
)

serial(
  'a Connect callback that finishes after the deadline is refused',
  async t => {
    withConnectTimeout(t, 30)
    let deliverToken
    const listenWithoutTimer = async ({ onToken }) => {
      deliverToken = onToken
      return { port: 1, close: () => {} }
    }
    stubDashboard(t, () => jsonResponse({ keys: [ONLY_KEY] }))
    const started = await login({ listen: listenWithoutTimer })

    await sleep(50)
    const accepted = deliverToken({ token: CONNECT_TOKEN })
    await sleep(20)
    const polled = await login({ sessionId: started.sessionId })

    assert.equal(accepted, false)
    assert.equal(polled.state, 'expired')
    assert.equal(savedApiKey(), undefined)
  }
)

serial('a failed login stays failed past its deadline', async t => {
  withConnectTimeout(t, 100)
  const { started } = await signInWith(t, { keys: [] })
  await pollUntil(started.data.sessionId, 'never')

  await sleep(150)
  const failed = await callLogin({ sessionId: started.data.sessionId })

  assert.equal(failed.error.reason, 'no_api_keys')
})

serial(
  'choosing a key with an unwritable config fails as config_write_failed',
  async t => {
    const { started } = await signInWith(t, {
      keys: [PRODUCTION_KEY, STAGING_KEY]
    })
    const { sessionId } = started.data
    await pollUntil(sessionId, 'choose')
    const configDir = dirname(configFile())
    mkdirSync(configDir, { recursive: true })
    chmodSync(configDir, 0o500)
    t.after(() => chmodSync(configDir, 0o700))

    const picked = await callLogin({ sessionId, key: 'production' })
    const polled = await callLogin({ sessionId })

    assert.equal(picked.error.reason, 'config_write_failed')
    assert.equal(picked.text.includes('ml_production'), false)
    assert.equal(polled.error.reason, 'config_write_failed')
  }
)

test('a pending login does not keep the process alive', () => {
  const loginModule = fileURLToPath(
    new URL('../src/dashboard-login.js', import.meta.url)
  )
  const child = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { login } from ${JSON.stringify(loginModule)}; await login()`
    ],
    {
      env: { ...process.env, MICROLINK_CONNECT_TIMEOUT_MS: '60000' },
      timeout: 10000
    }
  )

  assert.equal(child.signal, null)
  assert.equal(child.status, 0)
})

serial('an unknown login session explains how to recover', async t => {
  stubDashboard(t, () => jsonResponse({}))

  const { error } = await callLogin({ sessionId: 'ln_missing' })

  assert.equal(error.reason, 'unknown_login_session')
  assert.match(error.hint, /without arguments/)
})

serial('key without sessionId fails input validation', async t => {
  stubDashboard(t, () => jsonResponse({}))

  const { error } = await callLogin({ key: 'production' })

  assert.equal(error.message, 'Input validation failed.')
  assert.deepEqual(error.issues[0].path, ['key'])
})

serial(
  'a dashboard login beats a stale MICROLINK_API_KEY on the next tool call',
  async t => {
    const previous = process.env.MICROLINK_API_KEY
    process.env.MICROLINK_API_KEY = 'stale123'
    t.after(() => {
      if (previous == null) delete process.env.MICROLINK_API_KEY
      else process.env.MICROLINK_API_KEY = previous
    })

    assert.equal(resolveApiKey(), 'stale123')

    const { started } = await signInWith(t, { keys: [ONLY_KEY] })
    await pollUntil(started.data.sessionId, 'ready')

    assert.equal(resolveApiKey(), 'ml_only')
    assert.equal(resolveApiKey(undefined, 'header_key'), 'header_key')
    assert.equal(resolveApiKey('input_key', 'header_key'), 'input_key')
  }
)

serial('a key saved by `microlink login` is used without any env', async t => {
  const previous = process.env.MICROLINK_API_KEY
  delete process.env.MICROLINK_API_KEY
  t.after(() => {
    if (previous != null) process.env.MICROLINK_API_KEY = previous
  })

  assert.equal(resolveApiKey(), undefined)
  writeSavedApiKey('ml_from_cli')
  assert.equal(resolveApiKey(), 'ml_from_cli')
})
