const LONGEST_SENTENCE = 400
const LEAST_WEIGHT = 1
const NEIGHBOR_SHARE = 0.5

let segmenter

const wordsIn = text => {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' })
  return [...segmenter.segment(text)].filter(({ isWordLike }) => isWordLike)
}

const strongest = words =>
  words.reduce((best, word) => (word.weight > best.weight ? word : best))

/** The run of words that speaks most for an action, or null. */
export const heaviestWords = (text, weigh) => {
  const words = wordsIn(text.slice(0, LONGEST_SENTENCE)).map(
    ({ segment, index }) => ({
      start: index,
      end: index + segment.length,
      weight: weigh(segment)
    })
  )
  if (!words.length) return null
  const best = strongest(words)
  if (best.weight < LEAST_WEIGHT) return null
  const belongs = word => word?.weight >= best.weight * NEIGHBOR_SHARE
  let first = words.indexOf(best)
  let last = first
  while (belongs(words[first - 1])) first--
  while (belongs(words[last + 1])) last++
  return {
    start: words[first].start,
    end: words[last].end,
    weight: best.weight
  }
}
