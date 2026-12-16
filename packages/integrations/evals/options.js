import { CASES } from './cases.js'

export const DEFAULTS = { runs: 10, threshold: 0.9, concurrency: 4 }

const positiveInteger = (value, name) => {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${name} must be a positive integer, got ${value}`)
  }
  return number
}

const rate = (value, name) => {
  const number = Number(value)
  if (!(number > 0 && number <= 1)) {
    throw new Error(`${name} must be a rate above 0 and up to 1, got ${value}`)
  }
  return number
}

const BOOLEAN_VALUES = { '': false, 0: false, 1: true }

const booleanFlag = (value = '', name) => {
  if (!Object.hasOwn(BOOLEAN_VALUES, value)) {
    throw new Error(`${name} must be 1 or 0, got ${value}`)
  }
  return BOOLEAN_VALUES[value]
}

const list = (value, name) => {
  if (!value) return null
  const items = value
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
  if (!items.length) throw new Error(`${name} lists nothing, got ${value}`)
  return items
}

const selectCases = value => {
  const ids = list(value, 'EVAL_CASE')
  if (!ids) return CASES
  const unknown = ids.filter(id => !CASES.some(testCase => testCase.id === id))
  if (unknown.length) {
    throw new Error(
      `EVAL_CASE has an unknown case: ${unknown.join(', ')}. Known: ${CASES.map(
        ({ id }) => id
      ).join(', ')}`
    )
  }
  return CASES.filter(({ id }) => ids.includes(id))
}

const orDefault = (env, name, parse, fallback) =>
  env[name] ? parse(env[name], name) : fallback

export const readOptions = (env = process.env) => ({
  cases: selectCases(env.EVAL_CASE),
  models: list(env.EVAL_MODELS, 'EVAL_MODELS'),
  runs: orDefault(env, 'EVAL_RUNS', positiveInteger, DEFAULTS.runs),
  threshold: orDefault(env, 'EVAL_THRESHOLD', rate, DEFAULTS.threshold),
  concurrency: orDefault(
    env,
    'EVAL_CONCURRENCY',
    positiveInteger,
    DEFAULTS.concurrency
  ),
  live: booleanFlag(env.EVAL_LIVE, 'EVAL_LIVE'),
  out: env.EVAL_OUT
})

export const planTrials = ({ cases, models, runs }) =>
  cases.flatMap(testCase =>
    (models ?? testCase.models).flatMap(model =>
      Array.from({ length: runs }, (_, run) => ({ testCase, model, run }))
    )
  )
