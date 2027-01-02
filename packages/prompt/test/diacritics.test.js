import { expect, test } from 'vitest'

import { withoutDiacritics } from '../src/diacritics.js'

test.each([
  ['Récord', 'Record'],
  ['grabación señor ÜBER', 'grabacion senor UBER'],
  ['plain ascii', 'plain ascii'],
  ['日本語 🙂', '日本語 🙂']
])('"%s" reads as "%s"', (text, plain) =>
  expect(withoutDiacritics(text)).toBe(plain)
)

test.each(['Récord', 're\u0301cord', '한국어', 'ǆ ﬁ ½', '🙂é'])(
  'the length of "%s" is kept, so ranges still point at the text',
  text => expect(withoutDiacritics(text)).toHaveLength(text.length)
)
