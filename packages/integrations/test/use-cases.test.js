import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { USE_CASES } from '../src/index.js'
import { buildManifest } from '../src/manifest.js'

const EXPECTED_COUNT = 100
const EM_DASH = '\u2014'
const COMMITTED = new URL('../integrations.json', import.meta.url)

test('the list holds exactly 100 use cases, each with only text and href', () => {
  assert.equal(USE_CASES.length, EXPECTED_COUNT)
  for (const useCase of USE_CASES) {
    assert.deepEqual(Object.keys(useCase), ['text', 'href'])
  }
})

test('every text is unique, trimmed, on one line and free of em dashes', () => {
  const texts = USE_CASES.map(({ text }) => text)
  assert.equal(new Set(texts).size, texts.length)
  for (const text of texts) {
    assert.equal(typeof text, 'string')
    assert.notEqual(text, '')
    assert.equal(text, text.trim(), text)
    assert.doesNotMatch(text, /[\r\n]/, text)
    assert.equal(text.includes(EM_DASH), false, text)
  }
})

test('every href is a path on microlink.io', () => {
  for (const { href } of USE_CASES) {
    assert.match(href, /^\/[^\s]*$/, href)
    assert.equal(href.startsWith('//'), false, href)
  }
})

test('the manifest and the committed integrations.json carry the list unchanged', () => {
  assert.deepEqual(buildManifest().useCases, USE_CASES)
  const committed = JSON.parse(readFileSync(COMMITTED, 'utf8'))
  assert.equal(committed.version, 1)
  assert.deepEqual(committed.useCases, USE_CASES)
})
