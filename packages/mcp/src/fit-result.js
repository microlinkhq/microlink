export const MAX_TEXT_RESULT_LENGTH = 150_000

const INDENT = 2
const ESCAPED_LENGTH = 2
const UNICODE_ESCAPE_LENGTH = 6
const SHORT_ESCAPES = new Set([0x08, 0x09, 0x0a, 0x0c, 0x0d])

export const toResultText = value => JSON.stringify(value, null, INDENT)

const compactLength = value => JSON.stringify(value)?.length ?? 0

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

function cutString (text, cap) {
  let used = 0
  let end = 0
  while (end < text.length) {
    const code = text.charCodeAt(end)
    const isPair =
      isHighSurrogate(code) && isLowSurrogate(text.charCodeAt(end + 1))
    const width = isPair ? 2 : escapedWidth(code)
    if (used + width > cap) break
    used += width
    end += isPair ? 2 : 1
  }
  return end === text.length ? text : text.slice(0, end)
}

function capArray (items, cap) {
  const kept = []
  let used = 0
  for (const item of items) {
    const capped = capValue(item, cap)
    const size = compactLength(capped) + 1
    if (kept.length > 0 && used + size > cap) break
    kept.push(capped)
    used += size
  }
  return kept
}

function capObject (object, cap) {
  const capped = {}
  for (const [key, value] of Object.entries(object)) {
    capped[key] = capValue(value, cap)
  }
  return capped
}

function capValue (value, cap) {
  if (typeof value === 'string') return cutString(value, cap)
  if (Array.isArray(value)) return capArray(value, cap)
  if (value !== null && typeof value === 'object') return capObject(value, cap)
  return value
}

function largestFit (build, budget, maxCap) {
  let low = 0
  let high = maxCap
  let best
  while (low <= high) {
    const cap = Math.floor((low + high) / 2)
    const data = build(cap)
    const text = toResultText(data)
    if (text.length <= budget) {
      best = { data, text }
      low = cap + 1
    } else {
      high = cap - 1
    }
  }
  return best
}

export const truncationNote = fullLength =>
  `Truncated: the full result was ${fullLength} characters as JSON, cut to fit the ${MAX_TEXT_RESULT_LENGTH}-character tool result limit. Narrow the request, for example with \`selector\`, to get the part you need.`

export function fitResult (value) {
  const text = toResultText(value)
  if (text.length <= MAX_TEXT_RESULT_LENGTH) {
    return { data: value, text, truncated: false }
  }
  const note = truncationNote(text.length)
  const serializable = JSON.parse(text)
  const fitted = largestFit(
    cap => capValue(serializable, cap),
    MAX_TEXT_RESULT_LENGTH - note.length,
    text.length
  )
  return fitted && { ...fitted, truncated: true, note, fullLength: text.length }
}

export function fitErrorPayload (payload) {
  const text = toResultText(payload)
  if (text.length <= MAX_TEXT_RESULT_LENGTH) return payload
  const { details, ...rest } = JSON.parse(text)
  const withDetailsCut =
    details !== undefined &&
    largestFit(
      cap => ({ ...rest, details: capValue(details, cap), truncated: true }),
      MAX_TEXT_RESULT_LENGTH,
      text.length
    )
  const fitted =
    withDetailsCut ||
    largestFit(
      cap => ({ ...capValue(rest, cap), truncated: true }),
      MAX_TEXT_RESULT_LENGTH,
      text.length
    )
  return fitted?.data
}
