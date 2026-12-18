import { readFileSync } from 'node:fs'

import { CLIENTS } from './clients.js'
import {
  INTEGRATIONS_PATH,
  MCP_SERVER_URL,
  SITE_ORIGIN,
  VERIFY_PROMPT,
  VERIFY_URL,
  integrationUrl
} from './setup.js'
import {
  BEFORE_CONNECTING,
  CAPABILITIES,
  DATA_ACCESS,
  LISTING_INTRO
} from './listing.js'

const MCP_DOCS_URL = `${SITE_ORIGIN}/docs/api/getting-started/mcp`
export const INTEGRATIONS_URL = `${SITE_ORIGIN}${INTEGRATIONS_PATH}`

const PARAGRAPH = '\n\n'

const unbold = text => text.replace(/\*\*/g, '')

export const blockText = block => (block.code ? block.code : unbold(block))

const clientBlocks = client => {
  const blocks = client.agent.map(blockText)
  return client.notes.length
    ? [...blocks, client.notes.map(unbold).join(' ')]
    : blocks
}

const inlineSteps = client => clientBlocks(client).join(' ')

const setupStep = clients => {
  if (clients.length === 1) return clientBlocks(clients[0]).join(PARAGRAPH)
  return [
    'Work out which client you are running in, then follow its steps. If you cannot tell, ask the person.',
    clients
      .map(client => `- ${client.label}: ${inlineSteps(client)}`)
      .concat(
        `- Any other MCP client: add ${MCP_SERVER_URL} as a remote MCP server (Streamable HTTP) and sign in to Microlink when it asks.`
      )
      .join(PARAGRAPH)
  ].join(PARAGRAPH)
}

export const AGENT_COPY_TEMPLATE = readFileSync(
  new URL('./agent-copy.md', import.meta.url),
  'utf8'
).trimEnd()

const PLACEHOLDER = /\{\{([A-Z_]+)\}\}/g

export const renderTemplate = (template, values) =>
  template.replace(PLACEHOLDER, (_, name) => {
    if (values[name] === undefined) {
      throw new Error(`agent copy template: no value for {{${name}}}`)
    }
    return values[name]
  })

const SHARED_VALUES = {
  LISTING_INTRO,
  MCP_SERVER_URL,
  VERIFY_URL,
  VERIFY_PROMPT,
  CAPABILITIES: CAPABILITIES.map(({ name, text }) => `- ${name}: ${text}`).join(
    '\n'
  ),
  DATA_ACCESS: DATA_ACCESS.map(sentence => `- ${sentence}`).join('\n'),
  BEFORE_CONNECTING,
  DOCS_URL: MCP_DOCS_URL,
  INTEGRATIONS_URL
}

export const agentCopy = ({ clients, url }) =>
  renderTemplate(AGENT_COPY_TEMPLATE, {
    ...SHARED_VALUES,
    PAGE_URL: url,
    SETUP: setupStep(clients)
  })

export const copyFor = id =>
  agentCopy({
    clients: CLIENTS.filter(client => client.id === id),
    url: integrationUrl(id)
  })

export const hubCopy = () =>
  agentCopy({ clients: CLIENTS, url: INTEGRATIONS_URL })
