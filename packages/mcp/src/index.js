import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { tools } from './tools/index.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from './free-tier.js'

const require = createRequire(import.meta.url)
const { version: pkgVersion } = require('../package.json')

const DEFAULT_INSTRUCTIONS = [
  'Product tools turn a public URL into a Microlink result. Always pass full URLs including the protocol.',
  "Call microlink_docs({ product }) for a product tool's parameters; do not guess nested options.",
  'video/audio return the primary playable asset; videos/audios/links/images collect every match on the page.',
  'extract is custom MQL rules, not full-page markdown/html/text. search takes a query and requires an API key.',
  'API keys come from the Microlink dashboard: microlink_login signs the human in and saves their key for every later call; checkout tools buy a plan and save its key. On EAUTH (invalid key) or a missing key, run microlink_login.',
  `Without an API key, requests use the free endpoint (${KEYLESS_REQUESTS_PER_DAY} requests/day); a free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day.`,
  'On failure, read the error message and the hint/reason fields and adjust the request instead of retrying blindly.'
].join(' ')

export function createMicrolinkServer ({
  name = 'microlink-mcp-server',
  version = pkgVersion,
  instructions = DEFAULT_INSTRUCTIONS
} = {}) {
  const server = new McpServer(
    {
      name,
      version
    },
    { instructions }
  )

  tools(server)

  return server
}

export async function startStdioServer ({
  server = createMicrolinkServer(),
  transport = new StdioServerTransport()
} = {}) {
  await server.connect(transport)
  return { server, transport }
}

export async function shutdown ({ server, signal }) {
  if (signal) {
    console.error(`Received ${signal}. Shutting down...`)
  }

  try {
    await server.close()
  } catch {
    // No-op on shutdown.
  }

  process.exit(0)
}

export async function main () {
  const { server } = await startStdioServer()

  ;['SIGINT', 'SIGTERM'].forEach(signal => {
    process.on(signal, () => {
      shutdown({ server, signal })
    })
  })
}

const isEntryPoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isEntryPoint) {
  main().catch(error => {
    console.error('Failed to start Microlink stdio MCP server:', error)
    process.exit(1)
  })
}

export default createMicrolinkServer
