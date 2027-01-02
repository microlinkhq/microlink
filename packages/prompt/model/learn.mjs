import { bucketsOf } from '../src/classifier.js'
import { LABELS, modelText } from './sentences.mjs'

const SEED = 7
const LEHMER = 16807
const MODULUS = 2147483647

const randomFrom = seed => () => (seed = (seed * LEHMER) % MODULUS) / MODULUS

export const shuffled = (items, random) => {
  const copy = [...items]
  for (let last = copy.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1))
    ;[copy[last], copy[other]] = [copy[other], copy[last]]
  }
  return copy
}

export const learn = (
  rows,
  { bits = 15, epochs = 20, rate = 2, decay = 0.15, l2 = 0.0005 } = {}
) => {
  const size = LABELS.length
  const weights = new Float64Array((1 << bits) * size)
  const examples = rows.map(({ label, text }) => ({
    target: LABELS.indexOf(label),
    buckets: bucketsOf(modelText(text), bits)
  }))
  const random = randomFrom(SEED)
  const scores = new Float64Array(size)
  for (let epoch = 0; epoch < epochs; epoch++) {
    const step = rate / (1 + epoch * decay)
    for (const { target, buckets } of shuffled(examples, random)) {
      const value = 1 / Math.sqrt(buckets.length)
      scores.fill(0)
      for (const bucket of buckets) {
        const row = bucket * size
        for (let c = 0; c < size; c++) scores[c] += weights[row + c]
      }
      let highest = -Infinity
      for (let c = 0; c < size; c++) {
        scores[c] *= value
        if (scores[c] > highest) highest = scores[c]
      }
      let total = 0
      for (let c = 0; c < size; c++) {
        scores[c] = Math.exp(scores[c] - highest)
        total += scores[c]
      }
      for (let c = 0; c < size; c++) {
        scores[c] = step * value * ((c === target ? 1 : 0) - scores[c] / total)
      }
      const keep = 1 - step * l2
      for (const bucket of buckets) {
        const row = bucket * size
        for (let c = 0; c < size; c++) {
          weights[row + c] = weights[row + c] * keep + scores[c]
        }
      }
    }
  }
  return weights
}
