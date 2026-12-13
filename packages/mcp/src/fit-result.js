export const MAX_TEXT_RESULT_LENGTH = 150_000

const INDENT = 2
const ESCAPED_LENGTH = 2
const UNICODE_ESCAPE_LENGTH = 6
const EMPTY_CONTAINER_LENGTH = 2
const SHORT_ESCAPES = new Set([0x08, 0x09, 0x0a, 0x0c, 0x0d])

export const toResultText = value => JSON.stringify(value, null, INDENT)

const isHighSurrogate = code => code >= 0xd800 && code <= 0xdbff
const isLowSurrogate = code => code >= 0xdc00 && code <= 0xdfff

const isOmitted = value =>
  value === undefined ||
  typeof value === 'function' ||
  typeof value === 'symbol'

const isObject = value => value !== null && typeof value === 'object'

const indentation = depth => depth * INDENT

const toJsonValue = (value, key) =>
  typeof value?.toJSON === 'function' ? value.toJSON(key) : value

const toArrayItem = (item, index) => {
  const value = toJsonValue(item, String(index))
  return isOmitted(value) ? null : value
}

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

const lengthWidth = () => 1

function prefixWithin (text, budget, widthOf = escapedWidth) {
  let end = 0
  let width = 0
  while (end < text.length) {
    const code = text.charCodeAt(end)
    const isPair =
      isHighSurrogate(code) && isLowSurrogate(text.charCodeAt(end + 1))
    const charWidth = isPair ? 2 : widthOf(code)
    if (width + charWidth > budget) break
    width += charWidth
    end += isPair ? 2 : 1
  }
  return { text: end === text.length ? text : text.slice(0, end), width }
}

export const cutToWidth = (text, width) => prefixWithin(text, width).text

export const cutToLength = (text, length) =>
  prefixWithin(text, length, lengthWidth).text

export const contentWidth = text => JSON.stringify(text).length - 2

function skeletonLength (value, depth, limit) {
  if (typeof value === 'string' || Array.isArray(value)) {
    return EMPTY_CONTAINER_LENGTH
  }
  if (!isObject(value)) return JSON.stringify(value ?? null).length
  let length = EMPTY_CONTAINER_LENGTH + 2 + indentation(depth)
  let kept = 0
  for (const key of Object.keys(value)) {
    const child = toJsonValue(value[key], key)
    if (isOmitted(child)) continue
    if (kept++ > 0) length += 2
    length += indentation(depth + 1) + JSON.stringify(key).length + 2
    length += skeletonLength(child, depth + 1, limit - length)
    if (length > limit) return Infinity
  }
  return kept === 0 ? EMPTY_CONTAINER_LENGTH : length
}

const exceedsBudget = (value, budget) =>
  skeletonLength(value, 0, budget) > budget

function arrayItemCost (depth, isFirst) {
  const opening = isFirst ? 2 + indentation(depth) : 2
  return opening + indentation(depth + 1)
}

function createCutter (budget) {
  let left = budget

  const cutString = text => {
    const prefix = prefixWithin(text, left)
    left -= prefix.width
    return prefix.text
  }

  const cutArray = (items, depth) => {
    const kept = []
    for (let index = 0; index < items.length; index++) {
      const item = toArrayItem(items[index], index)
      const cost =
        arrayItemCost(depth, kept.length === 0) +
        skeletonLength(item, depth + 1, left)
      if (cost > left) break
      left -= cost
      kept.push(cut(item, depth + 1))
    }
    return kept
  }

  const cutObject = (object, depth) => {
    const kept = []
    for (const key of Object.keys(object)) {
      const child = toJsonValue(object[key], key)
      if (!isOmitted(child)) kept.push([key, cut(child, depth + 1)])
    }
    return Object.fromEntries(kept)
  }

  const cut = (value, depth) => {
    if (typeof value === 'string') return cutString(value)
    if (Array.isArray(value)) return cutArray(value, depth)
    if (isObject(value)) return cutObject(value, depth)
    return value
  }

  return rawValue => {
    const value = toJsonValue(rawValue, '')
    const skeleton = skeletonLength(value, 0, left)
    if (skeleton > left) return undefined
    left -= skeleton
    return { data: cut(value, 0) }
  }
}

function fitWithin (value, budget) {
  const fitted = createCutter(budget)(value)
  if (!fitted) return undefined
  const text = toResultText(fitted.data)
  return text.length <= budget ? { data: fitted.data, text } : undefined
}

const isTooDeep = error => error instanceof RangeError

function withDepthGuard (fit) {
  try {
    return fit()
  } catch (error) {
    if (isTooDeep(error)) return undefined
    throw error
  }
}

export const truncationNote = fullLength =>
  `Truncated: the full result was ${fullLength} characters as JSON, cut to fit the ${MAX_TEXT_RESULT_LENGTH}-character tool result limit. Narrow the request, for example with \`selector\`, to get the part you need.`

/**
 * Fits a tool result into the tool result limit.
 *
 * `shareBudget(value, budget)` may return a reshaped value to cut instead,
 * for results whose large fields should split the budget evenly rather than
 * be cut in document order. It only runs when the result is over the limit.
 */
export function fitResult (value, shareBudget) {
  return withDepthGuard(() => {
    if (exceedsBudget(value, MAX_TEXT_RESULT_LENGTH)) return undefined
    const text = toResultText(value)
    if (text.length <= MAX_TEXT_RESULT_LENGTH) {
      return { data: value, text, truncated: false }
    }
    const note = truncationNote(text.length)
    const budget = MAX_TEXT_RESULT_LENGTH - note.length
    const shared = shareBudget ? shareBudget(value, budget) : value
    const fitted = fitWithin(shared, budget)
    return (
      fitted && { ...fitted, truncated: true, note, fullLength: text.length }
    )
  })
}

const GUIDANCE_FIELDS = ['hint', 'reason', 'code']
const CUT_LAST_FIELDS = ['message', 'details']

const pickEntries = (payload, keys) =>
  keys
    .filter(key => Object.hasOwn(payload, key))
    .map(key => [key, payload[key]])

function guidanceFirst (payload) {
  const ordered = [...GUIDANCE_FIELDS, ...CUT_LAST_FIELDS]
  const rest = Object.keys(payload).filter(key => !ordered.includes(key))
  return Object.fromEntries([
    ...pickEntries(payload, GUIDANCE_FIELDS),
    ...pickEntries(payload, rest),
    ['truncated', true],
    ...pickEntries(payload, CUT_LAST_FIELDS)
  ])
}

export function fitErrorPayload (payload) {
  return withDepthGuard(() => {
    if (exceedsBudget(payload, MAX_TEXT_RESULT_LENGTH)) return undefined
    const text = toResultText(payload)
    if (text.length <= MAX_TEXT_RESULT_LENGTH) return payload
    return fitWithin(guidanceFirst(payload), MAX_TEXT_RESULT_LENGTH)?.data
  })
}
