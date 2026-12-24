const TYPE_BY_WORD = {
  image: 'images',
  images: 'images',
  maps: 'maps',
  news: 'news',
  patents: 'patents',
  places: 'places',
  scholar: 'scholar',
  shopping: 'shopping',
  video: 'videos',
  videos: 'videos'
}

const TYPE_WORDS = Object.keys(TYPE_BY_WORD).join('|')

const TYPE_IN_ACTION = new RegExp(`\\b(${TYPE_WORDS})\\b`, 'i')
const TYPE_BEFORE_QUERY = new RegExp(
  `^\\s*(?:(?:on|in|the|google)\\s+)*(${TYPE_WORDS})\\s+(?:for|of|about)\\s+`,
  'i'
)
const SURFACE_AFTER_QUERY = new RegExp(
  `(?<!\\s)\\s+(?:on|in|with|via)\\s+google(?:\\s+(${TYPE_WORDS}))?\\s*$`,
  'i'
)
const WEB = /\bthe web\b/i
const JOINER_BEFORE_QUERY =
  /^(?:\.com)?\s*(?:(?:on|in)\s+)?(?:(?:the web|google)\b\s*)?(?:(?:for|about)\b|:)?\s*/i
const OF = /^\s*of\s+/i
const JOINER_AFTER_QUERY = /(?<!\s)\s+(?:on|in|with|via)\s*$/i

const typeOf = word => TYPE_BY_WORD[word?.toLowerCase()]

/**
 * The words to search for and where: "search google maps for ramen madrid" is
 * "ramen madrid" in maps. `action` is the part of the text that asks for it.
 */
export const searchQuery = (text, action) => {
  const before = action ? text.slice(0, action.start) : ''
  const asked = action ? text.slice(action.start, action.end) : ''
  const after = action ? text.slice(action.end) : text

  if (!after.trim()) {
    return {
      query: before.replace(JOINER_AFTER_QUERY, '').trim(),
      type: typeOf(TYPE_IN_ACTION.exec(asked)?.[1]) ?? 'search'
    }
  }

  const asksForType = TYPE_IN_ACTION.test(asked)
  const typed = TYPE_BEFORE_QUERY.exec(after)
  const surface = SURFACE_AFTER_QUERY.exec(after)
  const type = WEB.test(asked)
    ? undefined
    : typeOf(TYPE_IN_ACTION.exec(asked)?.[1]) ??
    typeOf(typed?.[1]) ??
    typeOf(surface?.[1])

  return {
    query: after
      .replace(SURFACE_AFTER_QUERY, '')
      .replace(typed ? TYPE_BEFORE_QUERY : JOINER_BEFORE_QUERY, '')
      .replace(asksForType ? OF : '', '')
      .trim(),
    type: type ?? 'search'
  }
}
