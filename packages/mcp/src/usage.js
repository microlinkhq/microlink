import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { version } = require('../package.json')

export const USER_AGENT = `microlink-mcp/${version}`

const MAX_AGENT_LENGTH = 64

export function toAgentTag (clientName) {
  if (typeof clientName !== 'string') return undefined
  const tag = clientName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_AGENT_LENGTH)
    .replace(/^-+|-+$/g, '')
  return tag || undefined
}

function usageHeaders ({ tool, clientName }) {
  const agent = toAgentTag(clientName)
  return {
    'user-agent': USER_AGENT,
    'x-microlink-tool': tool,
    ...(agent && { 'x-microlink-agent': agent })
  }
}

export function withUsageHeaders (headers, usage) {
  const tags = usageHeaders(usage)
  const kept = Object.entries(headers ?? {}).filter(
    ([name]) => !Object.hasOwn(tags, name.toLowerCase())
  )
  return { ...Object.fromEntries(kept), ...tags }
}
