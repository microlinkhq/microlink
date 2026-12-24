import { ACTIONS } from './actions.js'
import { searchQuery } from './search-query.js'

export { ACTIONS }

const HTTP_URL = /https?:\/\/[^\s]+/
const BARE_URL =
  /[\p{L}\p{N}][\p{L}\p{N}-]*(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(?:\/[^\s]*)?/iu
const EMAIL = /(?<![^\s<(])[^\s@/]+@[^\s@/]+/g
const SENTENCE_END = /[.,;:!?]+$/
const PROTOCOL = /^https?:\/\//
const URL_MASK = '|'
const EXTRA_VERBS = ['fetch']

const findRawUrl = text =>
  (HTTP_URL.exec(text) ??
    BARE_URL.exec(text.replace(EMAIL, ' ')) ?? [''])[0].replace(
    SENTENCE_END,
    ''
  )

const withProtocol = raw =>
  raw === '' || PROTOCOL.test(raw) ? raw : `https://${raw}`

const isBoundary = char => char === undefined || /\W/.test(char)

const phraseIndex = (text, phrase) => {
  const needle = phrase.toLowerCase()
  let at = text.indexOf(needle)
  while (at !== -1) {
    if (isBoundary(text[at - 1]) && isBoundary(text[at + needle.length])) {
      return at
    }
    at = text.indexOf(needle, at + 1)
  }
  return Infinity
}

const firstPhrase = (actions, text) =>
  actions.reduce(
    (first, { id, phrase }) => {
      const at = phraseIndex(text, phrase)
      return at < first.at ? { id, at } : first
    },
    { id: undefined, at: Infinity }
  ).id

const findAction = (actions, text, sentence) => {
  const byOpening = actions.find(({ opens }) => opens?.test(sentence))
  if (byOpening) return byOpening.id
  const byPhrase = firstPhrase(actions, text)
  if (byPhrase) return byPhrase
  const byRule = actions.find(({ rule }) => rule.test(text))
  return byRule?.unless?.rule.test(text) ? byRule.unless.id : byRule?.id
}

const actionPatterns = actions => {
  const verbs = [
    ...new Set([
      ...actions.map(({ phrase }) => phrase.split(' ')[0]),
      ...EXTRA_VERBS
    ])
  ].join('|')
  return new Map(
    actions.map(({ id, phrase, rule }) => [
      id,
      [
        new RegExp(`\\b${phrase}\\b`, 'i'),
        new RegExp(
          `(?:\\b(?:${verbs})\\s+(?:(?:an?|the)\\s+)?)?(?:${rule.source})\\w*`,
          'i'
        )
      ]
    ])
  )
}

const rangeOf = (type, start, text) => ({
  type,
  start,
  end: start + text.length
})

const hideRange = (text, { start, end }) =>
  text.slice(0, start) + URL_MASK.repeat(end - start) + text.slice(end)

const findActionRange = (patterns, text, url) => {
  const searchable = url ? hideRange(text, url) : text
  const match = patterns.map(pattern => pattern.exec(searchable)).find(Boolean)
  if (!match) return null
  const range = rangeOf('action', match.index, match[0])
  const overlapsUrl = url && range.start < url.end && url.start < range.end
  return overlapsUrl ? null : range
}

const toSegments = (text, ranges) => {
  const segments = []
  let cursor = 0
  for (const { type, start, end } of ranges.sort((a, b) => a.start - b.start)) {
    segments.push({ type: 'text', text: text.slice(cursor, start) })
    segments.push({ type, text: text.slice(start, end) })
    cursor = end
  }
  segments.push({ type: 'text', text: text.slice(cursor) })
  return segments.filter(segment => segment.text)
}

/**
 * A `parse(text, { action })` over a list of actions. `fallback` names the
 * action of a sentence that asks for none, or picks it from `{ url }`.
 * Passing `action` reads the sentence as that action whatever it says.
 */
export const createParser = ({
  actions = ACTIONS,
  fallback = 'screenshot'
} = {}) => {
  const patterns = actionPatterns(actions)
  const byId = new Map(actions.map(action => [action.id, action]))
  const fallbackFor = typeof fallback === 'function' ? fallback : () => fallback

  return (text = '', { action: picked } = {}) => {
    const raw = findRawUrl(text)
    const request = (raw ? text.replace(raw, ' ') : text).toLowerCase()
    const found = findAction(actions, request, text.toLowerCase().trimStart())
    const action = picked ?? found ?? fallbackFor({ url: withProtocol(raw) })
    const takesQuery = byId.get(action).takes === 'query'
    const url =
      raw && !takesQuery ? rangeOf('url', text.indexOf(raw), raw) : null
    const asked = findActionRange(patterns.get(action), text, url)

    return {
      action,
      matched: found !== undefined,
      raw: url ? raw : '',
      url: url ? withProtocol(raw) : '',
      ...(takesQuery ? searchQuery(text, asked) : { query: '', type: '' }),
      segments: toSegments(text, [url, asked].filter(Boolean))
    }
  }
}

export const parse = createParser()

/** The sentence without its URL, and without the gap the URL leaves. */
export const withoutUrl = (text, raw) =>
  raw ? text.replace(raw, '').replace(/ {2,}/g, ' ') : text
