import test from 'node:test'
import assert from 'node:assert/strict'

import {
  positiveInteger,
  positiveNumber,
  selectCases
} from '../evals/options.js'

const withEnv = (t, name, value) => {
  const previous = process.env[name]
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
  t.after(() => {
    if (previous === undefined) delete process.env[name]
    else process.env[name] = previous
  })
}

test('an unset or empty number falls back to its default', t => {
  withEnv(t, 'EVAL_TEST_NUMBER', undefined)
  assert.equal(positiveNumber('EVAL_TEST_NUMBER', 10), 10)
  withEnv(t, 'EVAL_TEST_NUMBER', '')
  assert.equal(positiveNumber('EVAL_TEST_NUMBER', 10), 10)
})

test('a number that is not above 0, not numeric, or over its max is refused by name', t => {
  for (const raw of ['0', '-1', 'four', 'NaN']) {
    withEnv(t, 'EVAL_TEST_NUMBER', raw)
    assert.throws(
      () => positiveNumber('EVAL_TEST_NUMBER', 10),
      /EVAL_TEST_NUMBER must be a number above 0/
    )
  }
  withEnv(t, 'EVAL_TEST_NUMBER', '1.5')
  assert.throws(
    () => positiveNumber('EVAL_TEST_NUMBER', 0.9, { max: 1 }),
    /at most 1/
  )
  withEnv(t, 'EVAL_TEST_NUMBER', '0.8')
  assert.equal(positiveNumber('EVAL_TEST_NUMBER', 0.9, { max: 1 }), 0.8)
  withEnv(t, 'EVAL_TEST_NUMBER', '1')
  assert.equal(positiveNumber('EVAL_TEST_NUMBER', 0.9, { max: 1 }), 1)
})

test('a mistyped EVAL_CASE is an error, never an empty run that passes', () => {
  const cases = [{ id: 'a' }, { id: 'b' }]
  assert.deepEqual(selectCases(cases, undefined), cases)
  assert.deepEqual(selectCases(cases, ''), cases)
  assert.deepEqual(selectCases(cases, 'b'), [{ id: 'b' }])
  assert.deepEqual(selectCases(cases, 'b, a'), cases)
  assert.throws(
    () => selectCases(cases, 'typo'),
    /matches no case\. Cases: a, b/
  )
  assert.throws(() => selectCases(cases, 'a,typo'), /"typo" matches no case/)
})

test('run and concurrency counts must be whole numbers, so runs never land in the wrong case', t => {
  for (const raw of ['1.5', '0.5']) {
    withEnv(t, 'EVAL_TEST_NUMBER', raw)
    assert.throws(
      () => positiveInteger('EVAL_TEST_NUMBER', 10),
      /must be a whole number above 0, got "/
    )
  }
  withEnv(t, 'EVAL_TEST_NUMBER', '3')
  assert.equal(positiveInteger('EVAL_TEST_NUMBER', 10), 3)
})
