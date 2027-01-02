import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

import { createParser } from '../src/core.js'
import { parse } from '../src/index.js'
import { isMain } from './is-main.mjs'
import { LABELS, readSet } from './sentences.mjs'
import { trainingRows } from './train.mjs'

const LEVELS_OF_CONFIDENCE = [0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
const LANGUAGE_NAMES = new Intl.DisplayNames('en', { type: 'language' })

/** Reads every sentence. An unmatched one is read as `none`. */
export const score = (rows, parser) =>
  rows.map(row => {
    const { action, matched, confidence, sure } = parser(row.text)
    const guess = matched ? action : 'none'
    return { ...row, guess, confidence, sure, right: guess === row.label }
  })

const rightIn = rows => rows.filter(({ right }) => right).length

const percent = (part, whole) => `${((part / whole) * 100).toFixed(1)}%`

const table = (header, rows) =>
  [header, header.map(() => '---'), ...rows]
    .map(cells => `| ${cells.join(' | ')} |`)
    .join('\n')

const comparison = (title, groups, { rules, model }, nameOf = name => name) =>
  table(
    [title, 'Sentences', 'Rules', 'Model', 'Model, share right'],
    groups.map(([key, group]) => {
      const inGroup = row => row[key] === group
      const ours = model.filter(inGroup)
      return [
        nameOf(group),
        ours.length,
        rightIn(rules.filter(inGroup)),
        rightIn(ours),
        percent(rightIn(ours), ours.length)
      ]
    })
  )

const confidenceTable = scored => {
  const asked = scored.filter(({ guess }) => guess !== 'none')
  return table(
    ['Confidence from', 'Share of sentences', 'Share right'],
    LEVELS_OF_CONFIDENCE.map(level => {
      const sure = asked.filter(({ confidence }) => confidence >= level)
      return [
        level,
        percent(sure.length, asked.length),
        percent(rightIn(sure), sure.length)
      ]
    })
  )
}

const millisecondsPerSentence = rows => {
  const start = performance.now()
  for (const { text } of rows) parse(text)
  return (performance.now() - start) / rows.length
}

const gzipSize = file => {
  const bytes = readFileSync(new URL(file, import.meta.url))
  return `${(gzipSync(bytes, { level: 9 }).length / 1000).toFixed(1)} KB`
}

export const report = () => {
  const tests = readSet('test')
  const earlier = readSet('earlier')
  const byRules = createParser()
  const model = score(tests, parse)
  const rules = score(tests, byRules)
  const both = { model, rules }
  const wrong = model.filter(({ right }) => !right)
  const languages = [...new Set(tests.map(({ language }) => language))]

  return `# How the model reads

Written by \`npm run report\`. Do not edit.

${table(
  ['Sentences the model never saw', 'How many', 'Rules', 'Model'],
  [
    [
      '18 actions and none, 9 languages',
      tests.length,
      rightIn(rules),
      rightIn(model)
    ],
    [
      'The messages of the first experiment, 12 actions',
      earlier.length,
      rightIn(score(earlier, byRules)),
      rightIn(score(earlier, parse))
    ]
  ]
)}

The model learned from ${
    trainingRows().length
  } sentences. \`src/model.js\` is ${gzipSize('../src/model.js')} with gzip.

Claude wrote every sentence: Sonnet the training, Opus the test. A person types other things, so expect less on real prompts.

## By action

\`none\` is a request that no action serves. It gets the fallback.

${comparison(
  'Action',
  LABELS.map(label => ['label', label]),
  both
)}

## By language

${comparison(
  'Language',
  languages.map(language => ['language', language]),
  both,
  code => LANGUAGE_NAMES.of(code)
)}

## How sure it is

Of the sentences where it chose an action:

${confidenceTable(model)}

## What it got wrong

${table(
  ['Sentence', 'Is', 'Read as', 'Confidence'],
  wrong.map(({ text, label, guess, confidence }) => [
    text.replaceAll('|', '\\|'),
    label,
    guess,
    confidence.toFixed(2)
  ])
)}
`
}

if (isMain(import.meta.url)) {
  const tests = readSet('test')
  writeFileSync(new URL('./REPORT.md', import.meta.url), report())
  console.log(
    `${rightIn(score(tests, parse))} of ${tests.length} right, ` +
      `${millisecondsPerSentence(tests).toFixed(2)} ms per sentence, ` +
      `model ${gzipSize('../src/model.js')} gzip`
  )
}
