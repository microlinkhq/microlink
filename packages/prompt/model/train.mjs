import { writeFileSync } from 'node:fs'

import { writeWeights } from '../src/classifier.js'
import { learn } from './learn.mjs'
import { LABELS, readSet, withoutTests } from './sentences.mjs'
import { templates } from './templates.mjs'

export const BITS = 15
const LEVELS = 8

export const trainWith = (
  rows,
  { bits = BITS, levels = LEVELS, drop = 0, ...options } = {}
) => {
  const learned = learn(rows, { bits, ...options })
  const scale =
    learned.reduce((most, weight) => Math.max(most, Math.abs(weight)), 0) /
    levels
  return {
    labels: LABELS,
    bits,
    scale,
    weights: writeWeights(
      learned.map(weight => {
        const level = Math.round(weight / scale)
        return Math.abs(level) <= drop ? 0 : level
      })
    )
  }
}

export const trainingRows = () =>
  withoutTests([...readSet('train'), ...templates])

export const train = () => trainWith(trainingRows())

const quoted = text => `'${text}'`

/** Written as the formatter of the repo leaves it, so a commit changes nothing. */
export const moduleOf = ({ labels, bits, scale, weights }) => `export default {
  labels: [
${labels.map(label => `    ${quoted(label)}`).join(',\n')}
  ],
  bits: ${bits},
  scale: ${scale},
  weights:
    ${quoted(weights)}
}
`

if (import.meta.main) {
  writeFileSync(new URL('../src/model.js', import.meta.url), moduleOf(train()))
}
