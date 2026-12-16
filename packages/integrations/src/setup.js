export const MCP_SERVER_URL = 'https://mcp.microlink.io'

export const MCP_SERVER_NAME = 'microlink'

export const SITE_HOST = 'microlink.io'

export const SITE_ORIGIN = `https://${SITE_HOST}`

export const INTEGRATIONS_PATH = '/integrations'

export const integrationPath = id => `${INTEGRATIONS_PATH}/${id}`

export const integrationUrl = id => `${SITE_ORIGIN}${integrationPath(id)}`

export const setupPrompt = (path = INTEGRATIONS_PATH) =>
  `Set up Microlink from ${SITE_HOST}${path}`

export const VERIFY_URL = 'https://microlink.io'

export const VERIFY_PROMPT = `Take a screenshot of ${VERIFY_URL}`

export const HERMES_COMMAND = `hermes mcp add ${MCP_SERVER_NAME} --url ${MCP_SERVER_URL} --auth oauth`

export const OPENCLAW_COMMAND = `openclaw mcp add ${MCP_SERVER_NAME} --url ${MCP_SERVER_URL} --transport streamable-http --auth oauth`

export const OPENCLAW_LOGIN_COMMAND = `openclaw mcp login ${MCP_SERVER_NAME}`

export const OPENCLAW_CHECK_COMMAND = `openclaw mcp doctor ${MCP_SERVER_NAME} --probe`

export const MANUS_CONNECTORS_URL = 'https://manus.im/app?openConnectors=true'

export const CLAUDE_CONNECTOR_URL = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Microlink&connectorUrl=${encodeURIComponent(
  MCP_SERVER_URL
)}`
