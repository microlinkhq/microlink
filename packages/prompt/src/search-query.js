import { URL_MASK } from './url.js'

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
const CLOSING_MARK =
  /^\s*(?:[\p{Sentence_Terminal}\p{Pd}\p{Pe}\p{Pf},;:…、，；："']{1,2}|\.{3})\s*$/u
const POLITE_OPENING = /^\s*please\b/i
const WEB = /\bthe web\b/i
const ADDRESS_WORD = /(?<!\S)\S*(?:[\p{L}\p{N}]\.(?=[\p{L}\p{N}])|:\/\/)\S*/gu
const COMMAND_PREFIX = /^(?:search|google|web|up):(?!\/\/)/i
const SURFACE_ADDRESS = /^google\.com[^\p{L}\p{N}/]*$/iu
const JOINER_BEFORE_QUERY =
  /^\s*(?:(?:on|in)\s+)?(?:(?:the web\b(?!-)|google\b(?!-|\.com)|google\.com(?=\s+(?:for|about)\b))\s*)?(?:(?:for|about)\b(?!-)|:)?\s*/i
const OF = /^\s*of\s+/i
const JOINER_AFTER_QUERY = /(?<!\s)\s+(?:on|in|with|via)\s*$/i

const typeOf = word => TYPE_BY_WORD[word?.toLowerCase()]

const lengthOf = (pattern, text) => pattern.exec(text)?.[0].length ?? 0

const hideWord = (word, typed) => {
  if (SURFACE_ADDRESS.test(typed)) return word
  const command = COMMAND_PREFIX.exec(word)?.[0] ?? ''
  return command + URL_MASK.repeat(word.length - command.length)
}

export const searchQuery = ({ words: plain, indexOf, slice }, action) => {
  const words = plain.replace(ADDRESS_WORD, (word, at) =>
    hideWord(word, slice(at, at + word.length))
  )
  const range = action && {
    start: indexOf(action.start),
    end: indexOf(action.end)
  }
  const asked = range ? words.slice(range.start, range.end) : ''
  const askedType = typeOf(TYPE_IN_ACTION.exec(asked)?.[1])

  const before = range ? words.slice(0, range.start) : ''
  const opening = lengthOf(POLITE_OPENING, before)
  const preceding = before.slice(opening)

  let start = range ? range.end : 0
  const after = words.slice(start)
  const closesQueryBefore = preceding.trim() && CLOSING_MARK.test(after)

  if (!after.trim() || closesQueryBefore) {
    const end = before.length - lengthOf(JOINER_AFTER_QUERY, preceding)
    return {
      query: slice(opening, end).trim(),
      type: askedType ?? 'search'
    }
  }

  const typed = TYPE_BEFORE_QUERY.exec(after)
  const surface = SURFACE_AFTER_QUERY.exec(after)
  const type = WEB.test(asked)
    ? undefined
    : askedType ?? typeOf(typed?.[1]) ?? typeOf(surface?.[1])

  const end = surface ? start + surface.index : words.length
  start += lengthOf(
    typed ? TYPE_BEFORE_QUERY : JOINER_BEFORE_QUERY,
    words.slice(start, end)
  )
  if (askedType) start += lengthOf(OF, words.slice(start, end))

  return {
    query: slice(start, end).trim(),
    type: type ?? 'search'
  }
}
