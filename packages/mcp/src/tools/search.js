import { searchInputSchema } from '../schemas.js'
import { register } from './register.js'

export function search (server) {
  register(
    server,
    'microlink_search',
    'Google as structured data. Takes `query` (not a URL). Requires an API key from `apiKey`, a saved login, or MICROLINK_API_KEY; with none of them, call `microlink_login` (existing account) or the checkout tools (to buy a plan).',
    searchInputSchema,
    (client, { query, ...options }) => client.search(query, options)
  )
}
