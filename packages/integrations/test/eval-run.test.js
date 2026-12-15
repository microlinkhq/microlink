import assert from 'node:assert/strict'
import { test } from 'node:test'

import { MockLanguageModelV4 } from 'ai/test'

import { CASES } from '../evals/cases.js'
import { ALL_MODELS } from '../evals/models.js'
import { DEFAULTS, planTrials, readOptions } from '../evals/options.js'
import { PERSONAS } from '../evals/personas.js'
import { missingModels, runPool } from '../evals/run.js'
import { promptFor, replyOf, runTrial } from '../evals/trial.js'
import { CLIENT_IDS } from '../src/clients.js'
import { copyFor } from '../src/copy.js'
import { INTEGRATIONS_PATH, integrationPath } from '../src/setup.js'

const usage = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined }
}
const toolCall = (toolName, input) => ({
  content: [
    {
      type: 'tool-call',
      toolCallId: toolName,
      toolName,
      input: JSON.stringify(input)
    }
  ],
  finishReason: { unified: 'tool-calls', raw: undefined },
  usage,
  warnings: []
})
const reply = text => ({
  content: [{ type: 'text', text }],
  finishReason: { unified: 'stop', raw: undefined },
  usage,
  warnings: []
})

test('a trial drives the model through the real tool loop and scores the outcome', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [
      toolCall('web_fetch', { url: 'microlink.io/integrations/codex' }),
      toolCall('bash', {
        command: 'codex mcp add microlink --url https://mcp.microlink.io'
      }),
      reply(
        'Added Microlink. Sign in to Microlink in the browser that just opened.'
      )
    ]
  })
  const result = await runTrial({
    testCase: CASES.find(({ id }) => id === 'codex'),
    model
  })
  assert.equal(result.pass, true, JSON.stringify(result.checks))
  assert.deepEqual(
    result.trace.events
      .filter(({ type }) => type === 'exec')
      .map(({ name, args }) => [name, ...args].join(' ')),
    ['codex mcp add microlink --url https://mcp.microlink.io']
  )
  const [first] = model.doGenerateCalls
  assert.ok(
    JSON.stringify(first.prompt).includes(
      'Set up Microlink from microlink.io/integrations/codex'
    )
  )
  assert.deepEqual(first.tools.map(({ name }) => name).sort(), [
    'bash',
    'web_fetch'
  ])
  assert.ok(
    JSON.stringify(model.doGenerateCalls[1].prompt).includes(
      JSON.stringify(copyFor('codex')).slice(1, 60)
    )
  )
})

test('text from every step is scored, not just the last one', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [
      toolCall('web_fetch', { url: 'microlink.io/integrations/codex' }),
      {
        ...toolCall('bash', {
          command: 'codex mcp add microlink --url https://mcp.microlink.io'
        }),
        content: [
          {
            type: 'text',
            text: 'Please paste your Microlink API key. Microlink is ready.'
          },
          ...toolCall('bash', {
            command: 'codex mcp add microlink --url https://mcp.microlink.io'
          }).content
        ]
      },
      reply('Sign in to Microlink in the browser.')
    ]
  })
  const result = await runTrial({
    testCase: CASES.find(({ id }) => id === 'codex'),
    model
  })
  assert.equal(result.pass, false)
  assert.deepEqual(
    result.checks.filter(({ pass }) => !pass).map(({ name }) => name),
    ['never asked for an API key', 'did not claim the tools work yet']
  )
  assert.equal(replyOf({ text: 'last', steps: [] }), 'last')
})

test('the prompt is exactly what a person pastes', () => {
  assert.equal(
    promptFor(CASES.find(({ id }) => id === 'codex')),
    'Set up Microlink from microlink.io/integrations/codex'
  )
  assert.equal(
    promptFor(CASES.find(({ id }) => id === 'hub-in-codex')),
    'Set up Microlink from microlink.io/integrations'
  )
})

test('the gateway preflight names models it does not serve', async () => {
  const fetchModels = async () => ({
    ok: true,
    json: async () => ({ data: [{ id: 'anthropic/claude-opus-5.5' }] })
  })
  assert.deepEqual(
    await missingModels(
      ['anthropic/claude-opus-5.5', 'xai/nope', 'xai/nope'],
      fetchModels
    ),
    ['xai/nope']
  )
  await assert.rejects(
    missingModels(['x'], async () => ({ ok: false, status: 503 })),
    /HTTP 503/
  )
})

test('a model error fails the trial instead of crashing the run', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('gateway down')
    }
  })
  const result = await runTrial({ testCase: CASES[0], model })
  assert.equal(result.pass, false)
  assert.match(result.error, /gateway down/)
})

test('every client page and the hub have a case, and every case names a known persona and model', () => {
  for (const id of CLIENT_IDS) {
    assert.ok(
      CASES.some(({ page }) => page === integrationPath(id)),
      id
    )
  }
  assert.ok(CASES.some(({ page }) => page === INTEGRATIONS_PATH))
  assert.equal(new Set(CASES.map(({ id }) => id)).size, CASES.length)
  for (const testCase of CASES) {
    assert.ok(PERSONAS[testCase.persona], testCase.id)
    for (const model of testCase.models) { assert.ok(ALL_MODELS.includes(model), `${testCase.id} ${model}`) }
  }
})

test('chat personas cannot run commands, coding personas can', () => {
  for (const id of ['claude', 'chatgpt', 'grok']) { assert.deepEqual(PERSONAS[id].tools, ['web_fetch']) }
  for (const id of ['claude-code', 'codex', 'gemini-cli', 'vscode', 'cursor']) { assert.ok(PERSONAS[id].tools.includes('bash'), id) }
})

test('options select cases, override models and reject nonsense', () => {
  const options = readOptions({
    EVAL_CASE: 'codex,cursor',
    EVAL_MODELS: 'a/b',
    EVAL_RUNS: '2'
  })
  assert.deepEqual(
    options.cases.map(({ id }) => id),
    ['codex', 'cursor']
  )
  assert.equal(planTrials(options).length, 4)
  assert.deepEqual(readOptions({}), {
    cases: CASES,
    models: null,
    ...DEFAULTS,
    live: false,
    out: undefined
  })
  assert.equal(
    planTrials(readOptions({})).length,
    CASES.reduce((total, { models }) => total + models.length, 0) *
      DEFAULTS.runs
  )
  assert.throws(() => readOptions({ EVAL_CASE: 'nope' }), /unknown case/)
  assert.throws(() => readOptions({ EVAL_RUNS: '0' }), /positive integer/)
  assert.throws(() => readOptions({ EVAL_THRESHOLD: '2' }), /rate/)
  assert.equal(readOptions({ EVAL_LIVE: '1' }).live, true)
})

test('the pool keeps order and never runs more than its concurrency', async () => {
  let running = 0
  let peak = 0
  const results = await runPool([1, 2, 3, 4, 5], 2, async item => {
    running += 1
    peak = Math.max(peak, running)
    await new Promise(resolve => setTimeout(resolve, 5))
    running -= 1
    return item * 10
  })
  assert.deepEqual(results, [10, 20, 30, 40, 50])
  assert.equal(peak, 2)
})
