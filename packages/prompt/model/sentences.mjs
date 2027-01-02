import { readdirSync, readFileSync } from 'node:fs'

import { URL_TOKEN } from '../src/classifier.js'
import { readingsOf } from '../src/diacritics.js'
import { certainLength, findUrl } from '../src/url.js'

const here = path => new URL(path, import.meta.url)

export const LABELS = Object.keys(
  JSON.parse(readFileSync(here('./labels.json'), 'utf8'))
)

export const modelText = text => {
  const { raw, start } = findUrl(text)
  const sentence = raw
    ? `${text.slice(0, start)} ${URL_TOKEN} ${text.slice(
      start + certainLength(raw)
    )}`
    : text
  return readingsOf(sentence)[0].words
}

const asRead = ({ text }) => modelText(text).toLowerCase().trim()

/** Two models can write the same short sentence: the test keeps it. */
export const withoutTests = rows => {
  const unseen = new Set(
    [...readSet('test'), ...readSet('earlier')].map(asRead)
  )
  return rows.filter(row => !unseen.has(asRead(row)))
}

export const readSet = set =>
  readdirSync(here(`./sentences/${set}/`))
    .filter(name => name.endsWith('.tsv'))
    .sort()
    .flatMap(name =>
      readFileSync(here(`./sentences/${set}/${name}`), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => {
          const [label, text] = line.split('\t')
          return { label, text, language: name.split(/[-.]/)[0], file: name }
        })
    )
