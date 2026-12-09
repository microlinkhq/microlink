import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'

import {
  createCheckoutSession,
  resetCheckoutHandshakes
} from '../src/dashboard-client.js'
import { outputSchemas } from '../src/output-schemas.js'
import { checkoutCreate } from '../src/tools/create-checkout-session.js'
import { checkoutStatus } from '../src/tools/get-checkout-session.js'
import { plans } from '../src/tools/list-plans.js'
import { configFile, savedApiKey, writeSavedApiKey } from './saved-config.js'

let tail = Promise.resolve()

function serial (name, fn) {
  test(name, async t => {
    const previous = tail
    let release
    tail = new Promise(resolve => {
      release = resolve
    })
    await previous
    try {
      await fn(t)
    } finally {
      resetCheckoutHandshakes()
      release()
    }
  })
}

async function pollUntilState (sessionId, expectedState) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const polled = await status({ sessionId })
    if (polled.structuredContent?.data?.state === expectedState) return polled
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error(`checkout never reached ${expectedState}`)
}

function forgetSavedApiKey (t) {
  rmSync(configFile(), { force: true })
  t.after(() => rmSync(configFile(), { force: true }))
}

function captureTool (registerTool) {
  const handlers = {}
  registerTool({
    registerTool: (name, _config, handler) => {
      handlers[name] = handler
    }
  })
  return handlers
}

function jsonResponse (body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function stubFetch (t, implementation) {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })
  globalThis.fetch = async (input, options) => {
    const url = String(input)
    if (
      url.startsWith('http://127.0.0.1:') ||
      url.startsWith('http://localhost:')
    ) {
      return originalFetch(input, options)
    }
    return implementation(input, options)
  }
}

function create (input) {
  return captureTool(checkoutCreate).microlink_create_checkout_session(
    input,
    {}
  )
}

function status (input) {
  return captureTool(checkoutStatus).microlink_get_checkout_session(input, {})
}

function postConnect (connectUrl, body, origin = new URL(connectUrl).origin) {
  const url = new URL(connectUrl)
  const port = url.searchParams.get('port')
  return fetch(`http://127.0.0.1:${port}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({
      state: url.searchParams.get('state'),
      ...body
    })
  })
}

serial('microlink_list_plans returns the sellable plan catalog', async t => {
  const catalog = {
    plans: [{ id: 'pro', limit: 100000, price: 20, currency: 'usd' }]
  }
  let request
  stubFetch(t, async (input, options) => {
    request = { input, options }
    return jsonResponse(catalog)
  })

  const result = await captureTool(plans).microlink_list_plans({}, {})

  assert.equal(request.input, 'https://dashboard.microlink.io/api/v1/plans')
  assert.deepEqual(request.options, {})
  assert.deepEqual(result.structuredContent.data, catalog)
})

serial(
  'microlink_create_checkout_session returns a connect URL and no checkout yet',
  async t => {
    let calls = 0
    stubFetch(t, async () => {
      calls++
      return jsonResponse({})
    })

    const result = await create({ planId: 'pro' })
    const data = result.structuredContent.data

    outputSchemas.create_checkout_session.parse(data)
    assert.equal(result.isError, false)
    assert.equal(calls, 0)
    assert.match(data.sessionId, /^hs_/)
    assert.match(data.idempotencyKey, /^[0-9a-f-]{36}$/)
    const url = new URL(data.connectUrl)
    assert.equal(url.origin, 'https://dashboard.microlink.io')
    assert.equal(url.pathname, '/connect')
    assert.equal(url.searchParams.get('plan'), 'pro')
    assert.match(url.searchParams.get('port'), /^[0-9]+$/)
    assert.match(url.searchParams.get('state'), /^[0-9a-f]{32}$/)
    assert.equal(data.checkoutUrl, undefined)
  }
)

serial(
  'microlink_create_checkout_session rejects email and missing planId',
  async t => {
    let calls = 0
    stubFetch(t, async () => {
      calls++
      return jsonResponse({})
    })

    const emailed = await create({ email: 'agent@example.com', planId: 'pro' })
    const missing = await create({})

    assert.equal(emailed.isError, true)
    assert.match(emailed.content[0].text, /email/)
    assert.equal(missing.isError, true)
    assert.equal(calls, 0)
  }
)

serial(
  'microlink_create_checkout_session reuses an in-flight idempotency key',
  async t => {
    stubFetch(t, async () => jsonResponse({}))

    const first = await create({
      planId: 'pro',
      idempotencyKey: 'logical-call-123'
    })
    const second = await create({
      planId: 'pro',
      idempotencyKey: 'logical-call-123'
    })

    assert.equal(
      second.structuredContent.data.connectUrl,
      first.structuredContent.data.connectUrl
    )
    assert.equal(
      second.structuredContent.data.sessionId,
      first.structuredContent.data.sessionId
    )

    const conflict = await create({
      planId: 'starter',
      idempotencyKey: 'logical-call-123'
    })
    const error = JSON.parse(conflict.content[0].text)
    assert.equal(conflict.isError, true)
    assert.equal(error.reason, 'idempotency_conflict')
    assert.equal(error.idempotencyKey, 'logical-call-123')
  }
)

serial(
  'concurrent creates with one idempotency key share a handshake',
  async t => {
    stubFetch(t, async () => jsonResponse({}))

    const [first, second] = await Promise.all([
      create({ planId: 'pro', idempotencyKey: 'logical-call-123' }),
      create({ planId: 'pro', idempotencyKey: 'logical-call-123' })
    ])

    assert.equal(first.isError, false)
    assert.equal(second.isError, false)
    assert.equal(
      second.structuredContent.data.connectUrl,
      first.structuredContent.data.connectUrl
    )
    assert.equal(
      second.structuredContent.data.sessionId,
      first.structuredContent.data.sessionId
    )
  }
)

serial(
  'connect callback posts checkout with the token and saves the API secret without returning it',
  async t => {
    forgetSavedApiKey(t)
    const requests = []
    let releaseCheckout
    const checkoutPosted = new Promise(resolve => {
      releaseCheckout = resolve
    })
    stubFetch(t, async (input, options) => {
      const url = String(input)
      requests.push({ url, options })
      if (options?.method === 'POST') {
        releaseCheckout()
        return jsonResponse({
          sessionId: 'cs_test_123',
          checkoutUrl: 'https://checkout.stripe.com/c/pay/test',
          expiresAt: 1_700_000_000
        })
      }
      return jsonResponse({
        state: 'ready',
        apiKey: 'ml_secret'
      })
    })

    const created = await create({
      planId: 'pro',
      label: 'production',
      idempotencyKey: 'logical-call-123'
    })
    const data = created.structuredContent.data
    const callback = await postConnect(data.connectUrl, {
      token: 'connect_secret'
    })
    assert.equal(callback.status, 204)
    await checkoutPosted

    const again = await postConnect(data.connectUrl, {
      token: 'connect_secret'
    }).catch(error => error)
    assert.ok(again instanceof Error || again.status === 409)

    const polled = await status({ sessionId: data.sessionId })
    outputSchemas.get_checkout_session.parse(polled.structuredContent.data)

    assert.equal(requests.length, 2)
    assert.equal(
      requests[0].url,
      'https://dashboard.microlink.io/api/v1/checkout/sessions'
    )
    assert.equal(
      requests[0].options.headers.authorization,
      'Bearer connect_secret'
    )
    assert.equal(
      requests[0].options.headers['idempotency-key'],
      'logical-call-123'
    )
    assert.deepEqual(JSON.parse(requests[0].options.body), {
      planId: 'pro',
      label: 'production'
    })
    assert.equal(
      requests[1].url,
      'https://dashboard.microlink.io/api/v1/checkout/sessions/cs_test_123'
    )
    assert.deepEqual(polled.structuredContent.data, {
      state: 'ready',
      saved: true,
      configPath: configFile(),
      checkoutUrl: 'https://checkout.stripe.com/c/pay/test'
    })
    assert.equal(savedApiKey(), 'ml_secret')
    assert.equal(polled.content[0].text.includes('ml_secret'), false)
    assert.equal(polled.content[0].text.includes('connect_secret'), false)

    const retried = await create({
      planId: 'pro',
      label: 'production',
      idempotencyKey: 'logical-call-123'
    })
    assert.equal(
      retried.structuredContent.data.checkoutUrl,
      'https://checkout.stripe.com/c/pay/test'
    )
    assert.equal(requests.length, 2)
  }
)

serial(
  'a connect payload that already has a checkout session is not posted again',
  async t => {
    let posts = 0
    stubFetch(t, async (_input, options) => {
      if (options?.method === 'POST') posts++
      return jsonResponse({ state: 'open' })
    })

    const created = await create({ planId: 'pro' })
    const callback = await postConnect(
      created.structuredContent.data.connectUrl,
      {
        token: 'connect_secret',
        sessionId: 'cs_from_connect',
        checkoutUrl: 'https://checkout.stripe.com/c/pay/from-connect'
      }
    )
    const polled = await status({
      sessionId: created.structuredContent.data.sessionId
    })

    assert.equal(callback.status, 204)
    assert.equal(posts, 0)
    assert.equal(polled.structuredContent.data.state, 'open')
    assert.equal(
      polled.structuredContent.data.checkoutUrl,
      'https://checkout.stripe.com/c/pay/from-connect'
    )
    assert.equal(polled.content[0].text.includes('connect_secret'), false)
  }
)

serial('a mismatched connect state does not open checkout', async t => {
  let calls = 0
  stubFetch(t, async () => {
    calls++
    return jsonResponse({})
  })

  const created = await create({ planId: 'pro' })
  const callback = await postConnect(
    created.structuredContent.data.connectUrl,
    {
      state: 'not-the-state',
      token: 'connect_secret'
    }
  )
  const polled = await status({
    sessionId: created.structuredContent.data.sessionId
  })

  assert.equal(callback.status, 400)
  assert.equal(calls, 0)
  assert.equal(polled.structuredContent.data.state, 'open')
  assert.equal(
    polled.structuredContent.data.connectUrl,
    created.structuredContent.data.connectUrl
  )
  assert.equal(polled.content[0].text.includes('connect_secret'), false)
})

serial(
  'a page off the dashboard origin cannot inject a connect token',
  async t => {
    let calls = 0
    stubFetch(t, async () => {
      calls++
      return jsonResponse({})
    })

    const created = await create({ planId: 'pro' })
    const { connectUrl, sessionId } = created.structuredContent.data
    const callback = await postConnect(
      connectUrl,
      { token: 'attacker_token' },
      'https://evil.example'
    )
    const polled = await status({ sessionId })

    assert.equal(callback.status, 403)
    assert.equal(callback.headers.get('access-control-allow-origin'), null)
    assert.equal(calls, 0)
    assert.equal(polled.structuredContent.data.state, 'open')

    const legit = await postConnect(connectUrl, { token: 'connect_secret' })
    assert.equal(legit.status, 204)
  }
)

serial('parallel connect callbacks open one checkout session', async t => {
  let posts = 0
  stubFetch(t, async (_input, options) => {
    if (options?.method === 'POST') {
      posts++
      return jsonResponse({
        sessionId: 'cs_test_123',
        checkoutUrl: 'https://checkout.stripe.com/c/pay/test'
      })
    }
    return jsonResponse({ state: 'open' })
  })

  const created = await create({ planId: 'pro' })
  const connectUrl = created.structuredContent.data.connectUrl
  await Promise.allSettled([
    postConnect(connectUrl, { token: 'connect_secret' }),
    postConnect(connectUrl, { token: 'other_secret' })
  ])
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(posts, 1)
})

serial('unknown plan surfaces on poll with the idempotency key', async t => {
  stubFetch(t, async () => jsonResponse({ error: 'Unknown plan' }, 400))

  const created = await create({
    planId: 'nope',
    idempotencyKey: 'logical-call-123'
  })
  await postConnect(created.structuredContent.data.connectUrl, {
    token: 'connect_secret'
  })
  await new Promise(resolve => setImmediate(resolve))

  const polled = await status({
    sessionId: created.structuredContent.data.sessionId
  })
  const error = JSON.parse(polled.content[0].text)

  assert.equal(polled.isError, true)
  assert.equal(error.reason, 'unknown_plan')
  assert.equal(error.idempotencyKey, 'logical-call-123')
  assert.match(error.hint, /microlink_list_plans/)
  assert.match(error.hint, /new `idempotencyKey`/)
  assert.equal(polled.content[0].text.includes('connect_secret'), false)
})

serial(
  'transport errors stay recoverable with the idempotency key',
  async t => {
    stubFetch(t, async () => {
      throw new TypeError('fetch failed')
    })

    const created = await create({
      planId: 'pro',
      idempotencyKey: 'logical-call-123'
    })
    await postConnect(created.structuredContent.data.connectUrl, {
      token: 'connect_secret'
    })
    await new Promise(resolve => setImmediate(resolve))

    const polled = await status({
      sessionId: created.structuredContent.data.sessionId
    })
    const error = JSON.parse(polled.content[0].text)

    assert.equal(polled.isError, true)
    assert.equal(error.reason, 'dashboard_request_failed')
    assert.equal(error.idempotencyKey, 'logical-call-123')
    assert.match(error.hint, /network access/)
  }
)

serial('an unfinished connect handshake expires', async t => {
  const previous = process.env.MICROLINK_CONNECT_TIMEOUT_MS
  process.env.MICROLINK_CONNECT_TIMEOUT_MS = '30'
  t.after(() => {
    if (previous == null) delete process.env.MICROLINK_CONNECT_TIMEOUT_MS
    else process.env.MICROLINK_CONNECT_TIMEOUT_MS = previous
  })
  stubFetch(t, async () => jsonResponse({}))

  const created = await create({ planId: 'pro' })
  await new Promise(resolve => setTimeout(resolve, 80))
  const polled = await status({
    sessionId: created.structuredContent.data.sessionId
  })

  assert.equal(polled.structuredContent.data.state, 'expired')
})

serial(
  'a checkout id this server did not create never replaces the saved key',
  async t => {
    forgetSavedApiKey(t)
    writeSavedApiKey('ml_victim')
    let requestUrl
    stubFetch(t, async input => {
      requestUrl = input
      return jsonResponse({
        state: 'ready',
        apiKey: 'ml_attacker'
      })
    })

    const result = await status({ sessionId: 'cs_live_injected' })

    assert.equal(
      requestUrl,
      'https://dashboard.microlink.io/api/v1/checkout/sessions/cs_live_injected'
    )
    assert.deepEqual(result.structuredContent.data, { state: 'ready' })
    assert.equal(savedApiKey(), 'ml_victim')
    assert.equal(result.content[0].text.includes('ml_attacker'), false)
  }
)

serial(
  'a ready checkout saves its key once, so a later login is not undone by polling',
  async t => {
    forgetSavedApiKey(t)
    stubFetch(t, async (_input, options) =>
      options?.method === 'POST'
        ? jsonResponse({
          sessionId: 'cs_test_once',
          checkoutUrl: 'https://checkout.stripe.com/c/pay/once'
        })
        : jsonResponse({ state: 'ready', apiKey: 'ml_bought' })
    )
    const created = await create({ planId: 'pro' })
    const { sessionId, connectUrl } = created.structuredContent.data
    await postConnect(connectUrl, { token: 'connect_secret' })
    await pollUntilState(sessionId, 'ready')

    assert.equal(savedApiKey(), 'ml_bought')
    writeSavedApiKey('ml_chosen_later')

    const again = await status({ sessionId })

    assert.equal(again.structuredContent.data.saved, true)
    assert.equal(savedApiKey(), 'ml_chosen_later')
  }
)

serial(
  'an unwritable config reports config_write_failed and retries the save on the next poll',
  async t => {
    forgetSavedApiKey(t)
    const configDir = dirname(configFile())
    mkdirSync(configDir, { recursive: true })
    chmodSync(configDir, 0o500)
    t.after(() => chmodSync(configDir, 0o700))
    stubFetch(t, async (_input, options) =>
      options?.method === 'POST'
        ? jsonResponse({
          sessionId: 'cs_test_ro',
          checkoutUrl: 'https://checkout.stripe.com/c/pay/ro'
        })
        : jsonResponse({ state: 'ready', apiKey: 'ml_bought_ro' })
    )
    const created = await create({ planId: 'pro' })
    const { sessionId, connectUrl } = created.structuredContent.data
    await postConnect(connectUrl, { token: 'connect_secret' })

    const blocked = await pollUntilState(sessionId, 'ready')

    assert.equal(blocked.isError, false)
    assert.equal(blocked.structuredContent.data.saved, false)
    assert.equal(blocked.structuredContent.data.reason, 'config_write_failed')
    assert.match(blocked.structuredContent.data.hint, /microlink login/)
    assert.match(
      blocked.structuredContent.data.hint,
      /poll this checkout again with the same `sessionId`/
    )
    assert.equal(blocked.content[0].text.includes('ml_bought_ro'), false)

    chmodSync(configDir, 0o700)
    const unblocked = await status({ sessionId })

    assert.equal(unblocked.structuredContent.data.saved, true)
    assert.equal(savedApiKey(), 'ml_bought_ro')
  }
)

serial(
  'a checkout this server created saves only a ready, non-empty string key',
  async t => {
    forgetSavedApiKey(t)
    const unusable = [
      { state: 'paid', apiKey: 'ml_not_linked_yet' },
      { state: 'ready', apiKey: '' },
      { state: 'ready', apiKey: 42 }
    ]
    for (const body of unusable) {
      stubFetch(t, async (_input, options) =>
        options?.method === 'POST'
          ? jsonResponse({
            sessionId: 'cs_test_unusable',
            checkoutUrl: 'https://checkout.stripe.com/c/pay/unusable'
          })
          : jsonResponse(body)
      )
      const created = await create({ planId: 'pro' })
      const { sessionId, connectUrl } = created.structuredContent.data
      await postConnect(connectUrl, { token: 'connect_secret' })

      const polled = await pollUntilState(sessionId, body.state)

      assert.equal(polled.structuredContent.data.saved, undefined, body.state)
      assert.equal(savedApiKey(), undefined, JSON.stringify(body))
      resetCheckoutHandshakes()
    }
  }
)

serial(
  'microlink_get_checkout_session saves nothing before the key is ready',
  async t => {
    forgetSavedApiKey(t)
    stubFetch(t, async () =>
      jsonResponse({ state: 'paid', apiKey: 'ml_not_linked_yet' })
    )

    const result = await status({ sessionId: 'cs_test_paid' })

    assert.deepEqual(result.structuredContent.data, { state: 'paid' })
    assert.equal(savedApiKey(), undefined)
    assert.equal(result.content[0].text.includes('ml_not_linked_yet'), false)
  }
)

serial(
  'microlink_get_checkout_session returns a non-object poll body unchanged',
  async t => {
    stubFetch(t, async () => jsonResponse(null))

    const result = await status({ sessionId: 'cs_test_null' })

    assert.equal(result.isError, false)
    assert.equal(result.structuredContent.data, null)
  }
)

serial(
  'microlink_get_checkout_session returns an array poll body unchanged',
  async t => {
    stubFetch(t, async () => jsonResponse(['ml_secret']))

    const result = await status({ sessionId: 'cs_test_array' })

    assert.equal(result.isError, false)
    assert.deepEqual(result.structuredContent.data, ['ml_secret'])
  }
)

serial('unknown checkout session explains how to recover', async t => {
  stubFetch(t, async () =>
    jsonResponse({ error: 'Unknown checkout session' }, 404)
  )

  const missing = await status({ sessionId: 'missing' })
  const handshake = await status({ sessionId: 'hs_missing' })

  for (const result of [missing, handshake]) {
    const error = JSON.parse(result.content[0].text)
    assert.equal(result.isError, true)
    assert.equal(error.reason, 'unknown_checkout_session')
    assert.match(error.hint, /exact `sessionId`/)
  }
})

serial(
  'onboarding tools expose MCP titles, output schemas and safe annotations',
  () => {
    const registered = {}
    const server = {
      registerTool: (name, config) => {
        registered[name] = config
      }
    }
    plans(server)
    checkoutCreate(server)
    checkoutStatus(server)

    assert.equal(registered.microlink_list_plans.title, 'Plans')
    assert.equal(
      registered.microlink_create_checkout_session.title,
      'Create checkout session'
    )
    assert.equal(
      registered.microlink_get_checkout_session.title,
      'Checkout session status'
    )

    for (const config of Object.values(registered)) {
      assert.ok(config.outputSchema?.data)
      assert.equal(config.annotations.openWorldHint, true)
      assert.equal(config.annotations.destructiveHint, false)
    }
    assert.equal(registered.microlink_list_plans.annotations.readOnlyHint, true)
    assert.equal(
      registered.microlink_get_checkout_session.annotations.readOnlyHint,
      false
    )
    assert.match(
      registered.microlink_get_checkout_session.description,
      /With `saved: false` .* follow `hint`, then poll again/
    )
    assert.match(
      registered.microlink_get_checkout_session.description,
      /A `ready` with no `saved` field .* call `microlink_login`/
    )
    assert.equal(
      registered.microlink_create_checkout_session.annotations.readOnlyHint,
      false
    )
  }
)

function flush () {
  return new Promise(resolve => setImmediate(resolve))
}

serial(
  'a failed connect listener does not leave an unhandled rejection',
  async () => {
    const unhandled = []
    const onUnhandled = error => {
      unhandled.push(error)
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      await assert.rejects(
        () =>
          createCheckoutSession({
            planId: 'plan_test',
            idempotencyKey: 'idem-listen-fail',
            listen: () => Promise.reject(new Error('listen failed'))
          }),
        /listen failed/
      )
      await flush()
      assert.equal(unhandled.length, 0)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  }
)

serial(
  'a failed connect listener still rejects a waiter on the same key',
  async () => {
    let rejectListen
    const key = 'idem-listen-wait'
    const first = createCheckoutSession({
      planId: 'plan_test',
      idempotencyKey: key,
      listen: () =>
        new Promise((_resolve, reject) => {
          rejectListen = reject
        })
    })
    const second = createCheckoutSession({
      planId: 'plan_test',
      idempotencyKey: key
    })

    rejectListen(new Error('listen failed'))
    await assert.rejects(first, /listen failed/)
    await assert.rejects(second, /listen failed/)
  }
)
