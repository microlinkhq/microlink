import { ACTIONS } from './actions.js'
import { readingsOf, withoutDiacritics } from './diacritics.js'
import { searchQuery } from './search-query.js'
import { findUrl, URL_MASK, urlStart, withProtocol } from './url.js'

export { ACTIONS }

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
    (first, { id, plainPhrase }) => {
      const at = phraseIndex(text, plainPhrase)
      return at < first.at ? { id, at } : first
    },
    { id: undefined, at: Infinity }
  ).id

const someMatch = (pattern, texts) => texts.some(text => pattern.test(text))

const findAction = (actions, texts, sentences) => {
  const byOpening = actions.find(
    ({ opens }) => opens && someMatch(opens, sentences)
  )
  if (byOpening) return byOpening.id
  const [plain] = texts
  const byPhrase = firstPhrase(actions, plain)
  if (byPhrase) return byPhrase
  const byRule = actions.find(({ rule }) => someMatch(rule, texts))
  return byRule?.unless && someMatch(byRule.unless.rule, texts)
    ? byRule.unless.id
    : byRule?.id
}

const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const withFlags = (source, flags) =>
  new RegExp(source, [...new Set(`${flags}i`)].join(''))

const stateless = rule =>
  rule && new RegExp(rule.source, rule.flags.replace(STATEFUL_FLAGS, ''))

const toAction = ({ rule, opens, unless, ...action }) => ({
  ...action,
  plainPhrase: withoutDiacritics(action.phrase),
  rule: stateless(rule),
  opens: stateless(opens),
  unless: unless && { ...unless, rule: stateless(unless.rule) }
})

const actionPatterns = actions => {
  const verbs = [
    ...new Set([
      ...actions.flatMap(({ phrase, plainPhrase }) =>
        [phrase, plainPhrase].map(words => words.split(' ')[0])
      ),
      ...EXTRA_VERBS
    ])
  ]
    .filter(Boolean)
    .map(escapePattern)
    .join('|')
  return new Map(
    actions.map(({ id, plainPhrase, rule }) => [
      id,
      [
        plainPhrase &&
          new RegExp(`(?<!\\w)${escapePattern(plainPhrase)}(?!\\w)`, 'i'),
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

const byStart = (a, b) => a.start - b.start

const matchIn = (pattern, { words, indexOf, positionOf }, address) => {
  const searchable = address
    ? hideRange(words, {
      start: indexOf(address.start),
      end: indexOf(address.end)
    })
    : words
  const match = pattern.exec(searchable)
  return (
    match && {
      type: 'action',
      start: positionOf(match.index),
      end: positionOf(match.index + match[0].length)
    }
  )
}

const findRange = (pattern, readings, address) =>
  readings
    .map(reading => matchIn(pattern, reading, address))
    .filter(Boolean)
    .sort(byStart)[0]

const findActionRange = (
  patterns,
  readings,
  { address, chip },
  opensSentence
) => {
  const ranges = patterns
    .map(pattern => findRange(pattern, readings, address))
    .filter(Boolean)
  if (opensSentence) ranges.sort(byStart)
  const [range] = ranges
  if (!range) return null
  const overlapsChip = chip && range.start < chip.end && chip.start < range.end
  return overlapsChip ? null : range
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
  const actions = given.map(toAction)
  const patterns = actionPatterns(actions)
  const byId = new Map(actions.map(action => [action.id, action]))
  const fallbackFor = typeof fallback === 'function' ? fallback : () => fallback

  return (text = '', { action: picked } = {}) => {
    const { raw, start } = findUrl(text)
    const readings = readingsOf(text)
    const sentences = readings.map(({ words, indexOf }) => {
      const beforeUrl = raw ? words.slice(0, indexOf(start)) : words
      const request = raw
        ? `${beforeUrl} ${words.slice(indexOf(start + raw.length))}`
        : words
      return {
        request: request.toLowerCase(),
        opening: beforeUrl.toLowerCase().trimStart()
      }
    })
    const openings = sentences.map(({ opening }) => opening)
    const found = findAction(
      actions,
      sentences.map(({ request }) => request),
      openings
    )
    const action = picked ?? found ?? fallbackFor({ url: withProtocol(raw) })
    const { takes, opens } = byId.get(action) ?? {}
    const takesQuery = takes === 'query'
    const address = raw ? rangeOf('url', start, raw) : null
    const url = takesQuery ? null : address
    const asked = findActionRange(
      patterns.get(action) ?? [],
      readings,
      { address, chip: url },
      opens && someMatch(opens, openings)
    )

    return {
      action,
      matched: found !== undefined,
      raw: url ? raw : '',
      url: url ? withProtocol(raw) : '',
      ...(takesQuery
        ? searchQuery(readings[0], asked)
        : { query: '', type: '' }),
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
