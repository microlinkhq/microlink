import { ACTIONS } from './actions.js'
import { createClassifier, URL_TOKEN } from './classifier.js'
import { readingsOf, withoutDiacritics } from './diacritics.js'
import { heaviestWords } from './highlight.js'
import { searchQuery } from './search-query.js'
import {
  certainLength,
  findUrl,
  URL_MASK,
  urlStart,
  withProtocol
} from './url.js'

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

const findByRules = (actions, texts, sentences) => {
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

const builtIn = new Map(ACTIONS.map(action => [action.id, action]))

const READ_FIELDS = ['phrase', 'rule', 'opens', 'unless', 'takes']

const isBuiltIn = action => {
  const known = builtIn.get(action.id)
  return (
    Boolean(known) && READ_FIELDS.every(field => action[field] === known[field])
  )
}

const WORD = /[\p{L}\p{N}]/u

const SURE = 0.4
const NOT_FOUND = { id: undefined, confidence: 0 }

const wordsAround = ({ words, indexOf }, raw, start) =>
  raw
    ? [
        words.slice(0, indexOf(start)),
        words.slice(indexOf(start + certainLength(raw)))
      ]
    : [words]

const findByModel = (classify, ids, parts) => {
  if (!parts.some(part => WORD.test(part))) return NOT_FOUND
  const { label, confidence } = classify(parts.join(` ${URL_TOKEN} `))
  return ids.has(label) ? { id: label, confidence, learned: true } : NOT_FOUND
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
          `(?:(?<!\\w)(?:${verbs})\\s+(?:(?:an?|the)\\s+)?)?(?:${rule.source})\\w*`,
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

const heaviestRange = ({ words, indexOf, positionOf }, address, weigh) => {
  const [from, to] = address
    ? [indexOf(address.start), indexOf(address.end)]
    : [words.length, words.length]
  const [range] = [
    { offset: 0, part: words.slice(0, from) },
    { offset: to, part: words.slice(to) }
  ]
    .map(({ offset, part }) => ({ offset, ...heaviestWords(part, weigh) }))
    .filter(({ weight }) => weight)
    .sort((a, b) => b.weight - a.weight)
  return (
    range && {
      type: 'action',
      start: positionOf(range.offset + range.start),
      end: positionOf(range.offset + range.end)
    }
  )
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
  fallback = 'screenshot',
  model
} = {}) => {
  const actions = given.map(toAction)
  const classifier = model && createClassifier(model)
  const ruled = classifier
    ? actions.filter((_, index) => !isBuiltIn(given[index]))
    : actions
  const learned = new Set(given.filter(isBuiltIn).map(({ id }) => id))
  const patterns = actionPatterns(actions)
  const byId = new Map(actions.map(action => [action.id, action]))
  const fallbackFor = typeof fallback === 'function' ? fallback : () => fallback

  return (text = '', { action: picked } = {}) => {
    const { raw, start } = findUrl(text)
    const readings = readingsOf(text)
    const outsideUrl = readings.map(({ words, indexOf }) =>
      raw
        ? [
            words.slice(0, indexOf(start)),
            words.slice(indexOf(start + raw.length))
          ]
        : [words]
    )
    const openings = outsideUrl.map(([before]) =>
      before.toLowerCase().trimStart()
    )
    const requests = outsideUrl.map(parts => parts.join(' ').toLowerCase())
    const byRule = findByRules(ruled, requests, openings)
    const found =
      byRule || !classifier
        ? { id: byRule, confidence: byRule ? 1 : 0 }
        : findByModel(
          classifier.classify,
          learned,
          wordsAround(readings[0], raw, start)
        )
    const confidence = picked ? 1 : found.confidence
    const action = picked ?? found.id ?? fallbackFor({ url: withProtocol(raw) })
    const { takes, opens } = byId.get(action) ?? {}
    const takesQuery = takes === 'query'
    const address = raw ? rangeOf('url', start, raw) : null
    const url = takesQuery ? null : address
    const ruledRange = findActionRange(
      patterns.get(action) ?? [],
      readings,
      { address, chip: url },
      opens && someMatch(opens, openings)
    )
    const asked =
      ruledRange ??
      (found.learned && action === found.id && !takesQuery
        ? heaviestRange(readings[0], address, word =>
          classifier.weigh(word, action)
        )
        : null)

    return {
      action,
      matched: found.id !== undefined,
      confidence,
      sure: confidence >= SURE,
      raw: url ? raw : '',
      url: url ? withProtocol(raw) : '',
      ...(takesQuery
        ? searchQuery(readings[0], asked)
        : { query: '', type: '' }),
      segments: toSegments(text, [url, asked].filter(Boolean))
    }
  }
}

export const withoutUrl = (text, raw) => {
  const start = raw ? urlStart(text, raw) : -1
  if (start === -1) return text
  return `${text.slice(0, start)}${text.slice(start + raw.length)}`.replace(
    / {2,}/g,
    ' '
  )
}
