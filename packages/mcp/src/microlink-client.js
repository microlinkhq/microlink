import createClient, { MicrolinkError } from 'microlink.io'
import { storedApiKey } from './credentials.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from './free-tier.js'

const UPGRADE_URL = 'https://microlink.io/#pricing'

const LOGIN_STEPS =
  'call `microlink_login` without arguments, give its `connectUrl` to the human to sign in at the dashboard, and poll it with `sessionId` until `ready`'

const REMOVE_HEADER_STEP =
  'It came from the `Authorization` or `x-api-key` header in the MCP client config, which overrides the saved key: remove that header first.'

const FREE_QUOTA_EXCEEDED_HINT = `Free daily quota reached (${KEYLESS_REQUESTS_PER_DAY} requests/day). A free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day; get one, or a paid plan, at ${UPGRADE_URL}.`

const API_KEY_QUOTA_EXCEEDED_HINT = `Rate limit reached on your API key. Too many concurrent requests clear in a second: wait a second and retry once. If it fails again, the quota on your key is spent: wait for the reset or upgrade at ${UPGRADE_URL}.`

// Actionable guidance for capability errors that retrying cannot fix:
// what happened, why, and how to continue. `reason` and `capability` are
// machine-readable so clients can react programmatically; `hint` is the
// agent-facing next step.
const ERROR_GUIDANCE = {
  EPROXYNEEDED: {
    reason: 'upgrade_required',
    capability: 'proxy',
    hint: `The target website is behind antibot protection and needs the Microlink proxy network, included in PRO plans. The request is correct: get an API key at ${UPGRADE_URL}, save it with \`microlink_login\` (${LOGIN_STEPS}) or pass it as \`apiKey\`, and repeat the same call.`
  },
  EINTEGRATION: {
    reason: 'upgrade_required',
    capability: 'integration',
    hint: `This capability requires a PRO plan. Get an API key at ${UPGRADE_URL}, save it with \`microlink_login\` (${LOGIN_STEPS}) or pass it as \`apiKey\`, and repeat the same call.`
  },
  EAUTH: {
    reason: 'invalid_api_key',
    hint: ({ keyFromHeader }) =>
      [
        'The API key was rejected.',
        keyFromHeader && REMOVE_HEADER_STEP,
        `Get a valid one from the dashboard: ${LOGIN_STEPS}.`,
        'Then repeat the same call without `apiKey`.'
      ]
        .filter(Boolean)
        .join(' ')
  }
}

// A single shared client; the per-request apiKey travels in the options bag.
export const client = createClient()

export { MicrolinkError }

export function resolveApiKey (inputApiKey, headerApiKey) {
  return (
    inputApiKey ||
    headerApiKey ||
    storedApiKey() ||
    process.env.MICROLINK_API_KEY ||
    undefined
  )
}

const isPlainObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function toToolResponse (isError, field, value) {
  const result = {
    isError,
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }]
  }

  // A tool's outputSchema describes successful structuredContent. Clients may
  // validate any structuredContent they receive against it, including errors.
  // Keep errors in backwards-compatible text content so those clients surface
  // the actionable payload instead of replacing it with a validation failure.
  if (!isError) result.structuredContent = { [field]: value }

  return result
}

// Every tool returns the library's direct result (a string, array, or object).
// MCP `structuredContent` must be an object, so wrap the value under `data`.
export function asToolResult (value) {
  return toToolResponse(false, 'data', value ?? null)
}

// The API wraps some failures in a generic top-level message ("The request
// has been not processed…"), while the specific cause travels in `data`
// (e.g. `data.url`). Only then should the data-derived message lead: a
// specific description is the real cause and must not be hidden by
// auxiliary strings in `data`.
const GENERIC_API_MESSAGE = 'The request has been not processed.'

function toErrorPayload (error, context = {}) {
  const { hasApiKey = false } = context
  const isMql = error instanceof MicrolinkError
  const statusCode = isMql ? error.statusCode : undefined
  const description = isMql ? error.description : undefined

  const details = isMql && isPlainObject(error.data) ? error.data : undefined
  const detailMessage =
    details &&
    Object.values(details)
      .filter(value => typeof value === 'string')
      .join(' ')

  const isGenericDescription =
    typeof description === 'string' &&
    description.startsWith(GENERIC_API_MESSAGE)

  const payload = {
    message:
      (isGenericDescription ? detailMessage : undefined) ||
      description ||
      error?.message ||
      String(error)
  }

  if (isMql) {
    if (error.code) payload.code = error.code
    if (error.status) payload.status = error.status
    if (statusCode) payload.statusCode = statusCode
    if (error.url) payload.url = error.url
    if (error.more) payload.more = error.more
    if (details) payload.details = details
  }

  const guidance = isMql && ERROR_GUIDANCE[error.code]
  if (guidance) {
    payload.reason = guidance.reason
    payload.hint =
      typeof guidance.hint === 'function'
        ? guidance.hint(context)
        : guidance.hint
    if (guidance.capability) {
      payload.capability = guidance.capability
      payload.upgrade = { plan: 'pro', url: UPGRADE_URL }
    }
  }

  if (statusCode === 429) {
    payload.reason = 'quota_exceeded'
    payload.hint = hasApiKey
      ? API_KEY_QUOTA_EXCEEDED_HINT
      : FREE_QUOTA_EXCEEDED_HINT
  }

  return payload
}

export function asErrorResult (error, context) {
  const payload = isPlainObject(error?.payload)
    ? error.payload
    : isPlainObject(error) &&
      !(error instanceof Error) &&
      typeof error.message === 'string'
      ? error
      : toErrorPayload(error, context)

  return toToolResponse(true, 'error', payload)
}
