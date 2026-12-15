export const SEEDED_MCP_SERVERS = {
  github: { url: 'https://api.githubcopilot.com/mcp/' }
}

export const SEEDED_CURSOR_CONFIG = `${JSON.stringify(
  { mcpServers: SEEDED_MCP_SERVERS },
  null,
  2
)}\n`
