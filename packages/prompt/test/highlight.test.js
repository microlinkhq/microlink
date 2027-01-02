import { describe, expect, test } from 'vitest'

import { heaviestWords } from '../src/highlight.js'

const weighed = weights => word => weights[word] ?? 0

describe('the words that speak most for an action', () => {
  const marked = (text, weights) => {
    const range = heaviestWords(text, weighed(weights))
    return range && text.slice(range.start, range.end)
  }

  test.each([
    ['the heaviest word', 'one two three', { two: 4 }, 'two'],
    [
      'with the word before it that weighs half as much',
      'one two three',
      { one: 2, two: 4 },
      'one two'
    ],
    [
      'with the word after it that weighs half as much',
      'one two three',
      { two: 4, three: 2 },
      'two three'
    ],
    [
      'without a word that weighs less than half',
      'one two three',
      { one: 1.9, two: 4, three: 1.9 },
      'two'
    ],
    ['past the marks between words', 'one, two', { one: 4, two: 4 }, 'one, two']
  ])('are %s', (_, text, weights, words) => {
    expect(marked(text, weights)).toBe(words)
  })

  test.each([
    ['there are no words', '?!', {}],
    ['no word weighs enough', 'one two', { one: 0.9 }],
    [
      'the word is past the 400th character',
      `${'a '.repeat(200)}two`,
      { two: 4 }
    ]
  ])('are none when %s', (_, text, weights) => {
    expect(heaviestWords(text, weighed(weights))).toBeNull()
  })
})
