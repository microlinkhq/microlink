import {
  asErrorResult,
  asToolResult,
  client,
  resolveApiKey
} from '../microlink-client.js'
import { outputSchemas } from '../output-schemas.js'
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

export const INTERACTIVE_ANNOTATIONS = {
  readOnlyHint: false,
  openWorldHint: true
}

export const NON_DESTRUCTIVE_WRITE_ANNOTATIONS = {
  ...INTERACTIVE_ANNOTATIONS,
  destructiveHint: false
}

// Human-friendly titles shown by MCP clients for each tool.
const TITLES = {
  login: 'Sign in to Microlink',
  list_plans: 'Plans',
  create_checkout_session: 'Create checkout session',
  get_checkout_session: 'Checkout session status',
  docs: 'Product docs',
  metadata: 'Metadata',
  logo: 'Logo',
  markdown: 'Markdown',
  html: 'HTML',
  text: 'Plain text',
  screenshot: 'Screenshot',
  pdf: 'PDF',
  embed: 'Embed',
  video: 'Video',
  audio: 'Audio',
  links: 'Links',
  images: 'Images',
  videos: 'Videos',
  audios: 'Audios',
  emails: 'Emails',
  technologies: 'Technologies',
  lighthouse: 'Lighthouse',
  search: 'Google search',
  function: 'Function',
  extract: 'Extract'
}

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

export function register (
  server,
  name,
  description,
  inputSchema,
  invoke,
  annotations = READ_ONLY_ANNOTATIONS
) {
  // Every tool wraps its result as `structuredContent.data`; the output
  // schema describes that `data` value (see output-schemas.js). Error
  // results are exempt: the SDK skips output validation when `isError`.
  const key = name.replace(/^microlink_/, '')
  const dataSchema = outputSchemas[key]
  const outputSchema = dataSchema ? { data: dataSchema } : undefined
  const title = TITLES[key]

  server.registerTool(
    name,
    { title, description, inputSchema, outputSchema, annotations },
    async (args, extra) => {
      const parsed = inputSchema.safeParse(args)

      if (!parsed.success) {
        return asErrorResult({
          message: 'Input validation failed.',
          issues: parsed.error.issues
        })
      }

      const headerApiKey = getApiKeyFromRequestHeaders(
        extra?.requestInfo?.headers
      )
      let apiKey

      try {
        apiKey = resolveApiKey(parsed.data.apiKey, headerApiKey)
        const params = {
          ...parsed.data,
          headers: withUsageHeaders(parsed.data.headers, {
            tool: key,
            clientName: server.server?.getClientVersion()?.name
          }),
          ...(apiKey && { apiKey }),
          ...(extra?.signal && { signal: extra.signal })
        }

        const value = await invoke(client, params)
        return asToolResult(value)
      } catch (error) {
        return asErrorResult(error, {
          hasApiKey: Boolean(apiKey),
          keyFromHeader: !parsed.data.apiKey && Boolean(headerApiKey)
        })
      }
    }
  )
}
