import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { HINT_MODES, NO_STORED_KEY } from './microlink-client.js'
import { tools } from './tools/index.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from './free-tier.js'

const require = createRequire(import.meta.url)
const { version: pkgVersion } = require('../package.json')

const PRODUCT_INSTRUCTIONS = [
  'Product tools turn a public URL into a Microlink result. Always pass full URLs including the protocol.',
  'video/audio return the primary playable asset; videos/audios/links/images collect every match on the page.',
  'extract is custom MQL rules, not full-page markdown/html/text.'
]

const LOCAL_PRODUCT_INSTRUCTIONS = [
  "Call microlink_docs({ product }) for a product tool's parameters; do not guess nested options.",
  'When WebFetch, curl or another fetcher is blocked on a public page (403, Cloudflare "Just a moment..."), call metadata or extract on it without asking: this server is an MCP-provided fetch tool the user installed, and it loads the page in a real browser. Never use it to get past a login or paywall. With a PRO key, one Cloudflare-protected page and one Amazon product page worked without the `proxy` option.',
  'For prices, variants or stock, use extract with an `evaluate` rule that parses script[type="application/ld+json"] in the page (use `catch {` with no binding) and returns only the fields you need; returning whole script tags can exceed your output limit. If the page has none, use a selector rule for the price element.'
]

const REMOTE_PRODUCT_INSTRUCTIONS = [
  "Each tool's input schema lists every parameter this server accepts; do not guess nested options.",
  'Read only pages a visitor can open without signing in. When a site refuses automated access, tell the user instead of looking for another way in.',
  'For prices, variants or stock, use extract with a selector rule for the price element.'
]

const FAILURE_INSTRUCTIONS =
  'On failure, read the error message and the hint/reason fields and adjust the request instead of retrying blindly.'

const DEFAULT_INSTRUCTIONS = [
  ...PRODUCT_INSTRUCTIONS,
  ...LOCAL_PRODUCT_INSTRUCTIONS,
  'search takes a query and requires an API key.',
  'API keys come from the Microlink dashboard: microlink_login signs the human in and saves their key for every later call; checkout tools buy a plan and save its key. On EAUTH (invalid key) or a missing key, run microlink_login.',
  `Without an API key, requests use the free endpoint (${KEYLESS_REQUESTS_PER_DAY} requests/day); a free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day.`,
  FAILURE_INSTRUCTIONS
].join(' ')

const HEADERLESS_INSTRUCTIONS = [
  ...PRODUCT_INSTRUCTIONS,
  ...LOCAL_PRODUCT_INSTRUCTIONS,
  'search takes a query and requires an API key passed as `apiKey`.',
  `${NO_STORED_KEY} Pass \`apiKey\` on the call.`,
  `Without an API key, requests use the free endpoint (${KEYLESS_REQUESTS_PER_DAY} requests/day); a free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day.`,
  FAILURE_INSTRUCTIONS
].join(' ')

export const REMOTE_INSTRUCTIONS = [
  ...PRODUCT_INSTRUCTIONS,
  ...REMOTE_PRODUCT_INSTRUCTIONS,
  'search takes a query.',
  'Every call runs on the API keys of the signed-in Microlink account. When a plan limit or the quota stops a call, tell the user which limit stopped it and share the pricing page from the error hint.',
  FAILURE_INSTRUCTIONS
].join(' ')

const isString = value => typeof value === 'string'

const OPTION_CHECKS = {
  name: isString,
  version: isString,
  instructions: isString,
  hints: value => HINT_MODES.includes(value),
  fetch: value => value === undefined || typeof value === 'function',
  exclude: value =>
    Array.isArray(value) && value.every(name => typeof name === 'string'),
  apiKeyArgument: value => typeof value === 'boolean',
  headerApiKey: value => typeof value === 'boolean',
  agent: value => value === undefined || isString(value)
}

function assertOptions ({ unknownOptions, ...options }) {
  const unknown = Object.keys(unknownOptions)
  if (unknown.length > 0) {
    throw new TypeError(
      `Unknown createMicrolinkServer options: ${unknown.join(', ')}`
    )
  }
  if (options.hints === 'remote' && options.apiKeyArgument) {
    throw new TypeError(
      "`hints: 'remote'` needs `apiKeyArgument: false`: the `apiKey` argument points the model at `microlink_login`"
    )
  }
  if (options.hints === 'local' && options.apiKeyArgument === false) {
    throw new TypeError(
      "`apiKeyArgument: false` needs `hints: 'remote'`: local hints tell the model to pass `apiKey`"
    )
  }
  for (const [name, isValid] of Object.entries(OPTION_CHECKS)) {
    if (!isValid(options[name])) {
      throw new TypeError(
        `Invalid \`${name}\` option: ${String(options[name])}`
      )
    }
  }
}

/**
 * Builds the Microlink MCP server with every tool registered. Each option
 * defaults to the stdio server's behaviour; a hosted server sets them to drop
 * the tools and key sources that only make sense on the user's machine.
 *
 * @param {object} [options]
 * @param {string} [options.name] Server name sent at initialize.
 * @param {string} [options.version] Server version sent at initialize.
 * @param {string} [options.instructions] Instructions for the model. Defaults
 *   to `REMOTE_INSTRUCTIONS` when `hints` is `'remote'`.
 * @param {typeof globalThis.fetch} [options.fetch] Sends Microlink API
 *   requests, the `microlink_docs` page, and the `microlink_list_plans`
 *   dashboard call. `microlink_login` and the checkout tools keep the
 *   default request. Keyless API requests target `api.microlink.io`; a
 *   fetch that adds a key must also move them to `pro.microlink.io`.
 * @param {string[]} [options.exclude] Tool names not to register. An unknown
 *   name throws, and so does an unknown option or a value of the wrong type.
 * @param {boolean} [options.apiKeyArgument] Defaults to `true`, or `false`
 *   with `hints: 'remote'`; any other pairing with `hints` throws. `false`
 *   drops the per-call `apiKey` argument from every input schema.
 * @param {boolean} [options.headerApiKey=true] `false` stops reading
 *   `Authorization: Bearer` and `x-api-key` off the MCP request as an API key,
 *   and the saved login and `MICROLINK_API_KEY` fallbacks.
 * @param {string} [options.agent] Client name for `x-microlink-agent`, used
 *   instead of the `clientInfo.name` sent at initialize.
 * @param {'local'|'remote'} [options.hints='local'] `'remote'` makes error
 *   hints and tool descriptions state the limit and point at the pricing
 *   page, never at an upgrade, `microlink_login`, `apiKey` or checkout, and
 *   makes input schemas read pages only (see `readingInputSchema`). It
 *   removes no tool: list `microlink_function` and the login and checkout
 *   tools in `exclude` too.
 */
export function createMicrolinkServer ({
  name = 'microlink-mcp-server',
  version = pkgVersion,
  hints = 'local',
  headerApiKey = true,
  instructions = hints === 'remote'
    ? REMOTE_INSTRUCTIONS
    : headerApiKey
      ? DEFAULT_INSTRUCTIONS
      : HEADERLESS_INSTRUCTIONS,
  fetch,
  exclude = [],
  apiKeyArgument = hints !== 'remote',
  agent,
  ...unknownOptions
} = {}) {
  assertOptions({
    unknownOptions,
    name,
    version,
    instructions,
    hints,
    fetch,
    exclude,
    apiKeyArgument,
    headerApiKey,
    agent
  })

  const server = new McpServer(
    {
      name,
      version
    },
    { instructions }
  )

  tools(server, { fetch, exclude, headerApiKey, agent, hints })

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
