import { searchInputSchema } from '../schemas.js'
import { register } from './register.js'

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
      invoke: (client, { query, ...options }) => client.search(query, options)
    },
    settings
  )
}
