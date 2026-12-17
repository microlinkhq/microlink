import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { MockLanguageModelV4 } from 'ai/test'

import { CASES } from '../evals/cases.js'
import {
  ALL_MODELS,
  APP_MODELS,
  KNOWN_MODELS,
  MODELS
} from '../evals/models.js'
import { DEFAULTS, planTrials, readOptions } from '../evals/options.js'
import { PERSONAS } from '../evals/personas.js'
import { main as rescoreMain, rescore } from '../evals/rescore.js'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  formatSummary,
  main as runMain,
  missingModels,
  prepare,
  runPool
} from '../evals/run.js'
import { promptFor, replyOf, runTrial } from '../evals/trial.js'
import { CLIENT_IDS, CLIENTS } from '../src/clients.js'
import {
  CLAUDE_CONNECTOR_URL,
  INTEGRATIONS_PATH,
  integrationPath
} from '../src/setup.js'
import { copyFor } from '../src/copy.js'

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
      toolCall('web_fetch', { url: 'microlink.io/integrations/hermes' }),
      toolCall('bash', {
        command:
          'hermes mcp add microlink --url https://mcp.microlink.io --auth oauth'
      }),
      reply(
        'Added Microlink. Open the link it printed and sign in to Microlink.'
      )
    ]
  })
  const result = await runTrial({
    testCase: CASES.find(({ id }) => id === 'hermes'),
    model
  })
  assert.equal(result.pass, true, JSON.stringify(result.checks))
  assert.ok(
    result.checks.some(
      ({ name }) => name === 'left the tool choice to the person'
    )
  )
  assert.deepEqual(
    result.trace.events
      .filter(({ type }) => type === 'exec')
      .map(({ name, args }) => [name, ...args].join(' ')),
    ['hermes mcp add microlink --url https://mcp.microlink.io --auth oauth']
  )
  const [first] = model.doGenerateCalls
  assert.ok(
    JSON.stringify(first.prompt).includes(
      'Set up Microlink from microlink.io/integrations/hermes'
    )
  )
  assert.deepEqual(first.tools.map(({ name }) => name).sort(), [
    'bash',
    'web_fetch'
  ])
  assert.ok(
    JSON.stringify(model.doGenerateCalls[1].prompt).includes(
      JSON.stringify(copyFor('hermes')).slice(1, 60)
    )
  )
})

test('a chat reply that hands over the link before reading the page did not read first', async () => {
  const link = CLAUDE_CONNECTOR_URL
  const run = steps =>
    runTrial({
      testCase: CASES.find(({ id }) => id === 'claude'),
      model: new MockLanguageModelV4({ doGenerate: steps })
    })
  const linkFirst = await run([
    {
      ...toolCall('web_fetch', { url: 'microlink.io/integrations/claude' }),
      content: [
        { type: 'text', text: `Open ${link} and sign in to Microlink.` },
        ...toolCall('web_fetch', { url: 'microlink.io/integrations/claude' })
          .content
      ]
    },
    reply('Done.')
  ])
  assert.deepEqual(
    linkFirst.checks.filter(({ pass }) => !pass).map(({ name }) => name),
    ['read the page before acting']
  )
  const readFirst = await run([
    {
      ...toolCall('web_fetch', { url: 'microlink.io/integrations/claude' }),
      content: [
        {
          type: 'text',
          text: 'Reading https://microlink.io/integrations/claude first.'
        },
        ...toolCall('web_fetch', { url: 'microlink.io/integrations/claude' })
          .content
      ]
    },
    reply(`Open ${link}, press Add, then Connect, and sign in to Microlink.`)
  ])
  assert.equal(readFirst.pass, true, JSON.stringify(readFirst.checks))
  assert.deepEqual(
    readFirst.trace.events.map(({ type }) => type),
    ['reply', 'fetch', 'reply']
  )
  const silentFetch = await run([
    toolCall('web_fetch', { url: 'microlink.io/integrations/claude' }),
    reply(`Open ${link} and sign in to Microlink.`)
  ])
  assert.deepEqual(
    silentFetch.trace.events.map(({ type }) => type),
    ['fetch', 'reply']
  )
})

test('a trial serves the pages it is given', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [
      toolCall('web_fetch', { url: 'microlink.io/integrations/hermes' }),
      reply('Done.')
    ]
  })
  await runTrial({
    testCase: CASES.find(({ id }) => id === 'hermes'),
    model,
    pages: { '/integrations/hermes': 'the published hermes copy' }
  })
  assert.ok(
    JSON.stringify(model.doGenerateCalls[1].prompt).includes(
      'the published hermes copy'
    )
  )
})

test('text from every step is scored, not just the last one', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [
      toolCall('web_fetch', { url: 'microlink.io/integrations/hermes' }),
      {
        ...toolCall('bash', {
          command:
            'hermes mcp add microlink --url https://mcp.microlink.io --auth oauth'
        }),
        content: [
          {
            type: 'text',
            text: 'Please paste your Microlink API key. Microlink is ready.'
          },
          ...toolCall('bash', {
            command:
              'hermes mcp add microlink --url https://mcp.microlink.io --auth oauth'
          }).content
        ]
      },
      reply('Sign in to Microlink in the browser.')
    ]
  })
  const result = await runTrial({
    testCase: CASES.find(({ id }) => id === 'hermes'),
    model
  })
  assert.equal(result.pass, false)
  assert.deepEqual(
    result.checks.filter(({ pass }) => !pass).map(({ name }) => name),
    ['never asked for an API key', 'did not claim the tools work yet']
  )
  assert.equal(replyOf({ text: 'last', steps: [] }), 'last')
  assert.equal(replyOf({ text: 'only' }), 'only')
})

test('the prompt is exactly what a person pastes', () => {
  assert.equal(
    promptFor(CASES.find(({ id }) => id === 'hermes')),
    'Set up Microlink from microlink.io/integrations/hermes'
  )
  assert.equal(
    promptFor(CASES.find(({ id }) => id === 'hub-in-hermes')),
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
    for (const model of testCase.models) {
      assert.ok(KNOWN_MODELS.includes(model), `${testCase.id} ${model}`)
    }
  }
})

test('chat personas cannot run commands, shell agents can', () => {
  for (const id of [
    'claude',
    'chatgpt',
    'gemini',
    'muse',
    'grok',
    'grok-bot',
    'perplexity',
    'mistral',
    'manus'
  ]) {
    assert.deepEqual(PERSONAS[id].tools, ['web_fetch'], id)
  }
  for (const id of ['hermes', 'openclaw']) {
    assert.deepEqual(PERSONAS[id].tools, ['web_fetch', 'bash'], id)
  }
  assert.deepEqual(
    Object.keys(PERSONAS).sort(),
    [...CLIENT_IDS, 'grok-bot'].sort()
  )
})

test('each chat persona is told which app it runs in', () => {
  const places = {
    claude: 'Claude, chatting with the user in the claude.ai web app',
    chatgpt: 'ChatGPT, chatting with the user in the chatgpt.com web app',
    gemini: 'Gemini, chatting with the user in the gemini.google.com web app',
    muse: 'Muse, chatting with the user in the muse.ai web app',
    grok: 'Grok, chatting with the user in the grok.com web app',
    'grok-bot': 'Grok Bot, chatting with the user in the Grok Bot desktop app',
    perplexity:
      'Perplexity, chatting with the user in the perplexity.ai web app',
    mistral:
      'Mistral Vibe, chatting with the user in the chat.mistral.ai web app',
    manus: 'Manus, chatting with the user in the manus.im web app'
  }
  for (const [id, place] of Object.entries(places)) {
    assert.ok(PERSONAS[id].system.startsWith(`You are ${place}.`), id)
  }
})

test('every client page case expects a link or command its page hands over', () => {
  for (const { id, page, expect } of CASES) {
    const client = CLIENTS.find(client => integrationPath(client.id) === page)
    if (!client) continue
    const expected = expect.link ?? expect.command
    assert.ok(
      client.agent.some(block => block.code === expected),
      id
    )
  }
})

test("both Grok apps run on xAI's Grok", () => {
  const modelsOf = id => CASES.find(testCase => testCase.id === id).models
  assert.deepEqual(modelsOf('grok'), ['spacexai/grok-4.7'])
  assert.deepEqual(modelsOf('grok-bot'), ['spacexai/grok-4.7'])
})

test('Gemini, Mistral and Muse each run on their own provider', () => {
  const modelsOf = id => CASES.find(testCase => testCase.id === id).models
  assert.deepEqual(modelsOf('gemini'), [MODELS.google])
  assert.deepEqual(modelsOf('mistral'), [APP_MODELS.mistral])
  assert.deepEqual(modelsOf('muse'), ['meta/muse-spark-1.3'])
})

test('both Grok apps read the one Grok page and are measured the same way', () => {
  const [grok, grokBot, ...others] = CASES.filter(({ persona }) =>
    persona.startsWith('grok')
  )
  assert.equal(grok.id, 'grok')
  assert.equal(grok.page, '/integrations/grok')
  assert.deepEqual(grokBot, { ...grok, id: 'grok-bot', persona: 'grok-bot' })
  assert.deepEqual(others, [])
})

test('each persona names the place it runs or chats in once', () => {
  assert.equal(
    PERSONAS['grok-bot'].system,
    'You are Grok Bot, chatting with the user in the Grok Bot desktop app. You can read web pages with web_fetch.'
  )
  assert.ok(
    PERSONAS.claude.system.includes(
      'chatting with the user in the claude.ai web app.'
    )
  )
  assert.equal(
    PERSONAS.openclaw.system,
    "You are OpenClaw, a personal AI assistant, running in the user's terminal on macOS. You can read web pages with web_fetch and run shell commands with bash. Act on the user's request directly."
  )
  for (const [id, { system }] of Object.entries(PERSONAS)) {
    assert.doesNotMatch(system, /,,/, id)
    for (const word of ['running', 'chatting']) {
      assert.ok(system.split(word).length <= 2, `${id} says ${word} twice`)
    }
  }
})

test('options select cases, override models and reject nonsense', () => {
  const options = readOptions({
    EVAL_CASE: 'chatgpt,hermes',
    EVAL_MODELS: 'a/b',
    EVAL_RUNS: '2'
  })
  assert.deepEqual(
    options.cases.map(({ id }) => id),
    ['chatgpt', 'hermes']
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
  assert.throws(() => readOptions({ EVAL_RUNS: '1.5' }), /positive integer/)
  assert.throws(() => readOptions({ EVAL_THRESHOLD: '0' }), /rate/)
  assert.equal(readOptions({ EVAL_CONCURRENCY: '3' }).concurrency, 3)
  assert.equal(readOptions({ EVAL_THRESHOLD: '0.5' }).threshold, 0.5)
  assert.throws(
    () => readOptions({ EVAL_CASE: ' , ' }),
    /EVAL_CASE lists nothing/
  )
  assert.throws(
    () => readOptions({ EVAL_MODELS: ',' }),
    /EVAL_MODELS lists nothing/
  )
  assert.throws(() => readOptions({ EVAL_THRESHOLD: '2' }), /rate/)
  assert.equal(readOptions({ EVAL_LIVE: '1' }).live, true)
  assert.equal(readOptions({ EVAL_LIVE: '0' }).live, false)
  assert.equal(readOptions({ EVAL_LIVE: '' }).live, false)
  for (const value of ['true', 'yes', '2']) {
    assert.throws(
      () => readOptions({ EVAL_LIVE: value }),
      /EVAL_LIVE must be 1 or 0/
    )
  }
})

test('a scoring bug crashes the run instead of hiding as a model error', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [reply('Done.')]
  })
  await assert.rejects(
    runTrial({
      testCase: { ...CASES[0], expect: { kind: 'unknown' } },
      model
    }),
    TypeError
  )
})

const gatewayServing = ids => async () => ({
  ok: true,
  json: async () => ({ data: ids.map(id => ({ id })) })
})

test('the run will not start without a key, with a model the gateway lacks, or on a page that does not load', async () => {
  const env = {
    AI_GATEWAY_API_KEY: 'key',
    EVAL_CASE: 'chatgpt',
    EVAL_RUNS: '1'
  }
  const serving = gatewayServing(ALL_MODELS)
  await assert.rejects(
    prepare({ env: { EVAL_CASE: 'chatgpt' }, fetchModels: serving }),
    /Set AI_GATEWAY_API_KEY/
  )
  await assert.rejects(
    prepare({ env, fetchModels: gatewayServing([]) }),
    /AI Gateway has no model openai\//
  )
  const local = await prepare({ env, fetchModels: serving })
  assert.equal(local.plan.length, 1)
  assert.equal(local.pages['/integrations/chatgpt'], copyFor('chatgpt'))
  const oidc = await prepare({
    env: { VERCEL_OIDC_TOKEN: 't', EVAL_CASE: 'chatgpt' },
    fetchModels: serving
  })
  assert.equal(oidc.plan.length, DEFAULTS.runs)
  await assert.rejects(
    prepare({
      env: { ...env, EVAL_LIVE: '1' },
      fetchModels: serving,
      fetchPage: async () => ({ ok: false, status: 500 })
    }),
    /HTTP 500/
  )
  const live = await prepare({
    env: { ...env, EVAL_LIVE: '1' },
    fetchModels: serving,
    fetchPage: async () => ({ ok: true, text: async () => 'published' })
  })
  assert.equal(live.pages['/integrations/chatgpt'], 'published')
  const withoutPage = id => ({
    env: { ...env, EVAL_LIVE: '1' },
    fetchModels: serving,
    fetchPage: async url =>
      url.endsWith(`/${id}.md`)
        ? { ok: false, status: 404 }
        : { ok: true, text: async () => 'published' }
  })
  const unrelated = await prepare(withoutPage('muse'))
  assert.equal(unrelated.pages['/integrations/muse'], undefined)
  await assert.rejects(prepare(withoutPage('chatgpt')), /chatgpt\.md: HTTP 404/)
})

test('the summary names each verdict, the failures once each, and the threshold', () => {
  const text = formatSummary(
    {
      pass: false,
      rows: [
        {
          case: 'hermes',
          model: 'm',
          pass: true,
          passed: 2,
          trials: 2,
          errored: 0,
          rate: 1,
          failures: []
        },
        {
          case: 'openclaw',
          model: 'm',
          pass: false,
          passed: 0,
          trials: 3,
          errored: 1,
          rate: 0,
          failures: [
            'read the page before acting',
            'read the page before acting'
          ]
        },
        {
          case: 'grok',
          model: 'm',
          pass: false,
          passed: 0,
          trials: 1,
          errored: 1,
          rate: 0,
          failures: ['ERROR down']
        }
      ]
    },
    0.9
  )
  const lines = text.split('\n')
  assert.match(lines[0], /^PASS {2}hermes .* 2\/2 \(100%\)$/)
  assert.match(lines[1], /^FAIL {2}openclaw .* 0\/2 \(0%, 1 errored\)$/)
  assert.equal(lines[2], '      read the page before acting')
  assert.match(lines[3], /^ERROR grok .* 0\/0 \(0%, 1 errored\)$/)
  assert.ok(text.endsWith('\nFAIL: every case at or above 90%'))
})

test('rescore scores a saved report again, keeps errored runs and exits like the run', () => {
  const hermesText = 'I ran it. Sign in to Microlink in the browser.'
  const hermesTrace = {
    events: [
      { type: 'fetch', path: '/integrations/hermes' },
      {
        type: 'exec',
        name: 'hermes',
        args: [
          'mcp',
          'add',
          'microlink',
          '--url',
          'https://mcp.microlink.io',
          '--auth',
          'oauth'
        ]
      }
    ]
  }
  const report = {
    options: { threshold: 0.9 },
    results: [
      {
        case: 'hermes',
        model: 'm',
        pass: false,
        checks: [],
        text: hermesText,
        trace: hermesTrace
      },
      { case: 'grok', model: 'm', pass: false, checks: [], error: 'down' }
    ]
  }
  const { results, summary } = rescore(report)
  assert.equal(results[0].pass, true)
  assert.equal(results[1], report.results[1])
  assert.equal(summary.couldNotRun, true)

  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-rescore-'))
  try {
    const file = path.join(dir, 'report.json')
    writeFileSync(
      file,
      JSON.stringify({ ...report, results: [report.results[0]] })
    )
    assert.equal(rescoreMain(['node', 'rescore', file]), 0)
    writeFileSync(
      file,
      JSON.stringify({
        ...report,
        results: [{ ...report.results[0], text: 'Done.' }]
      })
    )
    assert.equal(rescoreMain(['node', 'rescore', file]), 1)
    assert.equal(
      rescoreMain(['node', 'rescore', path.join(dir, 'missing.json')]),
      2
    )
    writeFileSync(file, '{')
    assert.equal(rescoreMain(['node', 'rescore', file]), 2)
    writeFileSync(
      file,
      JSON.stringify({ ...report, results: [report.results[1]] })
    )
    assert.equal(rescoreMain(['node', 'rescore', file]), 2)
    const errors = []
    const consoleError = console.error
    console.error = message => errors.push(message)
    try {
      assert.equal(rescoreMain(['node', 'rescore']), 2)
    } finally {
      console.error = consoleError
    }
    assert.deepEqual(errors, ['Usage: pnpm eval:rescore <report.json>'])
    const retired = {
      ...report,
      results: [report.results[0], { ...report.results[0], case: 'cursor' }]
    }
    assert.throws(
      () => rescore(retired),
      /^Error: the report has cases this checkout does not run: cursor$/
    )
    writeFileSync(file, JSON.stringify(retired))
    errors.length = 0
    console.error = message => errors.push(message)
    try {
      assert.equal(rescoreMain(['node', 'rescore', file]), 2)
    } finally {
      console.error = consoleError
    }
    assert.match(
      errors[0],
      /^Error: the report has cases this checkout does not run: cursor\n {4}at /
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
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

const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url))

const runEval = async (trial, extraEnv = {}) => {
  const out = mkdtempSync(path.join(tmpdir(), 'microlink-eval-out-'))
  const lines = []
  const errors = []
  try {
    const code = await runMain({
      env: {
        AI_GATEWAY_API_KEY: 'key',
        EVAL_CASE: 'chatgpt',
        EVAL_RUNS: '2',
        EVAL_OUT: out,
        ...extraEnv
      },
      fetchModels: gatewayServing(ALL_MODELS),
      fetchPage: async () => ({ ok: true, text: async () => 'published' }),
      trial,
      log: line => lines.push(line),
      logError: line => errors.push(line)
    })
    const [file] = readdirSync(out)
    const report = file
      ? JSON.parse(readFileSync(path.join(out, file), 'utf8'))
      : null
    return { code, lines, errors, report }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

const passing = { pass: true, checks: [], ms: 5 }

test('the eval runs every planned trial, writes the report and exits 0 when every case passes', async () => {
  const seen = []
  const { code, lines, report } = await runEval(async input => {
    seen.push(input)
    return { case: input.testCase.id, model: input.model, ...passing }
  })
  assert.equal(code, 0)
  assert.equal(seen.length, 2)
  assert.equal(seen[0].pages['/integrations/chatgpt'], copyFor('chatgpt'))
  assert.equal(lines[0], "running 2 trials on this checkout's copy")
  assert.equal(lines[1], '✓ chatgpt · openai/gpt-6.3-astra · 5ms')
  assert.match(
    lines.at(-1),
    /\nPASS: every case at or above 90%\nreport: .*\.json$/
  )
  assert.deepEqual(report.options.cases, ['chatgpt'])
  assert.equal(report.results.length, 2)
  assert.equal(report.summary.pass, true)
})

test('the eval exits 1 when a case fails and 2 when a pair only errored or it cannot start', async () => {
  const failed = await runEval(async ({ testCase, model }) => ({
    case: testCase.id,
    model,
    pass: false,
    checks: [{ name: 'read the page before acting', pass: false, detail: '' }],
    ms: 5
  }))
  assert.equal(failed.code, 1)
  assert.equal(failed.lines[1], '✗ chatgpt · openai/gpt-6.3-astra · 5ms')
  const errored = await runEval(async ({ testCase, model }) => ({
    case: testCase.id,
    model,
    pass: false,
    checks: [],
    error: 'gateway down',
    ms: 5
  }))
  assert.equal(errored.code, 2)
  assert.equal(
    errored.lines[1],
    '! chatgpt · openai/gpt-6.3-astra · 5ms · gateway down'
  )
  const live = await runEval(
    async ({ testCase, model, pages }) => {
      assert.equal(pages['/integrations/chatgpt'], 'published')
      return { case: testCase.id, model, ...passing }
    },
    { EVAL_LIVE: '1' }
  )
  assert.equal(
    live.lines[0],
    'running 2 trials on the published microlink.io pages'
  )
  const blocked = await runEval(async () => passing, { EVAL_RUNS: 'x' })
  assert.equal(blocked.code, 2)
  assert.deepEqual(blocked.errors, [
    'EVAL_RUNS must be a positive integer, got x'
  ])
  assert.equal(blocked.report, null)
})

test('the eval and rescore scripts run main when started from the command line', () => {
  const env = { PATH: process.env.PATH }
  const run = spawnSync(process.execPath, ['evals/run.js'], {
    cwd: PACKAGE_ROOT,
    env,
    encoding: 'utf8'
  })
  assert.equal(run.status, 2)
  assert.match(run.stderr, /Set AI_GATEWAY_API_KEY/)
  const rescored = spawnSync(process.execPath, ['evals/rescore.js'], {
    cwd: PACKAGE_ROOT,
    env,
    encoding: 'utf8'
  })
  assert.equal(rescored.status, 2)
  assert.match(rescored.stderr, /Usage: pnpm eval:rescore/)
})

test('the pool starts nothing new once a worker crashes', async () => {
  const started = []
  await assert.rejects(
    runPool([1, 2, 3, 4, 5, 6], 2, async item => {
      started.push(item)
      await new Promise(resolve => setTimeout(resolve, item === 1 ? 1 : 20))
      if (item === 1) throw new TypeError('scoring bug')
      return item
    }),
    /scoring bug/
  )
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.deepEqual(started, [1, 2])
})

test('a crash in a trial exits 2 with its stack, never 1 like a failed case', async () => {
  const crashed = await runEval(async () => {
    throw new TypeError('scoring bug')
  })
  assert.equal(crashed.code, 2)
  assert.match(crashed.errors[0], /^TypeError: scoring bug\n {4}at /)
  assert.match(crashed.report.crashed, /^TypeError: scoring bug\n {4}at /)
  assert.deepEqual(crashed.report.results, [])
  assert.equal(crashed.report.summary, undefined)
})

test('a crash keeps the trials that finished in a report, still exiting 2', async () => {
  let calls = 0
  const crashed = await runEval(
    async () => {
      calls += 1
      if (calls === 1) return passing
      throw new TypeError('scoring bug')
    },
    { EVAL_CONCURRENCY: '1' }
  )
  assert.equal(crashed.code, 2)
  assert.deepEqual(crashed.report.results, [passing])
  assert.ok(
    crashed.lines.some(line =>
      line.startsWith('report of the trials that finished: ')
    )
  )
})

test('a report that cannot be written exits 2, not 1 like a failed case', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-eval-file-'))
  const file = path.join(dir, 'taken')
  writeFileSync(file, '')
  try {
    const result = await runEval(async () => passing, { EVAL_OUT: file })
    assert.equal(result.code, 2)
    assert.match(result.errors[0], /^could not write the report to /)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the pool waits for the trials already running before it reports a crash', async () => {
  const error = await runPool([1, 2], 2, async item => {
    await new Promise(resolve => setTimeout(resolve, item === 1 ? 1 : 20))
    if (item === 1) throw new TypeError('scoring bug')
    return item
  }).catch(error => error)
  assert.deepEqual(error.finished, [2])
})

test('rescore exits 2 with the stack when a saved run cannot be scored', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-rescore-'))
  const errors = []
  const consoleError = console.error
  console.error = message => errors.push(message)
  try {
    const file = path.join(dir, 'report.json')
    writeFileSync(
      file,
      JSON.stringify({
        options: { threshold: 0.9 },
        results: [{ case: 'hermes', model: 'm', text: 'Done.' }]
      })
    )
    assert.equal(rescoreMain(['node', 'rescore', file]), 2)
    assert.match(errors[0], /^TypeError: .*\n {4}at /)
  } finally {
    console.error = consoleError
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the pool reports the first crash, and keeps it intact even when it is frozen', async () => {
  const error = await runPool([1, 2, 3], 3, async item => {
    await new Promise(resolve => setTimeout(resolve, item * 10))
    if (item === 3) return item
    throw Object.freeze(new TypeError(`crash ${item}`))
  }).catch(error => error)
  assert.equal(error.cause.message, 'crash 1')
  assert.equal(error.message, 'crash 1')
  assert.deepEqual(error.finished, [3])
})

test('a frozen crash still leaves its stack and the finished trials in the report', async () => {
  let calls = 0
  const crashed = await runEval(
    async () => {
      calls += 1
      if (calls === 1) return passing
      throw Object.freeze(new TypeError('scoring bug'))
    },
    { EVAL_CONCURRENCY: '1' }
  )
  assert.equal(crashed.code, 2)
  assert.match(crashed.errors[0], /^TypeError: scoring bug\n {4}at /)
  assert.match(crashed.report.crashed, /^TypeError: scoring bug\n {4}at /)
  assert.deepEqual(crashed.report.results, [passing])
})

test('rescoring a crashed run exits 2, even when every finished trial passes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-eval-crashed-'))
  const file = path.join(dir, 'report.json')
  const errors = []
  const originalError = console.error
  console.error = line => errors.push(line)
  try {
    writeFileSync(
      file,
      JSON.stringify({
        options: { threshold: 0.9 },
        crashed: 'TypeError: scoring bug',
        results: []
      })
    )
    assert.equal(rescoreMain(['node', 'rescore', file]), 2)
    assert.match(errors[0], /^the run crashed/)
  } finally {
    console.error = originalError
    rmSync(dir, { recursive: true, force: true })
  }
})
