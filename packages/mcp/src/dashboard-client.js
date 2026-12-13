import { randomBytes, randomUUID } from 'node:crypto'

import { listenForConnect } from './checkout-handshake.js'
import { isApiKey, saveApiKey } from './credentials.js'
import {
  DashboardApiError,
  connectTimeoutMs,
  connectUrl,
  dashboardOrigin,
  request
} from './dashboard-api.js'

function isRecord (value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

function hasProvisionedKey (body) {
  return body.state === 'ready' && isApiKey(body.apiKey)
}

function withoutApiKey (body) {
  if (!isRecord(body)) return body
  const { apiKey, ...safe } = body
  return safe
}

function storeOnce (record, body) {
  if (record.saveResult == null && hasProvisionedKey(body)) {
    const result = saveApiKey(body.apiKey, {
      retry:
        'Then poll this checkout again with the same `sessionId` to save the key.'
    })
    if (result.saved) record.saveResult = result
    return result
  }
  return record.saveResult ?? {}
}

function unknownSession (sessionId) {
  return new DashboardApiError({
    message: `Unknown checkout session \`${sessionId}\`.`,
    reason: 'unknown_checkout_session',
    statusCode: 404,
    hint: 'Use the exact `sessionId` returned by `microlink_create_checkout_session`; create a new session if it is unavailable.'
  })
}

function isUnknownCheckout (error) {
  return (
    error instanceof DashboardApiError &&
    error.payload.statusCode === 404 &&
    /unknown checkout session/i.test(error.message)
  )
}

async function fetchCheckout (sessionId, reportId = sessionId) {
  try {
    return await request(
      `/api/v1/checkout/sessions/${encodeURIComponent(sessionId)}`
    )
  } catch (error) {
    if (isUnknownCheckout(error)) throw unknownSession(reportId)
    throw error
  }
}

function failurePayload (error, { idempotencyKey, planId }) {
  if (
    error instanceof DashboardApiError &&
    error.payload.statusCode === 400 &&
    /unknown plan/i.test(error.message)
  ) {
    return {
      message: `Unknown planId \`${planId}\`.`,
      reason: 'unknown_plan',
      statusCode: 400,
      idempotencyKey,
      hint: 'Call `microlink_list_plans`, then retry with an available `planId` and a new `idempotencyKey`.'
    }
  }

  if (error instanceof DashboardApiError) {
    return {
      ...error.payload,
      idempotencyKey,
      hint: `${error.payload.hint} Reuse \`idempotencyKey\` when retrying this logical checkout call.`
    }
  }

  return {
    message: error?.message || String(error),
    reason: 'dashboard_request_failed',
    idempotencyKey,
    hint: 'Check network access before retrying this logical checkout call. Reuse `idempotencyKey` when retrying.'
  }
}

const handshakes = new Map()
const byIdempotencyKey = new Map()

function present (record) {
  return {
    sessionId: record.id,
    connectUrl: record.connectUrl,
    idempotencyKey: record.idempotencyKey,
    expiresAt: record.expiresAt,
    ...(record.checkoutUrl ? { checkoutUrl: record.checkoutUrl } : {})
  }
}

async function openStripeSession (record, token, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const session = await request('/api/v1/checkout/sessions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'idempotency-key': record.idempotencyKey,
        authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ planId: record.planId, label: record.label })
    })

    if (
      typeof session?.sessionId !== 'string' ||
      typeof session?.checkoutUrl !== 'string'
    ) {
      record.error = {
        message:
          'Dashboard checkout response was missing sessionId or checkoutUrl.',
        reason: 'dashboard_request_failed',
        idempotencyKey: record.idempotencyKey,
        hint: 'Retry this logical checkout call with the same `idempotencyKey`.'
      }
      record.phase = 'error'
      return
    }

    record.stripeSessionId = session.sessionId
    record.checkoutUrl = session.checkoutUrl
    if (typeof session.expiresAt === 'number') {
      record.expiresAt = session.expiresAt
    }
    record.phase = 'checkout'
  } catch (error) {
    if (error?.name === 'AbortError') {
      error.message = 'Dashboard checkout request timed out.'
    }
    record.error = failurePayload(error, record)
    record.phase = 'error'
  } finally {
    clearTimeout(timer)
  }
}

function hasCheckout (body) {
  return (
    typeof body.sessionId === 'string' &&
    body.sessionId !== '' &&
    typeof body.checkoutUrl === 'string' &&
    body.checkoutUrl !== ''
  )
}

function acceptConnect (record, body, timeoutMs) {
  if (record.phase !== 'waiting') return false
  record.phase = 'authorizing'
  if (hasCheckout(body)) {
    record.stripeSessionId = body.sessionId
    record.checkoutUrl = body.checkoutUrl
    record.phase = 'checkout'
    return true
  }
  openStripeSession(record, body.token, timeoutMs).catch(error => {
    if (record.phase !== 'authorizing') return
    record.error = failurePayload(error, record)
    record.phase = 'error'
  })
  return true
}

function forget (record) {
  record.close?.()
  handshakes.delete(record.id)
  if (byIdempotencyKey.get(record.idempotencyKey) === record) {
    byIdempotencyKey.delete(record.idempotencyKey)
  }
}

export function resetCheckoutHandshakes () {
  for (const record of handshakes.values()) record.close?.()
  handshakes.clear()
  byIdempotencyKey.clear()
}

export async function listPlans ({ fetch } = {}) {
  return request('/api/v1/plans', {}, fetch)
}

export async function createCheckoutSession ({
  planId,
  label = 'default',
  idempotencyKey = randomUUID(),
  listen = listenForConnect
}) {
  const existing = byIdempotencyKey.get(idempotencyKey)
  if (existing && existing.phase !== 'expired' && existing.phase !== 'error') {
    if (existing.planId !== planId || existing.label !== label) {
      throw new DashboardApiError({
        message:
          'idempotencyKey was already used for a different plan or label.',
        reason: 'idempotency_conflict',
        idempotencyKey,
        hint: 'Retry with a new `idempotencyKey`, or reuse the original `planId` and `label`.'
      })
    }
    if (existing.connectUrl) return present(existing)
    return existing.ready
  }
  if (existing) forget(existing)

  const state = randomBytes(16).toString('hex')
  const timeoutMs = connectTimeoutMs()
  let resolveReady
  let rejectReady
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  // A lone caller throws this same error. Handle the copy so it cannot crash the process.
  ready.catch(() => {})
  const record = {
    id: `hs_${randomUUID()}`,
    planId,
    label,
    idempotencyKey,
    phase: 'waiting',
    connectUrl: null,
    checkoutUrl: null,
    stripeSessionId: null,
    error: null,
    expiresAt: Math.floor((Date.now() + timeoutMs) / 1000),
    close: () => {},
    saveResult: null,
    ready
  }

  handshakes.set(record.id, record)
  byIdempotencyKey.set(idempotencyKey, record)

  try {
    const listener = await listen({
      state,
      origin: dashboardOrigin(),
      timeoutMs,
      onToken: body => acceptConnect(record, body, timeoutMs),
      onTimeout: () => {
        if (record.phase !== 'waiting') return
        record.phase = 'expired'
      }
    })

    record.close = listener.close
    record.connectUrl = connectUrl({
      port: listener.port,
      state,
      query: { plan: planId }
    })
    const result = present(record)
    resolveReady(result)
    return result
  } catch (error) {
    forget(record)
    rejectReady(error)
    throw error
  }
}

async function pollHandshake (sessionId) {
  const record = handshakes.get(sessionId)
  if (record == null) throw unknownSession(sessionId)
  if (record.phase === 'error') throw new DashboardApiError(record.error)
  if (record.phase === 'expired') return { state: 'expired' }
  if (record.phase !== 'checkout') {
    return { state: 'open', connectUrl: record.connectUrl }
  }

  const body = await fetchCheckout(record.stripeSessionId, sessionId)
  const safe = withoutApiKey(body)
  if (!isRecord(safe)) return safe
  return {
    ...safe,
    ...storeOnce(record, body),
    checkoutUrl: record.checkoutUrl
  }
}

export async function getCheckoutSession ({ sessionId }) {
  if (typeof sessionId === 'string' && sessionId.startsWith('hs_')) {
    return pollHandshake(sessionId)
  }
  return withoutApiKey(await fetchCheckout(sessionId))
}
