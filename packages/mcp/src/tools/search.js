import { shareSpace } from '../fit-result.js'
import { searchInputSchema } from '../schemas.js'
import { register } from './register.js'

const addPage = async (item, format, signal) => {
  if (typeof item[format] !== 'function') return
  try {
    item[format] = await item[format]()
  } catch (error) {
    if (signal?.aborted) throw error
    item[format] = null
    item[`${format}Error`] = error.code
  }
}

const searchWithPages = async (
  client,
  { query, html, markdown, ...options }
) => {
  const result = await client.search(query, options)
  const formats = [html && 'html', markdown && 'markdown'].filter(Boolean)
  for (const format of formats) {
    await addPage(result, format, options.signal)
    await Promise.all(
      result.results.map(item => addPage(item, format, options.signal))
    )
  }
  const pages = [result, ...result.results].flatMap(item =>
    formats.map(format => [item, format])
  )
  shareSpace(
    result,
    pages.filter(([item, format]) => typeof item[format] === 'string')
  )
  return result
}

export function search (server, settings) {
  return register(
    server,
    {
      name: 'microlink_search',
      description: {
        local:
          settings?.headerApiKey === false
            ? 'Google as structured data. Takes `query` (not a URL). Requires an API key passed as `apiKey`. This server does not read a saved login or MICROLINK_API_KEY.'
            : 'Google as structured data. Takes `query` (not a URL). Call it first, without signing in: it uses the API key of `apiKey`, a saved login, or MICROLINK_API_KEY, and you cannot see whether one is saved. Only when it answers that the key is missing or invalid, call `microlink_login` (existing account) or the checkout tools (to buy a plan).',
        remote:
          'Google as structured data. Takes `query` (not a URL). Runs on the API keys of the signed-in Microlink account.'
      },
      inputSchema: searchInputSchema,
      invoke: searchWithPages
    },
    settings
  )
}
