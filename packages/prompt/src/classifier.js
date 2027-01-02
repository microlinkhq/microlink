import { certainLength } from './url.js'

const URL_TOKEN = '~'

const SHORTEST = 2
const LONGEST = 5
const LONGEST_SENTENCE = 400
const FNV_OFFSET = 2166136261
const FNV_PRIME = 16777619

/** The words of a reading before and after its URL. */
export const partsAround = ({ words, indexOf }, raw, start) =>
  raw
    ? [
        words.slice(0, indexOf(start)),
        words.slice(indexOf(start + certainLength(raw)))
      ]
    : [words]

/** The sentence the model reads: every URL is the same to it. */
export const withUrlToken = parts => parts.join(` ${URL_TOKEN} `)

/** A sentence as the model sees it: sentences it cannot tell apart are equal here. */
export const normalized = sentence =>
  sentence.slice(0, LONGEST_SENTENCE).toLowerCase().replace(/\s+/g, ' ').trim()

/** The buckets of every run of letters in a sentence, each one once. */
export const bucketsOf = (sentence, bits) => {
  const mask = (1 << bits) - 1
  const text = ` ${normalized(sentence)} `
  const buckets = new Set()
  for (let start = 0; start < text.length; start++) {
    let hash = FNV_OFFSET
    const end = Math.min(start + LONGEST, text.length)
    for (let at = start; at < end; at++) {
      hash = Math.imul(hash ^ text.charCodeAt(at), FNV_PRIME)
      if (at - start + 1 >= SHORTEST) {
        buckets.add((hash ^ (hash >>> 15)) & mask)
      }
    }
  }
  return [...buckets]
}

export const softmax = scores => {
  const highest = Math.max(...scores)
  const powers = scores.map(score => Math.exp(score - highest))
  const total = powers.reduce((sum, power) => sum + power, 0)
  return powers.map(power => power / total)
}

const ZERO = 109

/** Each weight is one character: its distance from ZERO. */
const readWeights = text => {
  const weights = new Int8Array(text.length)
  for (let at = 0; at < text.length; at++) {
    weights[at] = text.charCodeAt(at) - ZERO
  }
  return weights
}

export const writeWeights = weights =>
  Array.from(weights, weight => String.fromCharCode(weight + ZERO)).join('')

const indexOfHighest = values => values.indexOf(Math.max(...values))

export const createClassifier = ({ labels, bits, scale, weights: text }) => {
  let weights

  const scoresOf = sentence => {
    weights ??= readWeights(text)
    const buckets = bucketsOf(sentence, bits)
    const unit = scale / Math.sqrt(buckets.length)
    const sums = new Array(labels.length).fill(0)
    for (const bucket of buckets) {
      const row = bucket * labels.length
      for (let at = 0; at < sums.length; at++) sums[at] += weights[row + at]
    }
    return sums.map(sum => sum * unit)
  }

  return {
    classify: sentence => {
      const chances = softmax(scoresOf(sentence))
      const best = indexOfHighest(chances)
      return { label: labels[best], confidence: chances[best] }
    },
    /** How much a word on its own speaks for a label. */
    weigh: (word, label) => scoresOf(word)[labels.indexOf(label)]
  }
}
