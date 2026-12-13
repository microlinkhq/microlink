import { contentWidth, cutToWidth, toResultText } from '../fit-result.js'
import { searchInputSchema } from '../schemas.js'
import { register } from './register.js'

const CONTENT_FIELDS = ['markdown', 'html']

const isRecord = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const resultsOf = page => (Array.isArray(page.results) ? page.results : [])

const copyPage = page => ({
  ...page,
  ...(Array.isArray(page.results) && {
    results: page.results.map(result =>
      isRecord(result) ? { ...result } : result
    )
  })
})

const contentOwners = page => [page, ...resultsOf(page).filter(isRecord)]

function contentSlots (page) {
  return contentOwners(page).flatMap(owner =>
    CONTENT_FIELDS.filter(field => typeof owner[field] === 'string').map(
      field => ({ owner, field, width: contentWidth(owner[field]) })
    )
  )
}

function fairShares (slots, room) {
  let remaining = room
  const bySize = [...slots].sort((a, b) => a.width - b.width)
  return new Map(
    bySize.map((slot, index) => {
      const share = Math.min(
        slot.width,
        Math.floor(remaining / (bySize.length - index))
      )
      remaining -= share
      return [slot, share]
    })
  )
}

/**
 * Splits the result budget evenly across the `markdown` and `html` of a search
 * page and its results, so every result keeps its title, url and snippet
 * instead of the first results taking the whole budget.
 */
export function shareSearchContent (page, budget) {
  if (!isRecord(page)) return page
  const shared = copyPage(page)
  const slots = contentSlots(shared)
  if (slots.length === 0) return page

  const texts = slots.map(({ owner, field }) => owner[field])
  for (const { owner, field } of slots) owner[field] = ''
  const room = budget - toResultText(shared).length
  if (room < 0) return page

  const shares = fairShares(slots, room)
  slots.forEach((slot, index) => {
    slot.owner[slot.field] = cutToWidth(texts[index], shares.get(slot))
  })
  return shared
}

export function search (server, settings) {
  return register(
    server,
    {
      name: 'microlink_search',
      description: {
        local:
          'Google as structured data. Takes `query` (not a URL). Requires an API key from `apiKey`, a saved login, or MICROLINK_API_KEY; with none of them, call `microlink_login` (existing account) or the checkout tools (to buy a plan).',
        remote:
          'Google as structured data. Takes `query` (not a URL). Runs on the API keys of the signed-in Microlink account.'
      },
      inputSchema: searchInputSchema,
      invoke: (client, { query, ...options }) => client.search(query, options),
      shareBudget: shareSearchContent
    },
    settings
  )
}
