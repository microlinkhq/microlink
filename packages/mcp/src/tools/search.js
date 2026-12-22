import { searchInputSchema } from '../schemas.js'
import { register } from './register.js'

const addPage = async (item, format) => {
  if (typeof item[format] !== 'function') return
  try {
    item[format] = await item[format]()
  } catch (error) {
    item[format] = null
    item[`${format}Error`] = error.code
  }
}

const searchWithPages = async (
  client,
  { query, html, markdown, ...options }
) => {
  const result = await client.search(query, options)
  const items = [result, ...result.results]
  await Promise.all([
    ...(html ? items.map(item => addPage(item, 'html')) : []),
    ...(markdown ? items.map(item => addPage(item, 'markdown')) : [])
  ])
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
            : 'Google as structured data. Takes `query` (not a URL). Requires an API key from `apiKey`, a saved login, or MICROLINK_API_KEY; with none of them, call `microlink_login` (existing account) or the checkout tools (to buy a plan).',
        remote:
          'Google as structured data. Takes `query` (not a URL). Runs on the API keys of the signed-in Microlink account.'
      },
      inputSchema: searchInputSchema,
      invoke: searchWithPages
    },
    settings
  )
}
