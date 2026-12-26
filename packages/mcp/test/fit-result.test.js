import test from 'node:test'
import assert from 'node:assert/strict'

import { z } from 'zod'

import { asToolResult } from '../src/microlink-client.js'
import { outputSchemas } from '../src/output-schemas.js'
import {
  MAX_TEXT_RESULT_LENGTH,
  fitErrorPayload,
  fitResult,
  isWithinLimit,
  shareFields,
  toResultText
} from '../src/fit-result.js'

const MIN_KEPT_LENGTH = 140_000
const SEEDS = [1, 7, 42]
const SHAPES_PER_SEED = 100
const VALUE_CHARACTERS = 600_000
const CHARACTERS = ['a', '"', '\\', '\n', '\u0001', '😀', '\ud800', 'é']
const STRING_LENGTHS = [5, 50, 500, 5_000, 50_000, 300_000]
const ARRAY_LENGTHS = [1, 3, 30, 300, 3_000]
const OBJECT_SIZES = [1, 3, 10, 40]
const MAX_DEPTH = 3
const PATTERN_LENGTH = 64

const LONE_SURROGATE =
  /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/

function createShapes (seed) {
  let state = seed
  let charactersLeft = VALUE_CHARACTERS
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
  const pick = values => values[Math.floor(random() * values.length)]

  const string = wanted => {
    const length = Math.min(wanted, charactersLeft)
    if (length === 0) return ''
    charactersLeft -= length
    const special = pick(CHARACTERS)
    const pattern = Array.from({ length: PATTERN_LENGTH }, () =>
      random() < 0.8 ? 'a' : special
    ).join('')
    return pattern
      .repeat(Math.ceil(length / PATTERN_LENGTH) + 1)
      .slice(0, length)
  }

  const value = depth => {
    const roll = random()
    if (charactersLeft <= 0 || depth > MAX_DEPTH || roll < 0.3) {
      return random() < 0.2
        ? Math.floor(random() * 1e6)
        : string(pick(STRING_LENGTHS))
    }
    if (roll < 0.65) {
      return Array.from({ length: pick(ARRAY_LENGTHS) }, () => value(depth + 1))
    }
    return Object.fromEntries(
      Array.from({ length: pick(OBJECT_SIZES) }, (_, index) => [
        `k${index}`,
        value(depth + 1)
      ])
    )
  }

  return Array.from({ length: SHAPES_PER_SEED }, () => {
    charactersLeft = VALUE_CHARACTERS
    const shape = value(0)
    return random() < 0.5 ? { isFulfilled: true, value: shape } : shape
  })
}

const schemaFor = value => {
  if (typeof value === 'string') return outputSchemas.markdown
  if (Array.isArray(value)) return outputSchemas.technologies
  if (value?.isFulfilled === true) return outputSchemas.function
  if (value !== null && typeof value === 'object') return outputSchemas.extract
  return undefined
}

const skeleton = value => {
  if (typeof value === 'string') return ''
  if (Array.isArray(value)) return []
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, skeleton(child)])
  )
}

function assertPrefix (kept, full, path = 'data') {
  if (typeof full === 'string') {
    assert.equal(typeof kept, 'string', path)
    assert.ok(full.startsWith(kept), `${path} is not a prefix`)
    const next = full.charCodeAt(kept.length)
    const last = kept.charCodeAt(kept.length - 1)
    const splitPair =
      last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff
    assert.ok(!splitPair, `${path} splits a surrogate pair`)
    return
  }
  if (Array.isArray(full)) {
    assert.ok(Array.isArray(kept), path)
    assert.ok(kept.length <= full.length, path)
    kept.forEach((item, index) =>
      assertPrefix(item, full[index], `${path}[${index}]`)
    )
    return
  }
  if (full !== null && typeof full === 'object') {
    assert.deepEqual(Object.keys(kept), Object.keys(full), path)
    for (const key of Object.keys(full)) {
      assertPrefix(kept[key], full[key], `${path}.${key}`)
    }
    return
  }
  assert.equal(kept, full, path)
}

const resultLength = result =>
  result.content.reduce((total, { text }) => total + text.length, 0)

test('every random shape is cut under the limit, kept near it, as a prefix', () => {
  let truncatedShapes = 0

  for (const seed of SEEDS) {
    createShapes(seed).forEach((value, index) => {
      const label = `seed ${seed} shape ${index}`
      const fullLength = toResultText(value).length
      const result = asToolResult(value, schemaFor(value))

      if (result.isError) {
        const error = JSON.parse(result.content[0].text)
        assert.equal(error.reason, 'result_too_large', label)
        assert.ok(
          toResultText(skeleton(value)).length > MAX_TEXT_RESULT_LENGTH - 1_000,
          `${label} was refused though its keys fit`
        )
        return
      }

      const [{ text }] = result.content
      const { data } = result.structuredContent
      assert.ok(resultLength(result) <= MAX_TEXT_RESULT_LENGTH, label)
      assert.equal(text, toResultText(data), label)
      assert.ok(!LONE_SURROGATE.test(text), `${label} has a lone surrogate`)
      assertPrefix(data, value, label)

      const schema = schemaFor(value)
      if (schema) assert.ok(schema.safeParse(data).success, label)

      if (fullLength <= MAX_TEXT_RESULT_LENGTH) {
        assert.equal(result.structuredContent.truncated, undefined, label)
        return
      }
      truncatedShapes++
      assert.equal(result.structuredContent.truncated, true, label)
      assert.ok(
        text.length >= MIN_KEPT_LENGTH,
        `${label} kept ${text.length} of ${fullLength}`
      )
    })
  }

  assert.ok(truncatedShapes >= SEEDS.length * SHAPES_PER_SEED * 0.5)
})

test('an object whose keys alone are over the limit is refused fast', t => {
  const value = Object.fromEntries(
    Array.from({ length: 1_000_000 }, (_, index) => [`k${index}`, 'a'])
  )
  const stringify = t.mock.method(JSON, 'stringify')

  const started = performance.now()
  const fitted = fitResult(value)
  const elapsed = performance.now() - started

  assert.equal(fitted, undefined)
  assert.ok(elapsed < 1_000, `took ${elapsed.toFixed(0)}ms`)
  assert.ok(
    stringify.mock.calls.every(({ arguments: [input] }) => input !== value),
    'serialized the whole object before refusing it'
  )
})

test('array items after one that does not fit are dropped too', () => {
  const wideItem = Object.fromEntries(
    Array.from({ length: 2_000 }, (_, index) => [`field${index}`, 'v'])
  )
  const value = [...Array.from({ length: 10 }, () => wideItem), 'tail']

  const fitted = fitResult(value)

  assert.equal(fitted.truncated, true)
  assert.ok(fitted.data.length > 0 && fitted.data.length < 10)
  for (const item of fitted.data) assert.deepEqual(item, wideItem)
})

const nestedObjects = (depth, leaf) => {
  let value = leaf
  for (let level = 0; level < depth; level++) value = { a: value }
  return value
}

const nestedArrays = (depth, leaf) => {
  let value = leaf
  for (let level = 0; level < depth; level++) value = [value]
  return value
}

test('nesting too deep to serialize is refused, never thrown', () => {
  const leaf = 'x'.repeat(200_000)
  for (const value of [
    nestedObjects(10_000, leaf),
    nestedArrays(10_000, leaf)
  ]) {
    assert.throws(() => toResultText(value), RangeError)
    assert.equal(fitResult(value), undefined)
    assert.equal(
      fitErrorPayload({ message: 'boom', details: value }),
      undefined
    )
  }
})

test('a __proto__ key is kept as an own key, never as the prototype', () => {
  const big = JSON.stringify('x'.repeat(200_000))
  for (const json of [
    `{"a":${big},"__proto__":"x"}`,
    `{"a":${big},"__proto__":{"polluted":true}}`,
    `{"nested":{"a":${big},"__proto__":{"polluted":true}}}`
  ]) {
    const value = JSON.parse(json)
    const fitted = fitResult(value)
    assert.equal(fitted.truncated, true)
    const owner = fitted.data.nested ?? fitted.data
    assert.ok(Object.hasOwn(owner, '__proto__'))
    assert.equal(Object.getPrototypeOf(owner), Object.prototype)
    assert.equal(owner.polluted, undefined)
    const kept = Object.getOwnPropertyDescriptor(owner, '__proto__').value
    const original = Object.getOwnPropertyDescriptor(
      value.nested ?? value,
      '__proto__'
    ).value
    if (typeof original === 'string') assert.ok(original.startsWith(kept))
    else assert.deepEqual(kept, original)
  }
})

test('error payloads keep hint, reason and code ahead of message and details', () => {
  const fitted = fitErrorPayload({
    message: 'boom',
    details: { output: 'd'.repeat(400_000) },
    url: 'https://example.com',
    code: 'EBIG',
    reason: 'big_error',
    hint: 'Ask for less.'
  })
  assert.deepEqual(Object.keys(fitted), [
    'hint',
    'reason',
    'code',
    'url',
    'truncated',
    'message',
    'details'
  ])
  assert.ok(toResultText(fitted).length <= MAX_TEXT_RESULT_LENGTH)
})

test('a cut that no longer matches the output schema is refused', () => {
  const schema = z.string().min(MAX_TEXT_RESULT_LENGTH)
  const value = 'x'.repeat(MAX_TEXT_RESULT_LENGTH + 10_000)
  const result = asToolResult(value, schema)

  assert.equal(result.isError, true)
  assert.equal(JSON.parse(result.content[0].text).reason, 'result_too_large')
})

test('shareFields leaves an answer whose names alone are over the limit for fitResult to refuse', () => {
  const answer = Object.fromEntries(
    Array.from({ length: 10_000 }, (_, index) => [`field-${index}`, index])
  )
  assert.equal(fitResult(shareFields(answer)), undefined)
})

const lengthOf = value => toResultText(value).length

test('shareFields returns the same answer when it fits exactly', () => {
  const answer = { a: 1, b: 2, c: 3, text: '' }
  answer.text = 'a'.repeat(MAX_TEXT_RESULT_LENGTH - lengthOf(answer))
  assert.equal(lengthOf(answer), MAX_TEXT_RESULT_LENGTH)
  assert.equal(shareFields(answer), answer)
})

test('shareFields returns an answer too deep to measure as it came', () => {
  let deep = []
  for (let level = 0; level < 100_000; level++) deep = [deep]
  const answer = { deep }
  assert.equal(shareFields(answer), answer)
  assert.equal(isWithinLimit(answer), true)
})

test('shareFields fills a cut list with whole items, up to the limit', () => {
  const numbers = Array.from({ length: 50_000 }, () => 1_234_567)
  const { numbers: kept, ...flags } = shareFields({ numbers })
  assert.deepEqual(flags, { numbersTruncated: true })
  assert.ok(
    lengthOf({ numbers: [...kept, numbers[0]], ...flags }) >
      MAX_TEXT_RESULT_LENGTH
  )
})

test('shareFields keeps a part of the first item when not even that fits', () => {
  const { posts, postsTruncated } = shareFields({
    posts: [{ title: 'First', body: 'a'.repeat(200_000) }, { title: 'Second' }]
  })
  assert.equal(postsTruncated, true)
  assert.equal(posts.length, 1)
  assert.equal(posts[0].title, 'First')
  assert.ok(posts[0].body.length > MIN_KEPT_LENGTH)
})

test('shareFields fits a text in whatever space a field that cannot be cut leaves', () => {
  const text = 'a'.repeat(1_000)
  for (let spare = 0; spare < 200; spare++) {
    const name = 'k'.repeat(MAX_TEXT_RESULT_LENGTH - spare)
    const shared = shareFields({ report: { [name]: 1 }, text })
    assert.ok(lengthOf(shared) <= MAX_TEXT_RESULT_LENGTH, String(spare))
    assert.equal(shared.textTruncated ?? shared.reportTruncated, true)
  }
})

test('shareFields keeps a flag over a field of the caller with its name', () => {
  const { textTruncated } = shareFields({
    text: 'a'.repeat(100_000),
    textTruncated: 'b'.repeat(200_000)
  })
  assert.equal(textTruncated, true)
})

test('shareFields leaves whole a text that needs exactly its share', () => {
  const longest = 'b'.repeat(MAX_TEXT_RESULT_LENGTH)
  const share = size => shareFields({ a: 'a'.repeat(size), longest })
  const cutLength = share(100_000).a.length
  const flagLength = lengthOf({ aTruncated: true })
  assert.equal(share(cutLength + flagLength).aTruncated, undefined)
  assert.equal(share(cutLength + flagLength + 1).aTruncated, true)
})
