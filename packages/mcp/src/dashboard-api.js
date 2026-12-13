const DEFAULT_DASHBOARD_URL = 'https://dashboard.microlink.io'
const DEFAULT_CONNECT_TIMEOUT_MS = 5 * 60 * 1000

export const dashboardUrl = () =>
  process.env.MICROLINK_DASHBOARD_URL || DEFAULT_DASHBOARD_URL

export const connectTimeoutMs = () => {
  const raw = process.env.MICROLINK_CONNECT_TIMEOUT_MS
  const parsed = raw == null || raw === '' ? NaN : Number(raw)
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_CONNECT_TIMEOUT_MS
}

export class DashboardApiError extends Error {
  constructor (payload) {
    super(payload.message)
    this.payload = payload
  }
}

export async function request (path, options = {}, fetchFn = fetch) {
  const response = await fetchFn(`${dashboardUrl()}${path}`, options)
  const body = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new DashboardApiError({
      message:
        body.error ||
        `Dashboard request failed with status ${response.status}.`,
      reason: 'dashboard_request_failed',
      statusCode: response.status,
      hint: 'Check the input and retry only after correcting the reported error.'
    })
  }

  return body
}

export function connectUrl ({ port, state, query = {} }) {
  const url = new URL('/connect', dashboardUrl())
  url.searchParams.set('port', String(port))
  url.searchParams.set('state', state)
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value)
  }
  return url.toString()
}

export const dashboardOrigin = () => new URL(dashboardUrl()).origin
