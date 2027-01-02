import { createClassifier } from '../src/classifier.js'
import { isMain } from './is-main.mjs'
import { asRead, modelText } from './sentences.mjs'
import { trainingRows, trainWith } from './train.mjs'

const FOLDS = 5
const FOLDS_TO_RUN = 2

const isWritten = ({ file }) => file !== 'templates'

/**
 * Share right on sentences left out of the training, for each setting given.
 * Sentences the model cannot tell apart stay together, and one a template also
 * writes is never left out.
 */
export const heldOutScore = (rows, settings) => {
  const keys = rows.map(asRead)
  const templated = new Set(keys.filter((_, index) => !isWritten(rows[index])))
  const groups = new Map([...new Set(keys)].map((key, group) => [key, group]))
  let right = 0
  let total = 0
  for (let fold = 0; fold < FOLDS_TO_RUN; fold++) {
    const isHeldOut = (_, index) =>
      !templated.has(keys[index]) && groups.get(keys[index]) % FOLDS === fold
    const model = trainWith(
      rows.filter((row, index) => !isHeldOut(row, index)),
      settings
    )
    const { classify } = createClassifier(model)
    for (const { text, label } of rows.filter(isHeldOut)) {
      total++
      if (classify(modelText(text)).label === label) right++
    }
  }
  return right / total
}

if (isMain(import.meta.url)) {
  const settingsList = JSON.parse(process.argv[2] ?? '[{}]')
  const rows = trainingRows()
  for (const settings of settingsList) {
    const share = (heldOutScore(rows, settings) * 100).toFixed(2)
    console.log(`${JSON.stringify(settings)} ${share}% right`)
  }
}
