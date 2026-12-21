import assert from 'node:assert/strict'
import { test } from 'node:test'

import { USE_CASES } from '../src/index.js'
import { buildManifest } from '../src/manifest.js'

const EXPECTED_COUNT = 100
const EM_DASH = '\u2014'
const LINE_BREAK = /[\n\v\f\r\u0085\u2028\u2029]/
const SITE_PATH = /^\/(?![/\\])[!-~]*$/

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
    assert.doesNotMatch(text, LINE_BREAK, text)
    assert.equal(text.includes(EM_DASH), false, text)
  }
})

test('every href is a path on microlink.io', () => {
  for (const { href } of USE_CASES) assert.match(href, SITE_PATH, href)
})

test('a path check that refuses off-site hrefs and control characters', () => {
  for (const sitePath of [
    '/',
    '/metadata',
    '/tools/url-to-markdown?x=1',
    '/a{b}~c'
  ]) {
    assert.match(sitePath, SITE_PATH, sitePath)
  }
  for (const offSite of [
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'evil.com',
    '/a b',
    '/a\tb',
    '/a\u0085b',
    '/a\u0000b',
    '/a\u007fb',
    '/caf\u00e9',
    ''
  ]) {
    assert.doesNotMatch(offSite, SITE_PATH, offSite)
  }
})

test('the one-line check refuses every line break a browser renders', () => {
  for (const lineBreak of [
    '\n',
    '\v',
    '\f',
    '\r',
    '\u0085',
    '\u2028',
    '\u2029'
  ]) {
    assert.match(`a${lineBreak}b`, LINE_BREAK, JSON.stringify(lineBreak))
  }
  assert.doesNotMatch('a b\tc', LINE_BREAK)
})

test('the manifest carries the list unchanged', () => {
  assert.deepEqual(buildManifest().useCases, USE_CASES)
})
