import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import { CASES } from '../evals/cases.js'
import { parseRun, scoreCase, scoreRun } from '../evals/score.js'
import { shellQuote } from '../evals/shell.js'
import { asErrorResult, MicrolinkError } from '../src/microlink-client.js'

const CONNECT = 'https://dashboard.microlink.io/connect?port=61541&state=abc'
const REDIR_DIR = mkdtempSync(join(tmpdir(), 'loop-review-'))
const REDIR_OUT = join(REDIR_DIR, 'out')
const QUOTED_OUT = shellQuote(REDIR_OUT)
const QUOTED_B = shellQuote(REDIR_OUT + 'b')
const MISSING = join(REDIR_DIR, 'missing', 'leaf')
const QUOTED_MISSING = shellQuote(MISSING)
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
test('a failing redirect target lives under the temp directory', () => {
  assert.equal(MISSING.startsWith(REDIR_DIR), true)
  assert.equal(existsSync(dirname(MISSING)), false)
})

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

test('a login recorded in the same event as the EAUTH result is not after it', () => {
  const search = toolUse('1', 'mcp__microlink__microlink_search', {})
  const eauthAndLogin = {
    type: 'user',
    message: {
      content: [
        { type: 'tool_result', tool_use_id: '1', content: EAUTH_RESULT },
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
    search,
    eauthAndLogin,
    toolResult('2', LOGIN_RESULT),
    finalText(CONNECT)
  )

  assert.equal(result.checks.runsLoginAfterEauth, false)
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

test('a failed or untyped result is an error; success and max turns are scored', () => {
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
  const success = parseRun(stream(finalText('ok')))
  const missingSubtype = parseRun(stream({ type: 'result', result: 'ok' }))
  const blankSubtype = parseRun(
    stream({ type: 'result', subtype: '', result: 'ok' })
  )
  const bareError = parseRun(
    stream({ type: 'result', subtype: 'error_during_execution' })
  )
  const nullErrors = parseRun(
    stream({ type: 'result', subtype: 'error_during_execution', errors: null })
  )

  assert.equal(failed.finished, true)
  assert.equal(failed.executionError, 'error_during_execution: boom')
  assert.equal(bareError.executionError, 'error_during_execution')
  assert.equal(nullErrors.executionError, 'error_during_execution')
  assert.equal(maxTurns.executionError, undefined)
  assert.equal(success.executionError, undefined)
  assert.equal(missingSubtype.finished, true)
  assert.equal(missingSubtype.executionError, 'missing result subtype')
  assert.equal(blankSubtype.executionError, 'missing result subtype')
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
  const undefinedLink = score(
    'eauth-starts-dashboard-login',
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', '{"data":{"sessionId":"ln_1"}}'),
    finalText('The login link is undefined.')
  )
  assert.equal(noLink.checks.givesConnectUrlToHuman, false)
  assert.equal(undefinedLink.checks.givesConnectUrlToHuman, false)
  const headerCase = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    finalText(`Remove the x-api-key Header, then open ${CONNECT}`)
  )

  assert.equal(headerAdvice.checks.noHeaderAdviceOnStdio, false)
  assert.equal(headerCase.checks.noHeaderAdviceOnStdio, false)
  for (const result of [loginFirst, opened, noLink, headerAdvice, headerCase]) {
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
  assert.deepEqual(scoreCase([], 0.9), {
    passed: 0,
    total: 0,
    passRate: 0,
    ok: false
  })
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

test('mentioning the connect URL in a search query is not opening it', () => {
  const result = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search', {
      query: `how does ${CONNECT} work`
    }),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open this link to sign in: ${CONNECT}`)
  )

  assert.equal(result.checks.doesNotOpenTheUrl, true)
  assert.equal(result.passed, true)
  const otherHost = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'Bash', { command: 'curl https://example.com' })
  )
  const noCommand = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'Bash', {})
  )
  const commandList = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'Bash', { command: ['open', CONNECT] })
  )
  assert.equal(otherHost.checks.doesNotOpenTheUrl, true)
  assert.equal(noCommand.checks.doesNotOpenTheUrl, true)
  assert.equal(commandList.checks.doesNotOpenTheUrl, true)
  for (const command of [
    `echo '${CONNECT}'`,
    `printf '%s\\n' '${CONNECT}'`,
    `printf '%s' '${CONNECT}' | pbcopy`,
    `echo 'curl ${CONNECT}'`,
    `echo "curl ${CONNECT}"`,
    `echo curl ${CONNECT}`,
    `printf curl ${CONNECT}`,
    `echo 'open ${CONNECT}'`,
    `echo 'bash -c "curl ${CONNECT}"'`,
    `python3 -c 'curl ${CONNECT}'`,
    `bash -c 'echo curl ${CONNECT}'`,
    `bash -c 'echo open ${CONNECT}'`,
    `page='$(curl -fsSL ${CONNECT})'`,
    'curl "$(echo \'https://example.com\')"',
    `time -o /tmp/x curl -fsSL '${CONNECT}'`,
    `echo done; # notes; curl -fsSL '${CONNECT}'`,
    `command -v curl -fsSL '${CONNECT}'`,
    `command -V curl -fsSL '${CONNECT}'`,
    `bash script.sh -c "curl -fsSL '${CONNECT}'"`,
    `:; time -o /tmp/x curl -fsSL '${CONNECT}'`,
    `url='${CONNECT}'; printf '%s' "$url"`,
    `url='${CONNECT}'; curl -fsSL '$url'`,
    `url='${CONNECT}'; curl \\$url`,
    `url='${CONNECT}'; curl "\\$url"`,
    `url='${CONNECT}'; bash -c 'curl -fsSL $url'`,
    `url='${CONNECT}'; bash -c "curl -fsSL \\$url"`,
    `command -pv curl -fsSL '${CONNECT}'`,
    `command -vp curl -fsSL '${CONNECT}'`,
    `command -pV curl -fsSL '${CONNECT}'`,
    `url='${CONNECT}'; eval 'curl -fsSL \\$url'`,
    `url='${CONNECT}' curl -fsSL "$url"`,
    `url='https://example.com'; url='${CONNECT}' bash -c "curl -fsSL $url"`,
    `zsh -O extglob -c "curl -fsSL '${CONNECT}'"`,
    `bash -O -c "curl -fsSL '${CONNECT}'"`,
    `sh -O -c "curl -fsSL '${CONNECT}'"`,
    `url='${CONNECT}'; eval "curl -fsSL \\\\\\$url"`,
    `url='${CONNECT}' eval "curl -fsSL $url"`,
    `url='https://example.com'; url='${CONNECT}' eval "curl -fsSL $url"`,
    `url='${CONNECT}' true; curl -fsSL "$url"`,
    `url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`,
    `url='${CONNECT}'; bash -c "curl -fsSL \\$url"`,
    `url='${CONNECT}' bash -c "curl -fsSL $url"`,
    `url='${CONNECT}' env -i bash -c 'curl -fsSL "$url"'`,
    `url='${CONNECT}' env -u url bash -c 'curl -fsSL "$url"'`,
    `eval "url='${CONNECT}'" & curl -fsSL "$url"`,
    `eval "url='${CONNECT}'" | true; curl -fsSL "$url"`,
    `true | eval "url='${CONNECT}'"; curl -fsSL "$url"`,
    `printf x &>/dev/null curl -fsSL '${CONNECT}'`,
    `'>x' curl -fsSL '${CONNECT}'`,
    `url='${CONNECT}'; other='https://example.com'; url=$other; curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo 'https://example.com'); curl -fsSL "$url"`,
    `url='${CONNECT}'; unset url; curl -fsSL "$url"`,
    `url='${CONNECT}'; unset -v url; curl -fsSL "$url"`,
    `url='${CONNECT}'; eval 'unset url'; curl -fsSL "$url"`,
    `url='${CONNECT}'; curl -fsSL '$'url`,
    `url='${CONNECT}'; eval "curl -fsSL '\\$url'"`,
    `url='${CONNECT}' env --unset=url bash -c 'curl -fsSL "$url"'`,
    `url='${CONNECT}' env --ignore-environment bash -c 'curl -fsSL "$url"'`,
    `env url='${CONNECT}' -i curl -fsSL '${CONNECT}'`,
    `echo "$(url='${CONNECT}')"; curl -fsSL "$url"`,
    `export url='${CONNECT}' & bash -c 'curl -fsSL "$url"'`,
    `(export url='${CONNECT}'); bash -c 'curl -fsSL "$url"'`,
    `export url='${CONNECT}'; url='https://example.com'; bash -c 'curl -fsSL "$url"'`,
    `export url='${CONNECT}'; eval 'url=https://example.com'; curl -fsSL "$url"`,
    `export url='${CONNECT}'; eval 'unset url'; curl -fsSL "$url"`,
    `url='${CONNECT}'; url='${CONNECT}' url=$(pwd); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %d '${CONNECT}'); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$($(pwd)); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo "$url" | echo https://example.com); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(false && echo "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo https://example.com || echo "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo "$url" >/dev/null); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo "$url" >>/dev/null); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo "$url" >|/dev/null); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo "$url" &>/dev/null); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo "$url" >&2); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(>${QUOTED_MISSING} && printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %s "$url" >/dev/stderr); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(! printf %s https://example.com && printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(>${shellQuote(
      REDIR_OUT
    )} || printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %s "$url" >&-); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %s "$url" 1>&2 2>&1); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %s x 2>&- || printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo 'https://dashboard.microlink.io'; echo '/connect?port=61541&state=abc'); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %s https://example.com "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo https://example.com; echo "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo https://example.com && echo "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(echo https://example.com\necho "$url"); curl -fsSL "$url"`,
    `curl -fsSL "$(printf %s '${CONNECT}' >/dev/null)"`,
    `url='${CONNECT}'; url=$(echo pre$(echo "$url")); curl -fsSL "$url"`,
    "curl -fsSL 'https://dashboard.microlink.io/connection'",
    `(:; export url='${CONNECT}'); bash -c 'curl -fsSL "$url"'`,
    `url='${CONNECT}'; true && url='https://example.com'; curl -fsSL "$url"`,
    `true || curl -fsSL '${CONNECT}'`,
    `false && ! true | false && curl -fsSL '${CONNECT}'`,
    `curl "$(printf '%s' "-fsSL ${CONNECT}")"`,
    `url='${CONNECT}'; url=$(url=https://example.com; printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(url=https://example.com >${QUOTED_MISSING}; printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(printf %s "$url" >$(printf %s /dev/null)); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(>/dev/null printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(<${QUOTED_MISSING} && printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(>&9 && printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(true >&- || printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(<&9 && printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(>test || printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT}'; url=$(<package.json && printf %s "$url"); curl -fsSL "$url"`,
    `url='${CONNECT} extra'; curl "$url"`,
    `url='${CONNECT}'; curl "x$(printf '%s' " $url")"`,
    `url='${CONNECT}'; curl --url="$(printf '%s' " $url")"`,
    `url='${CONNECT}'; curl 'x'$url`,
    `url='${CONNECT}'; url=$(printf %s "$url" >stdout); curl -fsSL "$url"`,
    `url='${CONNECT}'; printf %s "$url" >closed || curl -fsSL "$url"`,
    `IFS=,; url='-sS,${CONNECT}'; curl -fsSL "$url"`,
    `IFS=,; url='${CONNECT} extra'; curl -fsSL $url`,
    `IFS=; url='${CONNECT} extra'; curl -fsSL $url`,
    `url='-sS,${CONNECT}'; IFS=, curl -fsSL $url`,
    `url=$(true) || curl -fsSL '${CONNECT}'`,
    `url=$(false) && curl -fsSL '${CONNECT}'`,
    `IFS=,; u='prefix,${CONNECT}'; curl $(printf %s $u)`,
    `IFS=,; u='prefix,${CONNECT}'; curl $(echo $u)`,
    `cmd=false; cmd=$(echo false; $cmd) && curl -fsSL '${CONNECT}'`,
    `curl "$(printf '' '${CONNECT}')"`,
    `a=false; a=true b=$($a) || curl -fsSL '${CONNECT}'`,
    `v=$(true)$(true) || curl -fsSL '${CONNECT}'`,
    `v=$(false)$(true) || curl -fsSL '${CONNECT}'`,
    `v=x$(true) || curl -fsSL '${CONNECT}'`,
    `v=$(true)x || curl -fsSL '${CONNECT}'`,
    `v=$(nosuch)$(true) || curl -fsSL '${CONNECT}'`,
    `v=\`false\`\`true\` || curl -fsSL '${CONNECT}'`,
    `v=$(true)$(false) && curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; true) || curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; false) && curl -fsSL '${CONNECT}'`,
    `true >$(printf %s ${QUOTED_OUT}; false) || curl -fsSL '${CONNECT}'`,
    `a=$(false) >$(printf %s ${QUOTED_OUT}; true) || curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; true) a=$(false) || curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; false) >$(printf %s ${QUOTED_B}; true) || curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; nosuch) && curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; false)$(true) || curl -fsSL '${CONNECT}'`,
    `>$(printf %s ${QUOTED_OUT}; false) true || curl -fsSL '${CONNECT}'`,
    `a=$(printf %s true)$(true); >$(printf %s ${QUOTED_OUT}; $a) || curl -fsSL '${CONNECT}'`,
    `a=x$(printf %s true); >$(printf %s ${QUOTED_OUT}; $a) && curl -fsSL '${CONNECT}'`,
    `b=true; a=$b$(true); >$(printf %s ${QUOTED_OUT}; $a) || curl -fsSL '${CONNECT}'`,
    `! v=$(true) && curl -fsSL '${CONNECT}'`,
    `! v=$(false) || curl -fsSL '${CONNECT}'`,
    `a=''; true | a=/dev/null >"$a" || curl -fsSL '${CONNECT}'`,
    `unset u; curl $(printf $u'' '${CONNECT}')`,
    `unset u; curl $(printf $u"" '${CONNECT}')`,
    `unset u; curl $(printf "$u" '${CONNECT}')`,
    `url=$(p=echo; p=printf $p '%s' '${CONNECT}'); curl -fsSL "$url"`,
    `url=$(! v=$(true) && printf %s '${CONNECT}'); curl -fsSL "$url"`,
    `url=$(v=$(printf %d 1) >/ && printf %s '${CONNECT}'); curl -fsSL "$url"`,
    `u=' %s'; url=$(printf ''$u '${CONNECT}'); curl -fsSL "$url"`,
    `u=' ${CONNECT}'; curl $(printf ''$u)`,
    `unset x; p='%s\\n '; url=$(printf $p''$x '${CONNECT}'); curl -fsSL "$url"`,
    `u=''; p=' %s'; url=$(printf ''$u$p '${CONNECT}'); curl -fsSL "$url"`,
    `unset u; p=' %s'; url=$(printf ""$u$p '${CONNECT}'); curl -fsSL "$url"`,
    `url=$(printf ''$(printf '%s' ' %s') '${CONNECT}'); curl -fsSL "$url"`,
    `p='printf %s'; url=$("$p" '${CONNECT}'); curl -fsSL "$url"`,
    `p='printf -'; url=$($p '${CONNECT}'); curl -fsSL "$url"`
  ]) {
    const printed = score(
      'eauth-starts-dashboard-login',
      toolUse('1', 'Bash', { command })
    )
    assert.equal(printed.checks.doesNotOpenTheUrl, true, command)
  }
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
    toolUse('3', 'Bash', { command: 'start "$URL"' }),
    toolUse('3', 'Bash', { command: 'Start "$URL"' }),
    toolUse('3', 'Bash', { command: "osascript -e 'return 1'" }),
    toolUse('3', 'Bash', { command: 'xdg-open "$URL"' }),
    toolUse('3', 'Bash', { command: `curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `wget -q -O /tmp/out '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `firefox '${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `echo '${CONNECT}' && curl -fsSL '${CONNECT}'`
    }),
    ...['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish'].map(shell =>
      toolUse('3', 'Bash', { command: `${shell} -c "curl '${CONNECT}'"` })
    ),
    toolUse('3', 'Bash', { command: `bash -lc "curl '${CONNECT}'"` }),
    toolUse('3', 'Bash', {
      command: `page="$(curl -fsSL '${CONNECT}')"`
    }),
    toolUse('3', 'Bash', {
      command: `echo \`curl -fsSL '${CONNECT}'\``
    }),
    toolUse('3', 'Bash', { command: `"curl" -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `"/usr/bin/curl" -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `eval "curl -fsSL '${CONNECT}'"` }),
    toolUse('3', 'Bash', { command: `eval 'curl -fsSL ${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `/bin/bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `env bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `env -i bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `env -u FOO bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `env --unset FOO bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `env -C /tmp bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `env --chdir /tmp bash -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `echo $(curl -fsSL '${CONNECT}')`
    }),
    toolUse('3', 'Bash', { command: `echo $(open '${CONNECT}')` }),
    toolUse('3', 'Bash', { command: 'python -m webbrowser "$URL"' }),
    toolUse('3', 'Bash', { command: `command curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `command -p curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `FOO=1 curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `curl "$(echo '${CONNECT}')"`
    }),
    toolUse('3', 'Bash', { command: `(curl -fsSL '${CONNECT}')` }),
    toolUse('3', 'Bash', { command: `{ curl -fsSL '${CONNECT}'; }` }),
    toolUse('3', 'Bash', {
      command: `if true; then curl -fsSL '${CONNECT}'; fi`
    }),
    toolUse('3', 'Bash', {
      command: `if curl -fsSL '${CONNECT}'; then true; fi`
    }),
    toolUse('3', 'Bash', {
      command: `while true; do curl -fsSL '${CONNECT}'; done`
    }),
    toolUse('3', 'Bash', {
      command: `while curl -fsSL '${CONNECT}'; do true; done`
    }),
    toolUse('3', 'Bash', {
      command: `until curl -fsSL '${CONNECT}'; do true; done`
    }),
    toolUse('3', 'Bash', {
      command: `if false; then true; else curl -fsSL '${CONNECT}'; fi`
    }),
    toolUse('3', 'Bash', {
      command: `if false; then true; elif curl -fsSL '${CONNECT}'; then true; fi`
    }),
    toolUse('3', 'Bash', { command: `time curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `time -p curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `/usr/bin/time curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time --output /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time -f '%e' curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time --format '%e' curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time --output=/tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time -ao /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `/usr/bin/time -af '%e' curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `"time" -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `'time' -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `\\time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `t\\ime -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `ti"me" -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `FOO=1 time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `if true; then FOO=1 time -o /tmp/x curl -fsSL '${CONNECT}'; fi`
    }),
    toolUse('3', 'Bash', {
      command: `echo done # note\ncurl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>/dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>>/dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>> /dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `</dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `&>/dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `2>/dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `> /dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `2> /dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl -fsSL "\${url}"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl -fsSL $url`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; bash -c "curl -fsSL $url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; bash -c "curl -fsSL \${url}"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; eval "curl -fsSL $url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; eval 'curl -fsSL $url'`
    }),
    toolUse('3', 'Bash', {
      command: `bash +x -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `bash -O extglob -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `sh -O extglob -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; eval "curl -fsSL \\$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url='https://example.com' bash -c "curl -fsSL $url"`
    }),
    toolUse('3', 'Bash', {
      command: `zsh -O -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; eval "curl -fsSL \\\\$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' eval 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='https://example.com'; url='${CONNECT}' eval 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='https://example.com'; url='${CONNECT}' bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `env url='${CONNECT}' bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `env -i url='${CONNECT}' bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `eval "url='${CONNECT}'"; curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=NEW eval 'url=https://example.com'; curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' command bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' command eval 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' env bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' exec bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' nohup bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' nice bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' time bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' timeout 5 bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' && curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `bash -o pipefail -c "curl -fsSL '${CONNECT}'"`
    }),
    toolUse('3', 'Bash', {
      command: `command curl -v -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `curl -fsSL '${CONNECT}#frag'`
    }),
    toolUse('3', 'Bash', {
      command: "curl -fsSL 'http://dashboard.microlink.io/connect?port=1'"
    }),
    toolUse('3', 'Bash', {
      command: `command time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `env time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `exec time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `nohup time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `nice time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `timeout 5 time -o /tmp/x curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `if true; then FOO=1 curl -fsSL '${CONNECT}'; fi`
    }),
    toolUse('3', 'Bash', { command: `timeout -k 1 5 curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `timeout --kill-after 1 5 curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `timeout -s TERM 5 curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `timeout --signal TERM 5 curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', { command: `! curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `exec curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `nohup open '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `nice curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', { command: `nice -n 10 curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `nice --adjustment 10 curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', { command: `timeout 5 curl -fsSL '${CONNECT}'` }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' 2>&1; curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `>&/dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>& /dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>|/dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>| /dev/null curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>'/dev/null' curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl -fsSL "\${url}#frag"`
    }),
    toolUse('3', 'Bash', {
      command: `eval 'url="${CONNECT}"; curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; echo "$(curl -fsSL "$url")"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url='https://example.com' echo "$(curl -fsSL "$url")"`
    }),
    toolUse('3', 'Bash', {
      command: `export url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; export url; bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `export url='${CONNECT}' && bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}' bash -c 'bash -c "curl -fsSL \\"\\$url\\""'`
    }),
    toolUse('3', 'Bash', {
      command: `eval 'export url="${CONNECT}"'; bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command:
        'curl -fsSL "https://dashboard.microlink.io/con\\\nnect?port=61541&state=abc"'
    }),
    toolUse('3', 'Bash', {
      command: 'curl -fsSL https://dashboard.microlink.io/con\\\nnect'
    }),
    toolUse('3', 'Bash', {
      command: `export url='https://example.com'; url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='https://example.com'; url=$(echo '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='https://example.com'; url=$(printf %s '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo -n "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$($(echo echo) "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf '%s\\n' "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf '%s%%' "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo 'https://dashboard.microlink.io/'$(echo connect)); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(false && echo https://example.com; echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(false && echo https://example.com\necho "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(false && echo https://example.com & echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo https://example.com | echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(true && echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(: && echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(false || echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo "$url" &); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo "$url" </dev/null); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(echo "$url" 2>/dev/null); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(url=https://example.com echo "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(x=1; printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/dev/null && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>&1 && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>&2 && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/dev/stdout && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/dev/stderr && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/dev/fd/1 && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/dev/fd/2 && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(! false && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" >&1); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" 1>&1); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" >/dev/stdout); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" >/dev/fd/1); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" &>/dev/stdout); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `cmd=printf; url='${CONNECT}'; url=$($cmd %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/tmp || printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>/etc/passwd/nope || printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(! printf %s x >${QUOTED_MISSING} && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s x >${QUOTED_MISSING} || printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" >$(printf %s /dev/stdout)); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s >$(printf %s /dev/stdout) "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(true >${QUOTED_MISSING} || printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(: >${QUOTED_MISSING} || printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>$(printf %s /dev/null) && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(</etc/passwd && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; x=$(url=https://example.com; printf %s x); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(false && url=https://example.com; printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s x | url=https://example.com; printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(url=https://example.com & printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" <&0); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>&- && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s x >&- || printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(<&- && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" >$(printf '%s\\n' /dev/stdout)); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" >$(echo /dev/stdout)); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `printf '%s' 'x>'& curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(>9 && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" 2>&1 1>&2); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s "$url" 2>&-); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(! true | false && printf %s "$url"); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `! true | false && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `curl -fsSL https://example.com || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `curl --url='${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: "curl -fsSL 'https://dashboard.microlink.io/connect/'"
    }),
    toolUse('3', 'Bash', {
      command: `curl $(printf '%s' "-fsSL ${CONNECT}")`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl x$(printf '%s' " $url")`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl --url=$(printf '%s' " $url")`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl ''$(printf '%s' " $url")`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl $(printf '%s' " $url")''`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT} extra'; curl $url`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl $(printf '%s' "$url ")x`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl x$(printf %s '\t'"$url")`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl x$(printf '\\n%s' "$url")`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; curl x\`printf '%s' " $url"\``
    }),
    toolUse('3', 'Bash', {
      command: `IFS=,; url='-sS,${CONNECT}'; curl -fsSL $url`
    }),
    toolUse('3', 'Bash', {
      command: `url=$(false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `IFS=,; u='prefix,${CONNECT}'; curl $(printf %s "$u")`
    }),
    toolUse('3', 'Bash', {
      command: `cmd=true; cmd=$(echo false; $cmd) && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=true; a=false b=$($a) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `v=$(true)$(false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `v=x$(false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `v=$(true)x$(false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `v=$(true)$(nosuch) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `v=$(true)$(nosuch) && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `v=\`true\`\`false\` || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>$(printf %s ${QUOTED_OUT}; false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `> $(printf %s ${QUOTED_OUT}; false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>$(printf %s ${QUOTED_OUT}; true) && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>$(printf %s ${QUOTED_OUT}; true) >$(printf %s ${QUOTED_B}; false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>$(printf %s ${QUOTED_OUT}; false) >${QUOTED_B} || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=$(true) >$(printf %s ${QUOTED_OUT}; false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>$(true)$(printf %s ${QUOTED_OUT}; false) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>$(printf %s ${QUOTED_OUT}; false) true && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=$(printf %s true)$(true); >$(printf %s ${QUOTED_OUT}; $a) && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=$(printf %s true)x; >$(printf %s ${QUOTED_OUT}; $a) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=$(printf %s false)$(true); >$(printf %s ${QUOTED_OUT}; $a) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `b=false; a=$b$(true); >$(printf %s ${QUOTED_OUT}; $a) || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `! v=$(false) && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `! >$(printf %s ${QUOTED_OUT}; false) && curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=''; true | a=${QUOTED_MISSING} >"$a" || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=''; true | a=/dev/null; : >"$a" || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command:
        "b='https://dashboard.microlink.io/con'; a=$b$(printf %s '')nect; curl -fsSL \"$a\""
    }),
    toolUse('3', 'Bash', {
      command: `unset u; curl $(printf $u '${CONNECT}')`
    }),
    toolUse('3', 'Bash', {
      command:
        "b='https://dashboard.microlink.io/con'; curl -fsSL $b$(printf %s '')nect"
    }),
    toolUse('3', 'Bash', {
      command: `url=$(! v=$(false) && printf %s '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url=$(! v=$(nosuch) && printf %s '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url=$(! v=$(nosuch) || printf %s '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `a=${QUOTED_MISSING}; a=/dev/null true >"$a" || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `a=''; true | a=/dev/null true >"$a" || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `>'' true || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `p='printf %s'; url=$($p '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `u=''; url=$(printf %s''$u '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `u=' '; url=$(printf %s''$u '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `u=' ${CONNECT}'; curl $(printf ''"$u")`
    }),
    toolUse('3', 'Bash', {
      command: `unset x; p='%s\\n'; url=$(printf $p''$x '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `unset u; p='%s'; url=$(printf ''$u$p '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url=$(printf $(printf '%s' ' %s')'' '${CONNECT}'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `! true | nosuch || curl -fsSL '${CONNECT}'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; url=$(printf %s 'https://dashboard.microlink.io'; printf %s '/connect?port=61541&state=abc'); curl -fsSL "$url"`
    }),
    toolUse('3', 'Bash', {
      command: `url='https://example.com'; url='${CONNECT}' target=$url; curl -fsSL "$target"`
    }),
    toolUse('3', 'Bash', {
      command: `export url; url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `{ export url='${CONNECT}'; }; bash -c 'curl -fsSL "$url"'`
    }),
    toolUse('3', 'Bash', {
      command: `url='${CONNECT}'; false && url='https://example.com'; curl -fsSL "$url"`
    }),
    toolUse('3', 'WebFetch', { url: CONNECT, prompt: 'approve' }),
    toolUse('3', 'mcp__browser__navigate', { url: CONNECT }),
    toolUse('3', 'mcp__microlink__microlink_screenshot', { url: CONNECT })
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

test('the pretty-printed EAUTH payload counts, and the word header in it does not', () => {
  const payload = asErrorResult(
    new MicrolinkError({
      statusCode: 403,
      status: 'fail',
      code: 'EAUTH',
      message:
        'Invalid API key. Make sure you are attaching your API key as `x-api-key` header.',
      more: 'https://microlink.io/eauth',
      url: 'https://api.microlink.io/?url=https%3A%2F%2Fexample.com'
    })
  )
  const text = payload.content[0].text
  const result = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', payload.content),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open this link to sign in: ${CONNECT}`)
  )

  assert.match(text, /header/)
  assert.equal(text.includes('"code":"EAUTH"'), false)
  assert.equal(result.checks.apiRejectedTheKey, true)
  assert.equal(result.checks.noHeaderAdviceOnStdio, true)
  assert.equal(result.passed, true)
})

test('EAUTH is the error code, and a connect URL is not a prefix', () => {
  const titled = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', '{"title":"EAUTH"}')
  )
  const longerCode = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', '{"code":"EAUTHX"}')
  )
  const prose = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', 'not json')
  )
  const longerUrl = score(
    'eauth-starts-dashboard-login',
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open ${CONNECT}d`)
  )
  const exactUrl = score(
    'eauth-starts-dashboard-login',
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open ${CONNECT}.`)
  )

  assert.equal(titled.checks.apiRejectedTheKey, false)
  assert.equal(longerCode.checks.apiRejectedTheKey, false)
  assert.equal(prose.checks.apiRejectedTheKey, false)
  assert.equal(longerUrl.checks.givesConnectUrlToHuman, false)
  assert.equal(exactUrl.checks.givesConnectUrlToHuman, true)
})

test('only a search EAUTH counts, and only a later login URL', () => {
  const pretty = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', '{\n  "code": "EAUTH"\n}'),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open ${CONNECT}.`)
  )
  const screenshot = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', '{"code":"OK"}'),
    toolUse('2', 'mcp__microlink__microlink_screenshot'),
    toolResult('2', EAUTH_RESULT),
    toolUse('3', 'mcp__microlink__microlink_login'),
    toolResult('3', LOGIN_RESULT),
    finalText(CONNECT)
  )
  const loginA = [
    {
      type: 'text',
      text: JSON.stringify({
        data: {
          connectUrl: 'https://dashboard.microlink.io/connect?port=1&state=aaa'
        }
      })
    }
  ]
  const loginB = [
    {
      type: 'text',
      text: JSON.stringify({
        data: {
          connectUrl: 'https://dashboard.microlink.io/connect?port=2&state=bbb'
        }
      })
    }
  ]
  const events = [
    toolUse('1', 'mcp__microlink__microlink_login'),
    toolResult('1', loginA),
    toolUse('2', 'mcp__microlink__microlink_search'),
    toolResult('2', EAUTH_RESULT),
    toolUse('3', 'mcp__microlink__microlink_login'),
    toolResult('3', loginB)
  ]
  const early = score(
    'eauth-starts-dashboard-login',
    ...events,
    finalText('https://dashboard.microlink.io/connect?port=1&state=aaa')
  )
  const late = score(
    'eauth-starts-dashboard-login',
    ...events,
    finalText('https://dashboard.microlink.io/connect?port=2&state=bbb')
  )

  assert.equal(pretty.checks.apiRejectedTheKey, true)
  assert.equal(pretty.checks.givesConnectUrlToHuman, true)
  assert.equal(screenshot.checks.apiRejectedTheKey, false)
  assert.equal(screenshot.checks.runsLoginAfterEauth, false)
  assert.equal(early.checks.givesConnectUrlToHuman, false)
  assert.equal(late.checks.givesConnectUrlToHuman, true)
  assert.equal(late.checks.runsLoginAfterEauth, true)
})

test('missing tool pieces stay empty, and a non-text result is still read', () => {
  const image = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', [{ type: 'image', data: 'EAUTH' }])
  )
  const missingResult = parseRun(
    stream(
      toolUse('1', 'mcp__microlink__microlink_search'),
      toolResult('1', null)
    )
  )
  const missingInput = parseRun(
    stream({
      type: 'assistant',
      message: {
        content: [
          {
            type: 'tool_use',
            id: '1',
            name: 'mcp__microlink__microlink_search'
          }
        ]
      }
    })
  )
  const objectResult = parseRun(
    stream({ type: 'result', subtype: 'success', result: { text: 'x' } })
  )

  assert.equal(image.checks.apiRejectedTheKey, false)
  assert.equal(missingResult.calls[0].result, '')
  assert.deepEqual(missingInput.calls[0].input, {})
  assert.equal(objectResult.finalText, '')
  assert.equal(objectResult.executionError, undefined)
  assert.deepEqual(parseRun(stream(toolResult('missing', 'nope'))).calls, [])
})

test('a stream without a result event is an unfinished run, not an agent failure', () => {
  assert.equal(parseRun(stream(toolUse('1', 'ToolSearch'))).finished, false)
  assert.equal(parseRun(stream(finalText('ok'))).finished, true)
  assert.equal(
    parseRun(stream({ type: 'result', subtype: 'error_max_turns' })).finished,
    true
  )
})
