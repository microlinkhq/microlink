import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

import { shellQuote } from '../evals/shell.js'

test('shellQuote passes paths with $, backticks, quotes and spaces through /bin/sh unchanged', () => {
  for (const value of [
    '/work/checkout$eval/run.js',
    '/a b/`id`/c',
    "/it's/here",
    '/plain/path',
    '/back\\slash'
  ]) {
    const result = spawnSync(
      '/bin/sh',
      ['-c', `printf %s ${shellQuote(value)}`],
      {
        encoding: 'utf8',
        env: { PATH: process.env.PATH }
      }
    )
    assert.equal(result.stdout, value)
  }
})
