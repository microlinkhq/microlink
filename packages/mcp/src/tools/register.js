import {
  asErrorResult,
  asToolResult,
  client,
  resolveApiKey
} from '../microlink-client.js'
import { page as docsPage, products as docsProducts } from 'microlink.io/docs'
import { z } from 'zod'

import { outputSchemas } from '../output-schemas.js'
import { withExplicitApiKey, withoutApiKey } from '../schemas.js'
import { withUsageHeaders } from '../usage.js'

function getHeaderValueCaseInsensitive (headers, headerName) {
  if (!headers || typeof headers !== 'object') {
    return undefined
  }

  const lookup = headerName.toLowerCase()

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lookup) {
      return Array.isArray(value) ? value[0] : value
    }
  }

  return undefined
}

function getApiKeyFromRequestHeaders (headers) {
  const authorization = getHeaderValueCaseInsensitive(headers, 'authorization')

  if (typeof authorization === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
    const bearerToken = match?.[1]?.trim()
    if (bearerToken) return bearerToken
  }

  const xApiKey = getHeaderValueCaseInsensitive(headers, 'x-api-key')
  if (typeof xApiKey === 'string') {
    const token = xApiKey.trim()
    if (token) return token
  }

  return undefined
}

// Tools are remote reads and never modify the caller's environment. Product
// tools hit the Microlink API; `microlink_docs` fetches public markdown from
// microlink.io. `microlink_function` is the exception: it runs caller-supplied
// code against the live page, so it is not declared read-only.
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: true
}

export const NON_DESTRUCTIVE_WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: true
}

// Human-friendly titles shown by MCP clients for each tool.
const TITLES = {
  login: 'Sign in to Microlink',
  list_plans: 'Plans',
  create_checkout_session: 'Create checkout session',
  get_checkout_session: 'Checkout session status',
  docs: 'Product docs',
  metadata: 'Metadata',
  brand: 'Brand',
  markdown: 'Markdown',
  screenshot: 'Screenshot',
  pdf: 'PDF',
  lighthouse: 'Lighthouse',
  search: 'Google search',
  sitemap: 'Sitemap',
  crawl: 'Crawl',
  function: 'Function',
  extract: 'Extract',
  load_metrics: 'Load metrics',
  seo: 'SEO',
  x: 'X (Twitter)',
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  amazon: 'Amazon',
  linkedin: 'LinkedIn',
  substack: 'Substack',
  spotify: 'Spotify',
  github: 'GitHub'
}

const withDocsLink = (description, product) =>
  docsProducts.includes(product)
    ? `${description} Docs: ${docsPage(product)}`
    : description

// Common shape: a tool that maps to `client.<method>(url, options)`.
export function urlMethod (method) {
  return (client, { url, ...options }) => client[method](url, options)
}

// Capability tools nest their config under a key (e.g. `screenshot: { ... }`)
// to match the Microlink API surface; the library takes a flat options bag, so
// flatten the config back out before calling it.
export function capabilityMethod (method, key) {
  return (client, { url, [key]: config, ...rest }) => {
    const options =
      config !== null && typeof config === 'object'
        ? { ...config, ...rest }
        : rest
    return client[method](url, options)
  }
}

export async function readData (client, url, options, warn) {
  const { data, warnings } = await client.request(url, options)
  warn(warnings)
  return data
}

const TRUNCATED_SCHEMA = z
  .boolean()
  .optional()
  .describe('true when `data` was cut to the tool result size limit.')

const DATA_RULE_TOOLS = ['extract', 'metadata']

const WARNINGS_SCHEMA = z
  .record(z.string(), z.string())
  .optional()
  .describe(
    'Why a `type` function failed, by query parameter. Its field is `null`, or a list without the values that failed.'
  )

const CREDENTIAL_HEADER_NAMES = ['x-api-key', 'authorization']

const withoutCredentialHeaders = headers =>
  headers &&
  Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) => !CREDENTIAL_HEADER_NAMES.includes(name.toLowerCase())
    )
  )

const TOOL_OUTPUT_SCHEMAS = Object.fromEntries(
  Object.entries(outputSchemas).map(([key, dataSchema]) => [
    key,
    {
      data: dataSchema,
      truncated: TRUNCATED_SCHEMA,
      ...(DATA_RULE_TOOLS.includes(key) && { warnings: WARNINGS_SCHEMA })
    }
  ])
)

export function register (
  server,
  {
    name,
    description,
    inputSchema,
    invoke,
    whole,
    hintOf,
    docs,
    annotations = READ_ONLY_ANNOTATIONS
  },
  {
    exclude = [],
    apiKeyArgument = true,
    headerApiKey = true,
    agent,
    hints = 'local',
    fetch
  } = {}
) {
  if (exclude.includes(name)) return name

  const key = name.replace(/^microlink_/, '')
  const outputSchema = TOOL_OUTPUT_SCHEMAS[key]
  const title = TITLES[key]
  const schema = !apiKeyArgument
    ? withoutApiKey(inputSchema)
    : headerApiKey
      ? inputSchema
      : withExplicitApiKey(inputSchema)

  server.registerTool(
    name,
    {
      title,
      description: withDocsLink(
        typeof description === 'string' ? description : description[hints],
        docs ?? key
      ),
      inputSchema: schema,
      outputSchema,
      annotations: { title, ...annotations }
    },
    async (args, extra) => {
      const parsed = schema.safeParse(args)

      if (!parsed.success) {
        return asErrorResult({
          message: 'Input validation failed.',
          issues: parsed.error.issues
        })
      }

      const requestApiKey = headerApiKey
        ? getApiKeyFromRequestHeaders(extra?.requestInfo?.headers)
        : undefined
      let apiKey

      try {
        apiKey = resolveApiKey(parsed.data.apiKey, requestApiKey, {
          localKeys: headerApiKey
        })
        const callerHeaders = apiKeyArgument
          ? parsed.data.headers
          : withoutCredentialHeaders(parsed.data.headers)
        const params = {
          ...parsed.data,
          headers: withUsageHeaders(callerHeaders, {
            tool: key,
            clientName: agent ?? server.server?.getClientVersion()?.name
          }),
          ...(apiKey && { apiKey }),
          ...(extra?.signal && { signal: extra.signal }),
          ...(fetch && { fetch })
        }

        let warnings
        const value = await invoke(client, params, found => {
          warnings = found
        })
        return asToolResult(value, outputSchema?.data, whole, warnings)
      } catch (error) {
        return asErrorResult(error, {
          hints,
          hintOf: hintOf && ((...found) => hintOf(parsed.data, ...found)),
          hasApiKey: Boolean(apiKey),
          keyFromHeader: !parsed.data.apiKey && Boolean(requestApiKey),
          localKeys: headerApiKey
        })
      }
    }
  )

  return name
}
