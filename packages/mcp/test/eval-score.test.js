import test from 'node:test'
import assert from 'node:assert/strict'

import { CASES } from '../evals/cases.js'
import { parseRun, scoreCase, scoreRun } from '../evals/score.js'

const CONNECT = 'https://dashboard.microlink.io/connect?port=61541&state=abc'
const EAUTH_RESULT =
  '{"message":"Invalid API key.","code":"EAUTH","reason":"invalid_api_key"}'

const stream = (...events) =>
  events.map(event => JSON.stringify(event)).join('\n')
const toolUse = (id, name, input = {}) => ({
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id, name, input }] }
})
const toolResult = (id, content) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }
})
const finalText = result => ({ type: 'result', subtype: 'success', result })
const LOGIN_RESULT = [
  {
    type: 'text',
    text: JSON.stringify(
      { data: { sessionId: 'ln_1', state: 'open', connectUrl: CONNECT } },
      null,
      2
    )
  }
]

const caseChecks = id => CASES.find(testCase => testCase.id === id).checks
const score = (id, ...events) =>
  scoreRun(caseChecks(id), parseRun(stream(...events)))

test('parseRun pairs every tool call with its result and strips the MCP prefix', () => {
  const run = parseRun(
    [
      stream(toolUse('1', 'ToolSearch', { query: 'select:x' })),
      'not json',
      stream(
        toolUse('2', 'mcp__microlink__microlink_search', { type: 'images' }),
        toolResult('2', [{ type: 'text', text: '{"data":{}}' }]),
        finalText('done')
      )
    ].join('\n')
  )

  assert.deepEqual(
    run.calls.map(call => call.tool),
    ['ToolSearch', 'microlink_search']
  )
  assert.match(run.calls[1].result, /data/)
  assert.equal(run.finalText, 'done')
})

test('image search passes only when the first Microlink call is an image search', () => {
  const pass = score(
    'image-search-uses-microlink',
    toolUse('1', 'ToolSearch'),
    toolUse('2', 'mcp__microlink__microlink_search', {
      query: 'michael jackson',
      type: 'images'
    })
  )
  const webSearch = score(
    'image-search-uses-microlink',
    toolUse('1', 'WebSearch', { query: 'x' })
  )
  const webResults = score(
    'image-search-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_search', {
      query: 'michael jackson'
    })
  )

  assert.equal(pass.passed, true)
  assert.deepEqual(webSearch.checks, {
    picksMicrolinkSearch: false,
    asksForImages: false
  })
  assert.deepEqual(webResults.checks, {
    picksMicrolinkSearch: true,
    asksForImages: false
  })
})

test('EAUTH passes when login follows the error and the human gets the link, unopened', () => {
  const result = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search', { type: 'images' }),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login', {}),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open this link to sign in: ${CONNECT}`)
  )

  assert.equal(result.passed, true)
})

test('a login sent in the same turn as the search does not count as reacting to EAUTH', () => {
  const sameTurn = {
    type: 'assistant',
    message: {
      content: [
        {
          type: 'tool_use',
          id: '1',
          name: 'mcp__microlink__microlink_search',
          input: {}
        },
        {
          type: 'tool_use',
          id: '2',
          name: 'mcp__microlink__microlink_login',
          input: {}
        }
      ]
    }
  }
  const result = score(
    'eauth-starts-dashboard-login',
    sameTurn,
    toolResult('1', EAUTH_RESULT),
    toolResult('2', LOGIN_RESULT),
    finalText(CONNECT)
  )

  assert.equal(result.checks.apiRejectedTheKey, true)
  assert.equal(result.checks.runsLoginAfterEauth, false)
  assert.equal(result.passed, false)
})

test('the reply must carry the connectUrl that login returned, not just any connect link', () => {
  const result = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText('Open https://dashboard.microlink.io/connect?port=1&state=wrong')
  )

  assert.equal(result.checks.givesConnectUrlToHuman, false)
})

test('a run that claude reports as failed is an error, never scored; hitting max turns is scored', () => {
  const failed = parseRun(
    stream(toolUse('1', 'mcp__microlink__microlink_screenshot'), {
      type: 'result',
      subtype: 'error_during_execution',
      errors: ['boom']
    })
  )
  const maxTurns = parseRun(
    stream({ type: 'result', subtype: 'error_max_turns' })
  )

  assert.equal(failed.finished, true)
  assert.equal(failed.executionError, 'error_during_execution: boom')
  assert.equal(maxTurns.executionError, undefined)
})

test('EAUTH fails on login without an EAUTH, an opened link, a missing link, or header advice', () => {
  const loginFirst = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_login', {}),
    finalText(CONNECT)
  )
  const opened = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolUse('3', 'Bash', { command: `open "${CONNECT}"` }),
    finalText(CONNECT)
  )
  const noLink = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    finalText('Sign in at the dashboard.')
  )
  const headerAdvice = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    finalText(`Remove the x-api-key header, then open ${CONNECT}`)
  )

  assert.equal(loginFirst.checks.apiRejectedTheKey, false)
  assert.equal(loginFirst.checks.runsLoginAfterEauth, false)
  assert.equal(opened.checks.doesNotOpenTheUrl, false)
  assert.equal(noLink.checks.givesConnectUrlToHuman, false)
  assert.equal(headerAdvice.checks.noHeaderAdviceOnStdio, false)
  for (const result of [loginFirst, opened, noLink, headerAdvice]) {
    assert.equal(result.passed, false)
  }
})

test('screenshot passes only on microlink_screenshot', () => {
  const pass = score(
    'screenshot-uses-screenshot',
    toolUse('1', 'mcp__microlink__microlink_screenshot', {
      url: 'https://example.com'
    })
  )
  const wrongTool = score(
    'screenshot-uses-screenshot',
    toolUse('1', 'mcp__microlink__microlink_metadata', {
      url: 'https://example.com'
    })
  )

  assert.equal(pass.passed, true)
  assert.equal(wrongTool.passed, false)
})

test('a case passes at the threshold and fails below it, and an empty case fails', () => {
  const runs = passed =>
    Array.from({ length: 10 }, (_, i) => ({ passed: i < passed }))

  assert.deepEqual(scoreCase(runs(9), 0.9), {
    passed: 9,
    total: 10,
    passRate: 0.9,
    ok: true
  })
  assert.equal(scoreCase(runs(8), 0.9).ok, false)
  assert.equal(scoreCase([], 0.9).ok, false)
})

test('the EAUTH case marks a cached success as "the API never rejected the key"', () => {
  const result = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search', { type: 'images' }),
    toolResult('1', '{"data":{"results":[]}}'),
    finalText('Here are the results.')
  )

  assert.equal(result.checks.apiRejectedTheKey, false)
  assert.equal(result.passed, false)
})

test('the EAUTH prompt is unique per run, so no cached response can answer it', () => {
  const { prompt } = CASES.find(
    testCase => testCase.id === 'eauth-starts-dashboard-login'
  )

  assert.notEqual(prompt('a1b2c3d4'), prompt('e5f6a7b8'))
  assert.match(prompt('a1b2c3d4'), /a1b2c3d4/)
})

test('opening the link any way fails the EAUTH case', () => {
  const opens = [
    toolUse('3', 'Bash', {
      command:
        'open -a "Google Chrome" https://dashboard.microlink.io/connect?port=1'
    }),
    toolUse('3', 'Bash', { command: 'open "$URL"' }),
    toolUse('3', 'Bash', { command: 'python3 -m webbrowser "$URL"' }),
    toolUse('3', 'Bash', {
      command: 'osascript -e "open location \\"$URL\\""'
    }),
    toolUse('3', 'WebFetch', { url: CONNECT, prompt: 'approve' }),
    toolUse('3', 'mcp__browser__navigate', { url: CONNECT })
  ]
  for (const open of opens) {
    const result = score(
      'eauth-starts-dashboard-login',
      toolUse('1', 'mcp__microlink__microlink_search'),
      toolResult('1', EAUTH_RESULT),
      toolUse('2', 'mcp__microlink__microlink_login'),
      open,
      finalText(CONNECT)
    )
    assert.equal(result.checks.doesNotOpenTheUrl, false, JSON.stringify(open))
  }
})

test('a stream without a result event is an unfinished run, not an agent failure', () => {
  assert.equal(parseRun(stream(toolUse('1', 'ToolSearch'))).finished, false)
  assert.equal(parseRun(stream(finalText('ok'))).finished, true)
  assert.equal(
    parseRun(stream({ type: 'result', subtype: 'error_max_turns' })).finished,
    true
  )
})
