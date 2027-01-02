import { createClassifier } from '../src/classifier.js'
import { modelText } from './sentences.mjs'
import { trainingRows, trainWith } from './train.mjs'

const FOLDS = 5
const FOLDS_TO_RUN = 2

const isWritten = ({ file }) => file !== 'templates'

/** Share right on training sentences left out of the training, for each setting given. */
export const heldOutScore = (rows, settings) => {
  let right = 0
  let total = 0
  for (let fold = 0; fold < FOLDS_TO_RUN; fold++) {
    const isHeldOut = (row, index) => isWritten(row) && index % FOLDS === fold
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

if (import.meta.main) {
  const settingsList = JSON.parse(process.argv[2] ?? '[{}]')
  const rows = trainingRows()
  for (const settings of settingsList) {
    const share = (heldOutScore(rows, settings) * 100).toFixed(2)
    console.log(`${JSON.stringify(settings)} ${share}% right`)
  }
}
