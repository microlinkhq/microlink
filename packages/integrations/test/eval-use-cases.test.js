import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseUseCases, scoreUseCase } from '../evals/use-cases.js'

test('reads the prompts from either shape of the www list, never the links', () => {
  const strings = "export const USE_CASES = [\n  'one',\n  'two “quoted”'\n]\n"
  const objects =
    "export const USE_CASES = [\n  {\n    text: 'one',\n    href: '/pdf'\n  },\n  {\n    text: 'two “quoted”',\n    href: '/html'\n  }\n]\n"
  const expected = [
    { number: 1, prompt: 'one' },
    { number: 2, prompt: 'two “quoted”' }
  ]
  assert.deepEqual(parseUseCases(strings), expected)
  assert.deepEqual(parseUseCases(objects), expected)
  assert.deepEqual(parseUseCases('  "it\'s here",\n'), [
    { number: 1, prompt: "it's here" }
  ])
  assert.throws(() => parseUseCases('export default 1'), /no use case/)
})

const stream = (...events) => events.map(JSON.stringify).join('\n')

const call = (id, isError) => [
  {
    type: 'assistant',
    message: {
      content: [{ type: 'tool_use', id, name: 'mcp__microlink__microlink_pdf' }]
    }
  },
  {
    type: 'user',
    message: {
      content: [
        { type: 'tool_result', tool_use_id: id, is_error: isError, content: '' }
      ]
    }
  }
]

const done = { type: 'result', subtype: 'success', result: 'done' }

test('a run passes only when it finished and a Microlink call worked', () => {
  assert.equal(
    scoreUseCase(stream(...call('1', true), ...call('2', false), done)).pass,
    true
  )
  assert.equal(scoreUseCase(stream(...call('1', true), done)).pass, false)
  assert.equal(scoreUseCase(stream(done)).pass, false)
  assert.equal(scoreUseCase(stream(...call('1', false))).pass, false)
})
