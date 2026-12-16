import assert from 'node:assert/strict'
import { test } from 'node:test'

import { invocationOf, sameInvocation, splitWords } from '../evals/argv.js'

test('commands split into words the way a shell quotes them', () => {
  assert.deepEqual(splitWords('code --add-mcp \'{"a": 1}\''), [
    'code',
    '--add-mcp',
    '{"a": 1}'
  ])
  assert.deepEqual(splitWords('say "two words" end'), [
    'say',
    'two words',
    'end'
  ])
  assert.deepEqual(splitWords("a '' b"), ['a', '', 'b'])
  assert.deepEqual(splitWords("a ''"), ['a', ''])
  assert.throws(() => splitWords("a 'b"), /unbalanced quote in a 'b/)
})

test('an invocation matches only the same program', () => {
  const args = ['mcp', 'add', 'microlink', '--url', 'https://mcp.microlink.io']
  assert.equal(
    sameInvocation({ name: 'codex', args }, { name: 'codex', args }),
    true
  )
  assert.equal(
    sameInvocation({ name: 'codex', args }, { name: 'gemini', args }),
    false
  )
})

test('JSON arguments compare by value, inside arrays too', () => {
  const expected = invocationOf('tool \'[{"b":1,"a":2}]\'')
  assert.equal(
    sameInvocation(expected, { name: 'tool', args: ['[{"a":2,"b":1}]'] }),
    true
  )
  assert.equal(
    sameInvocation(expected, { name: 'tool', args: ['[{"a":2,"b":3}]'] }),
    false
  )
})

test('an argument that only looks like JSON, or is a bare number, compares as text', () => {
  const broken = { name: 'tool', args: ['{not json'] }
  assert.equal(sameInvocation(broken, broken), true)
  assert.equal(
    sameInvocation(
      { name: 'tool', args: ['1.0'] },
      { name: 'tool', args: ['1'] }
    ),
    false
  )
})

test('positionals compare in order, so a subcommand moved after the name is another command', () => {
  const expected = invocationOf(
    'codex mcp add microlink --url https://mcp.microlink.io'
  )
  assert.equal(
    sameInvocation(
      expected,
      invocationOf('codex microlink mcp add --url https://mcp.microlink.io')
    ),
    false
  )
})
