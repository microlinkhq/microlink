import { randomBytes, randomUUID } from 'node:crypto'

import { listenForConnect } from './checkout-handshake.js'
import { isApiKey, maskApiKey, saveApiKey } from './credentials.js'
import {
  DashboardApiError,
  connectTimeoutMs,
  connectUrl,
  dashboardOrigin,
  dashboardUrl,
  request
} from './dashboard-api.js'

const SESSION_PREFIX = 'ln_'

const START_OVER_HINT =
  'Call `microlink_login` without arguments to start a new login, then poll it with the `sessionId` it returns.'

const logins = new Map()

const toSeconds = ms => Math.floor(ms / 1000)

function unknownLogin (sessionId) {
  return new DashboardApiError({
    message: `Unknown login session \`${sessionId}\`.`,
    reason: 'unknown_login_session',
    statusCode: 404,
    hint: START_OVER_HINT
  })
}

function noKeysError () {
  return {
    message: 'This Microlink account has no API keys.',
    reason: 'no_api_keys',
    statusCode: 404,
    hint: `Create a free key at ${dashboardUrl()}/signup, or buy a plan with \`microlink_list_plans\` and \`microlink_create_checkout_session\`. Then call \`microlink_login\` again.`
  }
}

function unknownKeyError (record, key) {
  return new DashboardApiError({
    message: `No API key matches \`${key}\` on this account.`,
    reason: 'unknown_api_key',
    statusCode: 400,
    keys: listKeys(record),
    hint: 'Retry with `sessionId` and a `key` equal to one of the listed `label` or `maskedKey` values.'
  })
}

function ambiguousKeyError (record, key) {
  return new DashboardApiError({
    message: `More than one API key matches \`${key}\` on this account.`,
    reason: 'ambiguous_api_key',
    statusCode: 400,
    keys: listKeys(record),
    hint: 'Ask the human which key, then retry with `sessionId` and a `key` equal to a listed `label` or `maskedKey` that only one key has.'
  })
}

function asKey (entry) {
  return {
    label: typeof entry.label === 'string' ? entry.label : 'default',
    maskedKey:
      typeof entry.maskedKey === 'string' && entry.maskedKey !== ''
        ? entry.maskedKey
        : maskApiKey(entry.apiKey),
    apiKey: entry.apiKey
  }
}

const hasSecret = entry => entry != null && isApiKey(entry.apiKey)

async function fetchKeys (token) {
  const body = await request('/api/v1/connect/keys', {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(connectTimeoutMs())
  })
  const entries = Array.isArray(body) ? body : body?.keys
  return Array.isArray(entries) ? entries.filter(hasSecret).map(asKey) : []
}

const listKeys = record =>
  record.keys.map(({ label, maskedKey }) => ({ label, maskedKey }))

function save (record, key) {
  const { saved, ...result } = saveApiKey(key.apiKey, {
    retry: `Then start over: ${START_OVER_HINT}`
  })
  if (!saved) return fail(record, result)
  record.saved = {
    label: key.label,
    maskedKey: key.maskedKey,
    configPath: result.configPath
  }
  record.keys = []
  record.phase = 'ready'
}

function fail (record, payload) {
  record.keys = []
  record.error = payload
  record.phase = 'error'
}

function failurePayload (error) {
  if (error instanceof DashboardApiError) {
    return { ...error.payload, hint: START_OVER_HINT }
  }
  return {
    message: error?.message || String(error),
    reason: 'dashboard_request_failed',
    hint: `Check network access. ${START_OVER_HINT}`
  }
}

async function receiveToken (record, token) {
  let keys
  try {
    keys = await fetchKeys(token)
  } catch (error) {
    return fail(record, failurePayload(error))
  }
  if (keys.length === 0) return fail(record, noKeysError())
  if (keys.length === 1) return save(record, keys[0])
  record.keys = keys
  record.deadline = Date.now() + connectTimeoutMs()
  record.phase = 'choose'
}

const EXPIRING_PHASES = new Set(['waiting', 'choose'])

const isPastDeadline = record =>
  EXPIRING_PHASES.has(record.phase) && Date.now() >= record.deadline

function acceptConnect (record, body) {
  if (record.phase !== 'waiting' || isPastDeadline(record)) return false
  record.phase = 'authorizing'
  receiveToken(record, body.token)
  return true
}

function expire (record) {
  record.close()
  record.keys = []
  record.phase = 'expired'
}

async function startLogin (listen) {
  const timeoutMs = connectTimeoutMs()
  const state = randomBytes(16).toString('hex')
  const record = {
    id: `${SESSION_PREFIX}${randomUUID()}`,
    phase: 'waiting',
    connectUrl: null,
    keys: [],
    saved: null,
    error: null,
    deadline: Date.now() + timeoutMs,
    close: () => {}
  }

  const listener = await listen({
    state,
    origin: dashboardOrigin(),
    timeoutMs,
    onToken: body => acceptConnect(record, body)
  })

  record.close = listener.close
  record.connectUrl = connectUrl({ port: listener.port, state })
  logins.set(record.id, record)

  return present(record)
}

function chooseKey (record, key) {
  const matches = record.keys.filter(
    entry => entry.label === key || entry.maskedKey === key
  )
  if (matches.length === 0) throw unknownKeyError(record, key)
  if (matches.length > 1) throw ambiguousKeyError(record, key)
  save(record, matches[0])
}

function present (record) {
  switch (record.phase) {
    case 'ready':
      return { sessionId: record.id, state: 'ready', ...record.saved }
    case 'choose':
      return {
        sessionId: record.id,
        state: 'choose',
        keys: listKeys(record),
        expiresAt: toSeconds(record.deadline)
      }
    case 'expired':
      return { sessionId: record.id, state: 'expired' }
    default:
      return {
        sessionId: record.id,
        state: 'open',
        connectUrl: record.connectUrl,
        expiresAt: toSeconds(record.deadline)
      }
  }
}

function pollLogin (sessionId, key) {
  const record = logins.get(sessionId)
  if (record == null) throw unknownLogin(sessionId)
  if (isPastDeadline(record)) expire(record)
  if (record.phase === 'choose' && key != null) chooseKey(record, key)
  if (record.phase === 'error') throw new DashboardApiError(record.error)
  return present(record)
}

export function resetLogins () {
  for (const record of logins.values()) record.close()
  logins.clear()
}

export async function login ({
  sessionId,
  key,
  listen = listenForConnect
} = {}) {
  if (sessionId == null) return startLogin(listen)
  return pollLogin(sessionId, key)
}
