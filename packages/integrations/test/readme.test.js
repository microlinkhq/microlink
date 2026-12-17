import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

import { CASES } from '../evals/cases.js'
import {
  ALL_MODELS,
  APP_MODELS,
  KNOWN_MODELS,
  MODELS
} from '../evals/models.js'
import { DEFAULTS, planTrials } from '../evals/options.js'
import { PERSONAS } from '../evals/personas.js'
import { CLAUDE_CONNECTOR_URL } from '../src/setup.js'

const PACKAGE_ROOT = new URL('..', import.meta.url)
const README = readFileSync(new URL('README.md', PACKAGE_ROOT), 'utf8')
const EVALS_README = readFileSync(
  new URL('evals/README.md', PACKAGE_ROOT),
  'utf8'
)
const listed = path => README.includes(`| \`${path}\` |`)

test('the README table names every source file, script and folder of the package', () => {
  const paths = [
    ...readdirSync(new URL('src', PACKAGE_ROOT)).map(file => `src/${file}`),
    ...readdirSync(new URL('scripts', PACKAGE_ROOT)).map(
      file => `scripts/${file}`
    ),
    'integrations.json',
    'test/',
    'evals/'
  ]
  assert.deepEqual(
    paths.filter(path => !listed(path)),
    []
  )
})

const unescapedPipes = line => line.replace(/\\\|/g, '').split('|').length - 1

test('every row of each README table has as many cells as its header', () => {
  for (const file of ['README.md', 'evals/README.md']) {
    const lines = readFileSync(new URL(file, PACKAGE_ROOT), 'utf8').split('\n')
    let header = null
    for (const line of lines) {
      if (!line.startsWith('|')) {
        header = null
        continue
      }
      header ??= unescapedPipes(line)
      assert.equal(
        unescapedPipes(line),
        header,
        `${file}: ${line.slice(0, 80)}`
      )
    }
  }
})

const PROVIDER_NAMES = {
  [MODELS.anthropic]: 'Anthropic',
  [MODELS.openai]: 'OpenAI',
  [MODELS.google]: 'Google',
  [APP_MODELS.grok]: 'xAI',
  [APP_MODELS.mistral]: 'Mistral',
  [APP_MODELS.muse]: 'Meta'
}

const modelsCell = models =>
  models === ALL_MODELS ? 'all' : PROVIDER_NAMES[models[0]]

const actionCell = ({ link, command }) => {
  if (command) return `runs \`${command.split(' ').slice(0, 3).join(' ')}\``
  return link === CLAUDE_CONNECTOR_URL
    ? 'hands over the Add custom connector link'
    : 'hands over the server URL'
}

test('the evals README table describes every case, in order', () => {
  const rows = EVALS_README.split('\n')
    .filter(line => /^\| `[a-z-]+` \| .* \| `\/integrations/.test(line))
    .map(line => line.slice(2, -2).split(' | '))
  assert.deepEqual(
    rows.map(([id, , ...cells]) => [id, ...cells]),
    CASES.map(({ id, page, models, expect }) => [
      `\`${id}\``,
      `\`${page}\``,
      modelsCell(models),
      actionCell(expect)
    ])
  )
  CASES.forEach(({ persona }, index) => {
    const [app] = rows[index][1].split(' (')
    assert.ok(PERSONAS[persona].system.startsWith(`You are ${app}`), app)
  })
})

test('the evals README names the models the evals run on, and no other', () => {
  const [paragraph] = EVALS_README.match(/^Models live in .*$/m)
  const named = [...paragraph.matchAll(/`([a-z]+\/[^`]+)`/g)].map(
    ([, id]) => id
  )
  assert.deepEqual(named, KNOWN_MODELS)
})

test('the evals README states how many runs a full pass takes', () => {
  const pairs = planTrials({ cases: CASES, runs: 1 }).length
  const runs = planTrials({ cases: CASES, runs: DEFAULTS.runs }).length
  assert.ok(
    EVALS_README.includes(
      `A full pass is ${pairs} case and model pairs times \`EVAL_RUNS\`: ${runs} runs by default.`
    )
  )
})
