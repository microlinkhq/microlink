export const MAX_TEXT_RESULT_LENGTH = 150_000

const RESERVED_LENGTH = MAX_TEXT_RESULT_LENGTH / 2

const INDENT = 2
const ESCAPED_LENGTH = 2
const UNICODE_ESCAPE_LENGTH = 6
const EMPTY_CONTAINER_LENGTH = 2
const FLAG_NESTING_LENGTH = 3 * INDENT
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

export const cutToLength = (text, length) =>
  prefixWithin(text, length, lengthWidth).text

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

function shareOut (left, entries, cut) {
  const ascending = entries.toSorted((a, b) => a.cuttable - b.cuttable)
  ascending.forEach((entry, index) => {
    const share = Math.floor(left / (ascending.length - index))
    left -= Math.min(entry.cuttable, share)
    if (entry.cuttable > share) cut(entry, share)
  })
}

/**
 * Cut the long `texts` of a value, each a `[object, key]` in it, until its JSON
 * fits: they share the space the rest leaves, and one that needs less than its
 * share leaves it to the others. A cut one gets `<key>Truncated`.
 */
export function shareSpace (value, texts) {
  const length = toResultText(value).length
  if (length <= MAX_TEXT_RESULT_LENGTH) return
  const entries = texts.map(([object, key]) => {
    const { width: cuttable } = prefixWithin(object[key], Infinity)
    const flag = `${key}Truncated`
    return { object, key, flag, cuttable }
  })
  let left = MAX_TEXT_RESULT_LENGTH - length
  for (const { flag, cuttable } of entries) {
    left +=
      cuttable - toResultText({ [flag]: true }).length - FLAG_NESTING_LENGTH
  }
  shareOut(left, entries, ({ object, key, flag }, share) => {
    object[key] = prefixWithin(object[key], share).text
    object[flag] = true
  })
}

/** Also true for a value too deep to measure, which `fitResult` refuses. */
export const isWithinLimit = value =>
  withDepthGuard(() => toResultText(value).length <= MAX_TEXT_RESULT_LENGTH) ??
  true

const isSameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function withoutPartialItem (kept, items) {
  const last = kept.length - 1
  return last < 1 || isSameJson(kept[last], items[last])
    ? kept
    : kept.slice(0, last)
}

function measureField ([field, content], reservedField) {
  const flag = { [`${field}Truncated`]: true }
  const flagWidth = toResultText(flag).length
  const width = toResultText({ [field]: content }).length
  const uncuttable =
    skeletonLength({ [field]: content }, 0, MAX_TEXT_RESULT_LENGTH) + flagWidth
  const leastWidth = Math.min(width, uncuttable)
  const reserved = field === reservedField ? RESERVED_LENGTH : 0
  const floor = Math.max(leastWidth, Math.min(width, reserved))
  const cuttable = width - floor
  return { field, content, flag, flagWidth, leastWidth, floor, cuttable }
}

const totalFloor = fields => fields.reduce((sum, { floor }) => sum + floor, 0)

// Only text and lists get shorter: an object of numbers either fits or goes.
function withoutOversized (fields) {
  const kept = fields.toSorted((a, b) => a.leastWidth - b.leastWidth)
  const dropped = []
  let left = MAX_TEXT_RESULT_LENGTH - totalFloor(kept)
  while (left < 0 && kept.length > 0) {
    const { field, flag, floor } = kept.pop()
    dropped.push({ field, flag })
    left += floor - toResultText({ [field]: null, ...flag }).length
  }
  return { kept, dropped, left }
}

/**
 * Cut the longest fields of an object until its JSON fits: the fields share the
 * space, and one that needs less than its share leaves it to the others. A cut
 * one gets `<field>Truncated`. A cut list keeps whole items, or a part of the
 * first one when not even that fits, and a field that cannot be cut is `null`.
 * The list in `reservedField` has half of the space before the rest is shared.
 */
export function shareFields (value, reservedField) {
  if (isWithinLimit(value)) return value
  const shared = withDepthGuard(() => {
    const fields = withoutOversized(
      Object.entries(value).map(entry => measureField(entry, reservedField))
    )
    const result = { ...value }
    const flags = {}
    for (const { field, flag } of fields.dropped) {
      result[field] = null
      Object.assign(flags, flag)
    }
    shareOut(
      fields.left,
      fields.kept,
      ({ field, content, flag, flagWidth, floor }, share) => {
        const budget = floor + share - flagWidth
        const cut = fitWithin({ [field]: content }, budget).data[field]
        result[field] = Array.isArray(cut)
          ? withoutPartialItem(cut, content)
          : cut
        Object.assign(flags, flag)
      }
    )
    return Object.assign(result, flags)
  })
  return shared ?? value
}

export const truncationNote = fullLength =>
  `Truncated: the full result was ${fullLength} characters as JSON, cut to fit the ${MAX_TEXT_RESULT_LENGTH}-character tool result limit. Narrow the request, for example with \`selector\` or a lower \`limit\`, to get the part you need.`

export function fitResult (value) {
  return withDepthGuard(() => {
    if (exceedsBudget(value, MAX_TEXT_RESULT_LENGTH)) return undefined
    const text = toResultText(value)
    if (text.length <= MAX_TEXT_RESULT_LENGTH) {
      return { data: value, text, truncated: false }
    }
    const note = truncationNote(text.length)
    const budget = MAX_TEXT_RESULT_LENGTH - note.length
    const fitted = fitWithin(value, budget)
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
