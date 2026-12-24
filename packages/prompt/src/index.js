import { ACTIONS } from './actions.js'
import { searchQuery } from './search-query.js'
import { findUrl, urlStart, withProtocol } from './url.js'

export { ACTIONS }

const URL_MASK = '|'
const ADDRESS_MARK = /[/?#:]/
const EXTRA_VERBS = ['fetch']
const STATEFUL_FLAGS = /[gy]/g

const isBoundary = char => char === undefined || /\W/.test(char)

const phraseIndex = (text, phrase) => {
  const needle = phrase.toLowerCase()
  if (!needle) return Infinity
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

const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const withFlags = (source, flags) =>
  new RegExp(source, [...new Set(`${flags}i`)].join(''))

const stateless = rule =>
  rule && new RegExp(rule.source, rule.flags.replace(STATEFUL_FLAGS, ''))

const toStateless = ({ rule, opens, unless, ...action }) => ({
  ...action,
  rule: stateless(rule),
  opens: stateless(opens),
  unless: unless && { ...unless, rule: stateless(unless.rule) }
})

const actionPatterns = actions => {
  const verbs = [
    ...new Set([
      ...actions.map(({ phrase }) => phrase.split(' ')[0]),
      ...EXTRA_VERBS
    ])
  ]
    .filter(Boolean)
    .map(escapePattern)
    .join('|')
  return new Map(
    actions.map(({ id, phrase, rule }) => [
      id,
      [
        phrase && new RegExp(`(?<!\\w)${escapePattern(phrase)}(?!\\w)`, 'i'),
        withFlags(
          `(?:\\b(?:${verbs})\\s+(?:(?:an?|the)\\s+)?)?(?:${rule.source})\\w*`,
          rule.flags
        )
      ].filter(Boolean)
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

const findActionRange = (patterns, text, url, opensSentence) => {
  const searchable = url ? hideRange(text, url) : text
  const matches = patterns
    .map(pattern => pattern.exec(searchable))
    .filter(Boolean)
  if (opensSentence) matches.sort((a, b) => a.index - b.index)
  const [match] = matches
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

export const createParser = ({
  actions: given = ACTIONS,
  fallback = 'screenshot'
} = {}) => {
  const actions = given.map(toStateless)
  const patterns = actionPatterns(actions)
  const byId = new Map(actions.map(action => [action.id, action]))
  const fallbackFor = typeof fallback === 'function' ? fallback : () => fallback

  return (text = '', { action: picked } = {}) => {
    const { raw, start } = findUrl(text)
    const beforeUrl = raw ? text.slice(0, start) : text
    const request = raw
      ? `${beforeUrl} ${text.slice(start + raw.length)}`
      : text
    const opening = beforeUrl.toLowerCase().trimStart()
    const found = findAction(actions, request.toLowerCase(), opening)
    const action = picked ?? found ?? fallbackFor({ url: withProtocol(raw) })
    const { takes, opens } = byId.get(action) ?? {}
    const takesQuery = takes === 'query'
    const isAddress = raw && (!takesQuery || ADDRESS_MARK.test(raw))
    const address = isAddress ? rangeOf('url', start, raw) : null
    const url = takesQuery ? null : address
    const asked = findActionRange(
      patterns.get(action) ?? [],
      text,
      address,
      opens?.test(opening)
    )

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

export const withoutUrl = (text, raw) => {
  const start = raw ? urlStart(text, raw) : -1
  if (start === -1) return text
  return `${text.slice(0, start)}${text.slice(start + raw.length)}`.replace(
    / {2,}/g,
    ' '
  )
}
