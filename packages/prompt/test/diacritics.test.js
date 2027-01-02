import { describe, expect, test } from 'vitest'

import { readingsOf, withoutDiacritics } from '../src/diacritics.js'

test.each([
  ['Récord', 'Record'],
  ['re\u0301cord', 'record'],
  ['grabación señor ÜBER', 'grabacion senor UBER'],
  ['plain ascii', 'plain ascii'],
  ['ḉ ά', 'c α'],
  [
    'мой ёж 日本語 がぞう 한국어 हिंदी 🙂',
    'мой ёж 日本語 がぞう 한국어 हिंदी 🙂'
  ]
])('"%s" reads as "%s"', (text, plain) => {
  expect(withoutDiacritics(text)).toBe(plain)
  expect(readingsOf(text)[0].words).toBe(plain)
})

test('a sentence without accents is read once', () => {
  expect(readingsOf('record 日本 🙂')).toHaveLength(1)
  expect(readingsOf('récord').map(({ words }) => words)).toEqual([
    'record',
    'récord'
  ])
  expect(readingsOf('re\u0301cord')[1].words).toBe('récord')
})

describe('a range of the plain text is a range of the typed one', () => {
  const [read] = readingsOf('🙂 re\u0301co\u0301 café')

  test.each([
    [0, 2, '🙂'],
    [1, 2, '🙂'.slice(1)],
    [3, 7, 're\u0301co\u0301'],
    [8, 12, 'café']
  ])('from %i to %i', (start, end, typed) =>
    expect(read.slice(start, end)).toBe(typed)
  )

  test('a character that would grow as it is composed is left as typed', () => {
    const [, accented] = readingsOf('\ufb2c re\u0301cord')
    expect(accented.words).toBe('\ufb2c récord')
  })

  test('a character with a composed form of its length takes it', () => {
    const [, accented] = readingsOf('\u212b')
    expect(accented.words).toBe('\u00c5')
  })

  test('and back', () => {
    expect(read.indexOf(read.positionOf(8))).toBe(8)
  })
})
