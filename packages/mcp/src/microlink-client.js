import { isDeepStrictEqual } from 'node:util'

import createClient, { MicrolinkError } from 'microlink.io'
import { storedApiKey } from './credentials.js'
import {
  cutToLength,
  fitErrorPayload,
  fitResult,
  MAX_TEXT_RESULT_LENGTH,
  toResultText
} from './fit-result.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from './free-tier.js'

const UPGRADE_URL = 'https://microlink.io/#pricing'
const PRICING_URL = 'https://microlink.io/pricing'
const SIGNUP_URL = 'https://dashboard.microlink.io/signup'

const LOGIN_STEPS =
  'call `microlink_login` without arguments, give its `connectUrl` to the human to sign in at the dashboard, and poll it with `sessionId` until `ready`'

export const NO_STORED_KEY =
  'This server does not read a saved login or MICROLINK_API_KEY.'

const localRecovery = ({ localKeys = true }) =>
  localKeys
    ? `save it with \`microlink_login\` (${LOGIN_STEPS}) or pass it as \`apiKey\`, and repeat the same call.`
    : `pass it as \`apiKey\`, and repeat the same call. ${NO_STORED_KEY}`

const REMOVE_HEADER_STEP =
  'It came from the `Authorization` or `x-api-key` header in the MCP client config, which overrides the saved key: remove that header first.'

const FREE_QUOTA_EXCEEDED_HINT = `Free daily quota reached (${KEYLESS_REQUESTS_PER_DAY} requests/day). A free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day; for more, get a paid plan at ${UPGRADE_URL}.`

const concurrencyHint = (scope, quota) =>
  `Too many concurrent requests on ${scope}: wait a second and retry once. This limit is separate from ${quota}.`

const FREE_CONCURRENCY_EXCEEDED_HINT = concurrencyHint(
  'the free endpoint',
  `the ${KEYLESS_REQUESTS_PER_DAY} requests/day quota`
)

const API_KEY_CONCURRENCY_EXCEEDED_HINT = concurrencyHint(
  'your API key',
  'the quota on that key'
)

const ACCOUNT_CONCURRENCY_EXCEEDED_HINT = concurrencyHint(
  'the Microlink account',
  'the quota of the account'
)

const API_KEY_QUOTA_EXCEEDED_HINT = `Rate limit reached on your API key. Too many concurrent requests clear in a second: wait a second and retry once. If it fails again, the quota on your key is spent: wait for the reset or upgrade at ${UPGRADE_URL}.`

const ACCOUNT_QUOTA_EXCEEDED_HINT = `Rate limit reached on the Microlink account. Too many concurrent requests clear in a second: wait a second and retry once. If it fails again, the quota of the account is spent until it resets: tell the user. Plans and their quotas are described at ${PRICING_URL}.`

export const HINT_MODES = ['local', 'remote']

const REST_OF_SENTENCE = String.raw`(?:[^.!?]|[.!?](?!\s|$))*`
const UPGRADE_TO_PLAN = String.raw`upgrade to (?:a )?(?:pro|plan)\b`
const UPGRADE_CLAUSE = new RegExp(
  String.raw`\sor ${UPGRADE_TO_PLAN}${REST_OF_SENTENCE}`,
  'gi'
)
const UPGRADE_SENTENCE = new RegExp(
  String.raw`(?:^|\s)${UPGRADE_TO_PLAN}${REST_OF_SENTENCE}[.!?]?`,
  'gi'
)

const withoutUpgradePrompt = text =>
  text.replace(UPGRADE_CLAUSE, '').replace(UPGRADE_SENTENCE, '')

const detailsWithoutUpgradePrompt = details =>
  Object.fromEntries(
    Object.entries(details).map(([key, value]) => [
      key,
      typeof value === 'string' ? withoutUpgradePrompt(value) : value
    ])
  )

// Actionable guidance for capability errors that retrying cannot fix:
// what happened, why, and how to continue. `reason` and `capability` are
// machine-readable so clients can react programmatically; `hint` is the
// agent-facing next step.
const PAID_FUNCTION_GUIDANCE = {
  reason: 'upgrade_required',
  capability: 'function',
  hint: {
    local: context =>
      `The free plan does not run this function: its code is over the size limit, or it requests other websites. Get an API key with a paid plan at ${UPGRADE_URL}, ${localRecovery(
        context
      )}`,
    remote: `The plan of this account does not run this function: its code is over the size limit, or it requests other websites. Tell the user. Plans are described at ${PRICING_URL}.`
  }
}

const ERROR_GUIDANCE = {
  EFUNCTION: {
    reason: 'api_key_required',
    hint: {
      local: context =>
        `This call runs a function, which needs an API key. The free one runs microlink_load_metrics and small functions; the SEO and X actions need a paid plan. Get a key at ${UPGRADE_URL}, ${localRecovery(
          context
        )}`,
      remote:
        'This call runs a function, and it reached the API without the API key of the Microlink account. Retrying will not help: tell the user.'
    }
  },
  ENETWORK: {
    reason: 'api_key_required',
    hint: {
      local: context =>
        `\`network\` needs an API key, and the free one works. Get it at ${SIGNUP_URL}, ${localRecovery(
          context
        )}`,
      remote:
        'This call asks for `network`, and it reached the API without the API key of the Microlink account. Retrying will not help: tell the user.'
    }
  },
  CodeSizeError: PAID_FUNCTION_GUIDANCE,
  OutgoingRequestError: PAID_FUNCTION_GUIDANCE,
  EPROXYNEEDED: {
    reason: 'upgrade_required',
    capability: 'proxy',
    hint: {
      local: context =>
        `The target website is behind antibot protection and needs the Microlink proxy network, included in PRO plans. The request is correct: get an API key at ${UPGRADE_URL}, ${localRecovery(
          context
        )}`,
      remote: `The target website is behind antibot protection and needs the Microlink proxy network, which the plan of this account does not include. The request is correct: tell the user. Plans are described at ${PRICING_URL}.`
    }
  },
  EINTEGRATION: {
    reason: 'upgrade_required',
    capability: 'integration',
    hint: {
      local: context =>
        `This capability requires a PRO plan. Get an API key at ${UPGRADE_URL}, ${localRecovery(
          context
        )}`,
      remote: `This capability is not included in the plan of this account: tell the user. Plans are described at ${PRICING_URL}.`
    }
  },
  ECRAWLNOTFOUND: {
    reason: 'crawl_not_found',
    message: 'There is no crawl to read with these arguments and this API key.',
    hint: 'There is no crawl with these arguments: it never started, one of them or the API key changed, or its pages are not kept anymore. Nothing was started or paid. Compare them with those of the first call. A call without `start` and `cursor` starts a new crawl, which pays for every page: ask the user first when it already ran once.'
  },
  ECRAWLQUEUE: {
    reason: 'crawl_not_queued',
    hint: 'The crawl could not be started or read right now.'
  },
  EAUTH: {
    reason: 'invalid_api_key',
    hint: {
      local: ({ keyFromHeader, localKeys = true }) =>
        localKeys
          ? [
              'The API key was rejected.',
              keyFromHeader && REMOVE_HEADER_STEP,
            `Get a valid one from the dashboard: ${LOGIN_STEPS}.`,
            'Then repeat the same call without `apiKey`.'
            ]
              .filter(Boolean)
              .join(' ')
          : `The API key was rejected. Pass a valid key as \`apiKey\` and repeat the same call. ${NO_STORED_KEY}`,
      remote:
        'The API key of the Microlink account was rejected, so retrying will not help: tell the user that their Microlink account could not authorize the call.'
    }
  }
}

const INTEGRATION_WITHOUT_KEY_GUIDANCE = {
  reason: 'api_key_required',
  hint: {
    local: context =>
      `This call needs an API key, and none was sent. Get one at ${UPGRADE_URL}, ${localRecovery(
        context
      )}`
  }
}

const errorGuidance = (code, { hasApiKey, hints }) =>
  code === 'EINTEGRATION' && !hasApiKey && hints !== 'remote'
    ? INTEGRATION_WITHOUT_KEY_GUIDANCE
    : ERROR_GUIDANCE[code]

const isConcurrencyLimit = ({ code }) => code === 'ECONCURRENCY'

const localQuotaHint = context => {
  if (context.hasApiKey) {
    return isConcurrencyLimit(context)
      ? API_KEY_CONCURRENCY_EXCEEDED_HINT
      : API_KEY_QUOTA_EXCEEDED_HINT
  }
  return isConcurrencyLimit(context)
    ? FREE_CONCURRENCY_EXCEEDED_HINT
    : `${FREE_QUOTA_EXCEEDED_HINT} If the human already has a key, ${localRecovery(
      context
    )}`
}

const QUOTA_GUIDANCE = {
  reason: 'quota_exceeded',
  hint: {
    local: localQuotaHint,
    remote: context =>
      isConcurrencyLimit(context)
        ? ACCOUNT_CONCURRENCY_EXCEEDED_HINT
        : ACCOUNT_QUOTA_EXCEEDED_HINT
  }
}

function toHint ({ hint }, context) {
  if (typeof hint === 'string') return hint
  const modeHint = hint[context.hints ?? 'local']
  return typeof modeHint === 'function' ? modeHint(context) : modeHint
}

// A single shared client; the per-request apiKey travels in the options bag.
export const client = createClient()

export { MicrolinkError }

export function resolveApiKey (
  inputApiKey,
  headerApiKey,
  { localKeys = true } = {}
) {
  return (
    inputApiKey ||
    headerApiKey ||
    (localKeys && (storedApiKey() || process.env.MICROLINK_API_KEY)) ||
    undefined
  )
}

const isPlainObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function toToolResponse (isError, field, value) {
  const result = {
    isError,
    content: [{ type: 'text', text: toResultText(value) }]
  }

  // A tool's outputSchema describes successful structuredContent. Clients may
  // validate any structuredContent they receive against it, including errors.
  // Keep errors in backwards-compatible text content so those clients surface
  // the actionable payload instead of replacing it with a validation failure.
  if (!isError) result.structuredContent = { [field]: value }

  return result
}

const RESULT_TOO_LARGE_PAYLOAD = {
  message: `The error is over the ${MAX_TEXT_RESULT_LENGTH} characters a tool result can carry, and could not be cut to fit.`,
  reason: 'result_too_large',
  truncated: true
}

const NARROW_HINT =
  'Narrow the request, for example with `selector` or `filter`, and repeat it.'

function asResultTooLarge (hint = NARROW_HINT) {
  return asErrorResult({
    message: `The result is over the ${MAX_TEXT_RESULT_LENGTH} characters a tool result can carry, and could not be cut to fit.`,
    reason: 'result_too_large',
    hint
  })
}

const MAX_WARNINGS = 20

function toWarningReport (found) {
  if (!found) return
  const all = Object.entries(found)
  const warnings = Object.fromEntries(
    all
      .slice(0, MAX_WARNINGS)
      .map(([parameter, message]) => [parameter, capMessage(message)])
  )
  const summary =
    all.length > MAX_WARNINGS
      ? `${all.length} \`type\` functions failed, the first ${MAX_WARNINGS}`
      : 'A `type` function failed'
  return { warnings, text: `${summary}: ${toResultText(warnings)}` }
}

// Every tool returns the library's direct result (a string, array, or object).
// MCP `structuredContent` must be an object, so wrap the value under `data`.
// `whole` names a field that is of no use cut, such as a cursor, and the hint
// for when it does not fit.
export function asToolResult (value, dataSchema, whole, warnings) {
  const report = toWarningReport(warnings)
  const fitted = fitResult(
    value ?? null,
    MAX_TEXT_RESULT_LENGTH - (report?.text.length ?? 0)
  )
  if (!fitted) return asResultTooLarge()

  const result = {
    isError: false,
    content: [{ type: 'text', text: fitted.text }],
    structuredContent: { data: fitted.data }
  }
  if (report) {
    result.content.push({ type: 'text', text: report.text })
    result.structuredContent.warnings = report.warnings
  }
  if (!fitted.truncated) return result

  if (dataSchema && !dataSchema.safeParse(fitted.data).success) {
    return asResultTooLarge()
  }
  if (
    whole &&
    !isDeepStrictEqual(value[whole.field], fitted.data[whole.field])
  ) {
    return asResultTooLarge(whole.hint)
  }
  result.structuredContent.truncated = true
  result.content.push({ type: 'text', text: fitted.note })
  return result
}

// The API wraps some failures in a generic top-level message ("The request
// has been not processed…"), while the specific cause travels in `data`
// (e.g. `data.url`). Only then should the data-derived message lead: a
// specific description is the real cause and must not be hidden by
// auxiliary strings in `data`. Strings moved into the message leave `details`.
const GENERIC_API_MESSAGE = 'The request has been not processed.'

const MAX_MESSAGE_LENGTH = 1_000

function withoutStrings (details) {
  const kept = Object.entries(details).filter(
    ([, value]) => typeof value !== 'string'
  )
  return kept.length > 0 ? Object.fromEntries(kept) : undefined
}

const capMessage = message =>
  message.length > MAX_MESSAGE_LENGTH
    ? `${cutToLength(message, MAX_MESSAGE_LENGTH)}…`
    : message

const withCappedMessage = payload =>
  typeof payload.message === 'string'
    ? { ...payload, message: capMessage(payload.message) }
    : payload

const FIREWALL_PAGE =
  /Attention Required! \| Cloudflare|Sorry, you have been blocked/

const FIREWALL_BLOCK = {
  reason: 'firewall_blocked',
  message:
    'The firewall in front of the Microlink API blocked this request (403 block page). The target website was never fetched.',
  hint: 'The known trigger is a catch with a binding such as `catch (err) {` in an `evaluate` rule or a `type` function, which travel as plain text in the query string. Write `catch {` with no binding, or move an `evaluate` rule into `microlink_function` as `({ page }) => page.evaluate(...)`, which sends code encoded. If the request has no such code, the trigger is unknown: do not retry the same parameters; tell the user the API firewall rejected the request.'
}

const isUnreadableAnswer = ({ code, statusCode }) =>
  code === 'EFATALCLIENT' && statusCode < 300

const isFirewallBlock = error =>
  error.code === 'EFATALCLIENT' &&
  error.statusCode === 403 &&
  FIREWALL_PAGE.test(error.description ?? '')

function toErrorPayload (error, context = {}) {
  const remote = context.hints === 'remote'
  const isMql = error instanceof MicrolinkError
  const statusCode = isMql ? error.statusCode : undefined
  const description = isMql ? error.description : undefined

  const apiDetails =
    isMql && !isUnreadableAnswer(error) && isPlainObject(error.data)
      ? error.data
      : undefined
  const details =
    apiDetails && remote ? detailsWithoutUpgradePrompt(apiDetails) : apiDetails
  const detailMessage =
    details &&
    Object.values(details)
      .filter(value => typeof value === 'string')
      .join(' ')

  const isGenericDescription =
    typeof description === 'string' &&
    description.startsWith(GENERIC_API_MESSAGE)

  const messageFromDetails =
    isGenericDescription && detailMessage?.length <= MAX_MESSAGE_LENGTH
      ? detailMessage
      : undefined
  const reportedDetails = messageFromDetails ? withoutStrings(details) : details

  const message =
    messageFromDetails || description || error?.message || String(error)
  const payload = {
    message:
      remote && typeof message === 'string'
        ? withoutUpgradePrompt(message)
        : message
  }

  if (isMql) {
    if (error.code) payload.code = error.code
    if (error.status) payload.status = error.status
    if (statusCode) payload.statusCode = statusCode
    if (error.url) payload.url = error.url
    if (error.more) payload.more = error.more
    if (reportedDetails) payload.details = reportedDetails
  }

  if (isMql && isFirewallBlock(error)) {
    payload.message = FIREWALL_BLOCK.message
    payload.reason = FIREWALL_BLOCK.reason
    payload.hint = FIREWALL_BLOCK.hint
    delete payload.details
    return payload
  }

  const guidance = isMql && errorGuidance(error.code, context)
  if (guidance) {
    payload.reason =
      remote && guidance.capability ? 'not_in_plan' : guidance.reason
    payload.hint = toHint(guidance, context)
    if (guidance.message) payload.message = guidance.message
    if (guidance.capability) {
      payload.capability = guidance.capability
      if (remote) payload.pricing = PRICING_URL
      else payload.upgrade = { plan: 'pro', url: UPGRADE_URL }
    }
  }

  if (statusCode === 429) {
    payload.reason = QUOTA_GUIDANCE.reason
    payload.hint = toHint(QUOTA_GUIDANCE, { ...context, code: error.code })
  }

  const ownHint = isMql && context.hintOf?.(error, payload.hint, context)
  if (ownHint) payload.hint = ownHint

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

  return toToolResponse(
    true,
    'error',
    fitErrorPayload(withCappedMessage(payload)) ?? RESULT_TOO_LARGE_PAYLOAD
  )
}
