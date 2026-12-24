import { ACTIONS } from './actions.js'
import { searchQuery } from './search-query.js'
import { findRawUrl, urlStart, withProtocol } from './url.js'

export { ACTIONS }

const URL_MASK = '|'
const EXTRA_VERBS = ['fetch']
const STATEFUL_FLAGS = /[gy]/g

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
    .map(escapePattern)
    .join('|')
  return new Map(
    actions.map(({ id, phrase, rule }) => [
      id,
      [
        new RegExp(`(?<!\\w)${escapePattern(phrase)}(?!\\w)`, 'i'),
        withFlags(
          `(?:\\b(?:${verbs})\\s+(?:(?:an?|the)\\s+)?)?(?:${rule.source})\\w*`,
          rule.flags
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
  actions: given = ACTIONS,
  fallback = 'screenshot'
} = {}) => {
  const actions = given.map(toStateless)
  const patterns = actionPatterns(actions)
  const byId = new Map(actions.map(action => [action.id, action]))
  const fallbackFor = typeof fallback === 'function' ? fallback : () => fallback

  return (text = '', { action: picked } = {}) => {
    const raw = findRawUrl(text)
    const start = raw ? urlStart(text, raw) : -1
    const request = (
      raw ? `${text.slice(0, start)} ${text.slice(start + raw.length)}` : text
    ).toLowerCase()
    const startsWithUrl = raw !== '' && text.slice(0, start).trim() === ''
    const found = findAction(
      actions,
      request,
      startsWithUrl ? '' : text.toLowerCase().trimStart()
    )
    const action = picked ?? found ?? fallbackFor({ url: withProtocol(raw) })
    const takesQuery = byId.get(action)?.takes === 'query'
    const url = raw && !takesQuery ? rangeOf('url', start, raw) : null
    const asked = findActionRange(patterns.get(action) ?? [], text, url)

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
export const withoutUrl = (text, raw) => {
  const start = raw ? urlStart(text, raw) : -1
  if (start === -1) return text
  return `${text.slice(0, start)}${text.slice(start + raw.length)}`.replace(
    / {2,}/g,
    ' '
  )
}
