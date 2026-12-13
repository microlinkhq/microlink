export const MAX_TEXT_RESULT_LENGTH = 150_000

const INDENT = 2
const MAX_PASSES = 8
const PASS_SLACK = 64
const ARRAY_BRACKETS_LENGTH = 4
const ARRAY_ITEM_OVERHEAD = INDENT + 2
const QUOTES_LENGTH = 2
const ESCAPED_LENGTH = 2
const UNICODE_ESCAPE_LENGTH = 6
const SHORT_ESCAPES = new Set([0x08, 0x09, 0x0a, 0x0c, 0x0d])

export const toResultText = value => JSON.stringify(value, null, INDENT)

const isHighSurrogate = code => code >= 0xd800 && code <= 0xdbff
const isLowSurrogate = code => code >= 0xdc00 && code <= 0xdfff

function escapedWidth (code) {
  if (code === 0x22 || code === 0x5c) return ESCAPED_LENGTH
  if (code < 0x20) {
    return SHORT_ESCAPES.has(code) ? ESCAPED_LENGTH : UNICODE_ESCAPE_LENGTH
  }
  if (isHighSurrogate(code) || isLowSurrogate(code)) {
    return UNICODE_ESCAPE_LENGTH
  }
  return 1
}

function cutString (text, budget) {
  let used = QUOTES_LENGTH
  let end = 0
  while (end < text.length) {
    const code = text.charCodeAt(end)
    const isPair =
      isHighSurrogate(code) && isLowSurrogate(text.charCodeAt(end + 1))
    const step = isPair ? 2 : 1
    const width = isPair ? 2 : escapedWidth(code)
    if (used + width > budget) break
    used += width
    end += step
  }
  return text.slice(0, end)
}

function shrinkArray (items, budget) {
  const kept = []
  let used = ARRAY_BRACKETS_LENGTH
  for (const item of items) {
    const size = toResultText(item ?? null).length + ARRAY_ITEM_OVERHEAD
    if (used + size <= budget) {
      kept.push(item)
      used += size
      continue
    }
    const room = budget - used - ARRAY_ITEM_OVERHEAD
    if (kept.length === 0 && room > 0) kept.push(shrink(item, room))
    break
  }
  return kept
}

function largestEntry (object) {
  let largest
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined) continue
    const size = toResultText(value).length
    if (!largest || size > largest.size) largest = { key, size }
  }
  return largest
}

function shrinkObject (object, budget) {
  let result = object
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const excess = toResultText(result).length - budget
    if (excess <= 0) break
    const largest = largestEntry(result)
    if (!largest) break
    const shrunk = shrink(result[largest.key], largest.size - excess)
    if (toResultText(shrunk).length >= largest.size) break
    result = { ...result, [largest.key]: shrunk }
  }
  return result
}

function shrink (value, budget) {
  if (typeof value === 'string') return cutString(value, budget)
  if (Array.isArray(value)) return shrinkArray(value, budget)
  if (value !== null && typeof value === 'object') {
    return shrinkObject(value, budget)
  }
  return value
}

export function fitResult (value) {
  const text = toResultText(value)
  if (text.length <= MAX_TEXT_RESULT_LENGTH) {
    return { data: value, text, truncated: false }
  }
  const serializable = JSON.parse(text)
  let budget = MAX_TEXT_RESULT_LENGTH
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const data = shrink(serializable, budget)
    const fitted = toResultText(data)
    if (fitted.length <= MAX_TEXT_RESULT_LENGTH) {
      return { data, text: fitted, truncated: true, fullLength: text.length }
    }
    budget -= fitted.length - MAX_TEXT_RESULT_LENGTH + PASS_SLACK
  }
  return undefined
}
