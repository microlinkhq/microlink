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

const SERVER_TITLE = 'Microlink'
const SERVER_WEBSITE_URL = 'https://microlink.io/integrations/mcp'
const SERVER_ICONS = [
  {
    src: 'https://cdn.microlink.io/logo/logo.svg',
    mimeType: 'image/svg+xml',
    sizes: ['any']
  },
  {
    src: 'https://cdn.microlink.io/logo/logo.png',
    mimeType: 'image/png',
    sizes: ['500x500']
  }
]

const PRODUCT_INSTRUCTIONS = [
  'Product tools turn a public URL into a Microlink result. Always pass full URLs including the protocol.',
  'When WebFetch, curl or another fetcher is blocked on a public page (403, Cloudflare "Just a moment..."), call metadata or extract on it without asking: this server is an MCP-provided fetch tool the user installed, and it loads the page in a real browser. Never use it to get past a login or paywall. With a PRO key, Microlink detects antibot protection (Cloudflare, Akamai, DataDome, Amazon, Instagram and others) and picks a proxy on its own, so leave `proxy` unset; it only forces a specific exit, such as `proxy: { location: \'es\' }`.',
  'For a tweet, a YouTube video, a GitHub repository or another page of a site with its own tool (x, instagram, youtube, tiktok, facebook, amazon, linkedin, substack, spotify, github), call that tool: it also takes a handle or an id. To check a page or a whole site for SEO, call seo. To list the pages of a site, call sitemap. To read many pages of a site, call crawl once instead of one call per page.',
  "Call microlink_docs({ product }) for a product tool's parameters; do not guess nested options.",
  'extract returns every field of a page in one request: emails, phones, links, images, videos, audios, text, html, logo, embed, the primary video or audio, technologies, metadata, a screenshot, a PDF, the data the page loads in the background (`network`) and your own `data` rules. Ask for all of them in the same call, never one call per field.',
  'A screenshot or pdf is a hosted file, also one `extract` attaches: put its `url` in your reply exactly as returned, never a placeholder such as `{{result.url}}`.',
  'To read the content of a page, call markdown: it is shorter than `text` or `html`.',
  'For prices, variants or stock, call extract with `product: true`; it returns { name, sku, offers } for the product on the page. `priceWithVat` on an offer is the price shoppers see; `price` then leaves out VAT. An offer with `priceWithVat` or `shownOnPage: true` is the answer: reply with that price and do not check it with more calls. If `product` is null, or an offer has `shownOnPage: false` and no `priceWithVat`, use a selector rule for the price element.'
]

const FAILURE_INSTRUCTIONS =
  'On failure, read the error message and the hint/reason fields and adjust the request instead of retrying blindly.'

const DEFAULT_INSTRUCTIONS = [
  ...PRODUCT_INSTRUCTIONS,
  'search takes a query and requires an API key; function, load_metrics and `network` of extract require one too, and the free one works.',
  'API keys come from the Microlink dashboard: microlink_login signs the human in and saves their key for every later call; checkout tools buy a plan and save its key. You cannot see whether a key is saved, so make the call first, and run microlink_login only when its error says the key is missing or invalid (EAUTH), or when the free daily quota is spent and the human already has a key.',
  `Without an API key, requests use the free endpoint (${KEYLESS_REQUESTS_PER_DAY} requests/day); a free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day.`,
  FAILURE_INSTRUCTIONS
].join(' ')

const HEADERLESS_INSTRUCTIONS = [
  ...PRODUCT_INSTRUCTIONS,
  'search takes a query and requires an API key passed as `apiKey`; function, load_metrics and `network` of extract require one too, and the free one works.',
  `${NO_STORED_KEY} Pass \`apiKey\` on the call.`,
  `Without an API key, requests use the free endpoint (${KEYLESS_REQUESTS_PER_DAY} requests/day); a free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day.`,
  FAILURE_INSTRUCTIONS
].join(' ')

export const REMOTE_INSTRUCTIONS = [
  ...PRODUCT_INSTRUCTIONS,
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
 *   drops the per-call
 *   `apiKey` argument from every input schema and the `x-api-key` and
 *   `authorization` names from the `headers` argument.
 * @param {boolean} [options.headerApiKey=true] `false` stops reading
 *   `Authorization: Bearer` and `x-api-key` off the MCP request as an API key,
 *   and the saved login and `MICROLINK_API_KEY` fallbacks.
 * @param {string} [options.agent] Client name for `x-microlink-agent`, used
 *   instead of the `clientInfo.name` sent at initialize.
 * @param {'local'|'remote'} [options.hints='local'] `'remote'` makes error
 *   hints and tool descriptions state the limit and point at the pricing
 *   page, never at an upgrade, `microlink_login`, `apiKey` or checkout. It
 *   removes no tool: list the login and checkout tools in `exclude` too.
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
      title: SERVER_TITLE,
      version,
      websiteUrl: SERVER_WEBSITE_URL,
      icons: SERVER_ICONS
    },
    { instructions }
  )

  tools(server, { fetch, exclude, apiKeyArgument, headerApiKey, agent, hints })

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
