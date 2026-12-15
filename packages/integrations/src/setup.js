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

export const CLAUDE_CODE_REMOTE_COMMAND = `claude mcp add --scope user --transport http ${MCP_SERVER_NAME} ${MCP_SERVER_URL}`

export const CODEX_REMOTE_COMMAND = `codex mcp add ${MCP_SERVER_NAME} --url ${MCP_SERVER_URL}`

export const GEMINI_CLI_REMOTE_COMMAND = `gemini mcp add --scope user --transport http ${MCP_SERVER_NAME} ${MCP_SERVER_URL}`

export const CLAUDE_CONNECTOR_URL = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Microlink&connectorUrl=${encodeURIComponent(
  MCP_SERVER_URL
)}`

export const CURSOR_CONFIG_PATH = '~/.cursor/mcp.json'

export const CURSOR_CONFIG_JSON = JSON.stringify({
  mcpServers: { [MCP_SERVER_NAME]: { url: MCP_SERVER_URL } }
})

const VSCODE_SERVER_JSON = JSON.stringify({
  name: MCP_SERVER_NAME,
  type: 'http',
  url: MCP_SERVER_URL
})

export const VSCODE_ADD_COMMAND = `code --add-mcp '${VSCODE_SERVER_JSON}'`
