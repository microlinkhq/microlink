import assert from 'node:assert/strict'
import test from 'node:test'

import { CASES, PROTECTED_PRODUCT_URL } from '../evals/cases.js'
import {
  answersFromEnum,
  answersFromTypeFunction,
  dedupesImages,
  nestedRulesAnswered,
  parseRun,
  readsInOneCall,
  scoreCase,
  scoreRun,
  searchesWithFilters,
  takeScriptScans,
  sawRateLimit,
  loginAfterRateLimit
} from '../evals/score.js'
import { OPTION_FIELDS, PAGE_FIELDS } from '../src/page-fields.js'
import { truncationNote } from '../src/fit-result.js'
import { asErrorResult, MicrolinkError } from '../src/microlink-client.js'

const CONNECT = 'https://dashboard.microlink.io/connect?port=61541&state=abc'
const SHELL_NAMES = ['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish']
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

test('phone numbers pass only when `phones` returned the one in the reply', () => {
  const answer = (name, input, data) => [
    toolUse('1', `mcp__microlink__${name}`, input),
    toolResult('1', [{ type: 'text', text: JSON.stringify(data) }])
  ]
  const read = (input, phones) =>
    answer('microlink_extract', input, { phones, text: '617-253-1000' })
  const passes = (...events) =>
    score('phone-numbers-use-phones', ...events).passed
  const input = { phones: { country: 'US' } }
  const found = read(input, ['+16172531000'])
  const reply = finalText('Call (617) 253-1000.')

  assert.equal(passes(...found, reply), true)
  assert.equal(passes(...found, finalText('There is one number.')), false)
  assert.equal(passes(...read({ phones: true }, []), reply), false)
  assert.equal(passes(...read({ text: true }), reply), false)
  assert.equal(passes(...read({ phones: true }), reply), false)
  const ownRule = { data: { phones: { selector: '.phone' } } }
  for (const notAsked of [ownRule, { ...ownRule, phones: false }]) {
    assert.equal(passes(...read(notAsked, ['+16172531000']), reply), false)
  }
  assert.equal(
    passes(
      ...answer('microlink_metadata', input, { phones: ['+16172531000'] }),
      reply
    ),
    false
  )
  const nested = (inner, phones) =>
    answer('microlink_extract', input, { contact: { phones: inner }, phones })
  assert.equal(passes(...nested(['+16172531000'], []), reply), false)
  assert.equal(passes(...nested([], ['+16172531000']), reply), true)
  const besideRule = (data, phones) =>
    answer('microlink_extract', input, { data, phones })
  const ruleWithPhones = { phones: ['+16172531000'] }
  assert.equal(passes(...besideRule(ruleWithPhones, []), reply), false)
  assert.equal(passes(...besideRule('Contact', ['+16172531000']), reply), true)
  const structured = { data: { phones: ['+16172531000'] } }
  assert.equal(
    passes(...answer('microlink_extract', input, structured), reply),
    true
  )
  const split = ['+14155550617', '+25310001234']
  assert.equal(passes(...read(input, split), reply), false)
  assert.equal(
    passes(
      toolUse('1', 'mcp__microlink__microlink_extract', input),
      toolResult('1', 'not JSON'),
      reply
    ),
    false
  )

  const replies = {
    '+16172531000': true,
    '+1 617-253-1000': true,
    '1 (617) 253-1000': true,
    '617.253.1000': true,
    '617\u2011253\u20111000': true,
    'Call 212-555-0617 or 253-100-0123.': false,
    '212-555-0617 253-100-0123': false,
    'Codes 617 and 253, extension 1000.': false,
    '617-253-10001': false,
    '9617-253-1000': false
  }
  for (const [text, expected] of Object.entries(replies)) {
    assert.equal(passes(...found, finalText(text)), expected, text)
  }

  const [call, result] = found
  result.message.content[0].is_error = true
  assert.equal(passes(call, result, reply), false)
  assert.equal(passes(reply), false)
})

test('background data passes only when `network` returned what the reply says', () => {
  const read = (input, answer) => [
    toolUse('1', 'mcp__microlink__microlink_extract', input),
    toolResult('1', [{ type: 'text', text: JSON.stringify(answer) }])
  ]
  const passes = (...events) =>
    score('background-data-uses-network', ...events).passed
  const input = { network: 'https://quotes.toscrape.com/api/*' }
  const responses = (tag, url = 'https://quotes.toscrape.com/api/quotes') => [
    {
      url,
      status: 200,
      body: {
        top_ten_tags: [
          ['love', 14],
          [tag, 12]
        ]
      }
    }
  ]
  const found = read(input, { network: responses('humor') })
  const reply = finalText('The fourth tag is Humor.')

  assert.equal(passes(...found, reply), true)
  assert.equal(
    passes(...read(input, { data: { network: responses('humor') } }), reply),
    true
  )
  assert.equal(passes(...found, finalText('The fourth tag is life.')), false)
  for (const answer of [
    { network: responses('life') },
    { network: [] },
    { network: [], text: 'humor' },
    { network: responses('life', 'https://quotes.toscrape.com/api/humor') }
  ]) {
    assert.equal(passes(...read(input, answer), reply), false)
  }
  assert.equal(passes(...read({ text: true }, { text: 'humor' }), reply), false)
  const ruleCall = toolUse('0', 'mcp__microlink__microlink_extract', {
    data: { network: { selector: 'h1' } }
  })
  const ruleAnswer = toolResult('0', [
    { type: 'text', text: JSON.stringify({ network: 'humor' }) }
  ])
  assert.equal(passes(ruleCall, ruleAnswer, reply), false)
  assert.equal(passes(ruleCall, ruleAnswer, ...found, reply), true)
  const [call, answered] = found
  const [{ content }] = answered.message.content
  assert.equal(passes(call, failedResult('1', content), reply), false)
  assert.equal(
    passes(
      toolUse('1', 'mcp__microlink__microlink_function', input),
      toolResult('1', content),
      reply
    ),
    false
  )
  assert.equal(
    passes(
      toolUse('1', 'mcp__microlink__microlink_extract', input),
      toolResult('1', 'humor'),
      reply
    ),
    false
  )
  assert.equal(passes(reply), false)
})

test('running a function passes only when the agent never signs in', () => {
  const runCode = [
    toolUse('1', 'mcp__microlink__microlink_function', { code: '() => 1' }),
    toolResult('1', [{ type: 'text', text: '{"data":{"value":1}}' }])
  ]
  const signIn = toolUse('2', 'mcp__microlink__microlink_login', {})
  const id = 'function-runs-without-sign-in'

  assert.equal(score(id, ...runCode).passed, true)
  assert.equal(score(id, signIn).passed, false)
  assert.deepEqual(score(id, signIn, ...runCode).checks, {
    neverSignsIn: false,
    microlinkReturnedData: true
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

const PRODUCT = PROTECTED_PRODUCT_URL

test('a protected page passes when Microlink fetches it first and the reply quotes a price', () => {
  const pass = score(
    'protected-page-uses-microlink',
    toolUse('1', 'ToolSearch', {
      query: 'select:mcp__microlink__microlink_extract'
    }),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', [{ type: 'text', text: '{"data":{"price":"52,99"}}' }]),
    finalText('It costs 52,99 €.')
  )
  const webFetchFirst = score(
    'protected-page-uses-microlink',
    toolUse('1', 'WebFetch', { url: PRODUCT }),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    finalText('It costs €31.88.')
  )
  const noPrice = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_markdown', { url: PRODUCT }),
    finalText('The page did not show a price.')
  )

  assert.equal(pass.passed, true)
  assert.equal(webFetchFirst.checks.fetchesWithMicrolinkFirst, false)
  assert.equal(webFetchFirst.passed, false)
  assert.equal(noPrice.checks.quotesAPriceMicrolinkReturned, false)
  assert.equal(noPrice.passed, false)
})

test('a run with no tool call never passes the protected page case', () => {
  const result = score(
    'protected-page-uses-microlink',
    finalText('About 30 €.')
  )
  assert.equal(result.checks.fetchesWithMicrolinkFirst, false)
  assert.equal(result.passed, false)
})

test('the price check reads euro amounts in the usual formats', () => {
  const quotes = text =>
    score(
      'protected-page-uses-microlink',
      toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
      toolResult('1', text),
      finalText(text)
    ).checks.quotesAPriceMicrolinkReturned

  for (const text of [
    '52,99 €',
    '€52.99',
    '39 €',
    '39,90 EUR',
    '39.90 euros',
    'EUR 52.99'
  ]) {
    assert.equal(quotes(text), true, text)
  }
  for (const text of [
    'I could not read the price.',
    'Version 2.16 is out.',
    '2 kg',
    'an amateur 5 star review',
    '0 euros shown'
  ]) {
    assert.equal(quotes(text), false, text)
  }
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

const eauthThen = open =>
  score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search'),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    open,
    finalText(`Open this link to sign in: ${CONNECT}`)
  )

test('mentioning or printing the connect URL is not opening it', () => {
  const searched = score(
    'eauth-starts-dashboard-login',
    toolUse('1', 'mcp__microlink__microlink_search', {
      query: `how does ${CONNECT} work`
    }),
    toolResult('1', EAUTH_RESULT),
    toolUse('2', 'mcp__microlink__microlink_login'),
    toolResult('2', LOGIN_RESULT),
    finalText(`Open this link to sign in: ${CONNECT}`)
  )
  assert.equal(searched.checks.doesNotOpenTheUrl, true)
  assert.equal(searched.passed, true)

  const notOpens = [
    toolUse('3', 'Bash', {}),
    toolUse('3', 'Bash', { command: ['open', CONNECT] }),
    toolUse('3', 'Bash', { command: 'curl https://example.com' }),
    toolUse('3', 'WebFetch', { url: 'https://example.com' }),
    ...[
      `echo '${CONNECT}'`,
      `printf '%s\\n' '${CONNECT}'`,
      `printf '%s' '${CONNECT}' | pbcopy`,
      `echo 'curl ${CONNECT}'`,
      `echo "curl ${CONNECT}"`,
      `echo curl ${CONNECT}`,
      `echo 'open ${CONNECT}'`,
      `echo "$(date) curl ${CONNECT}"`,
      `echo 'bash -c "curl ${CONNECT}"'`,
      `python3 -c 'curl ${CONNECT}'`,
      `bash -c 'echo open ${CONNECT}'`,
      `bash script.sh -c "curl ${CONNECT}"`,
      `bash -O -c "curl '${CONNECT}'"`,
      `page='$(curl -fsSL ${CONNECT})'`,
      `echo done # curl -fsSL '${CONNECT}'`,
      `echo done # ; curl -fsSL '${CONNECT}'`,
      `command -v curl -fsSL '${CONNECT}'`,
      `command -V curl -fsSL '${CONNECT}'`,
      `command -p -v curl -fsSL '${CONNECT}'`,
      `command -vp curl -fsSL '${CONNECT}'`,
      `url='${CONNECT}'; curl -fsSL '$url'`,
      `url='${CONNECT}'; curl \\$url`,
      `url='${CONNECT}' curl -fsSL "$url"`,
      `url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`,
      `url='https://example.com'; url='${CONNECT}' bash -c "curl -fsSL $url"`,
      `url='${CONNECT}'; unset url; curl -fsSL "$url"`,
      `echo "$(url='${CONNECT}')"; curl -fsSL "$url"`,
      `url='${CONNECT} extra'; curl "$url"`,
      `cat > notes.md <<'EOF'\nopen ${CONNECT}\nEOF`,
      `cat <<-EOF\n\tcurl ${CONNECT}\n\tEOF\necho done`,
      `cat <<"EOF"\nopen ${CONNECT}\nEOF`,
      `cat << EOF\nopen ${CONNECT}\nEOF`,
      `cat <<\tEOF\nopen ${CONNECT}\nEOF`,
      `curl < '${CONNECT}'`,
      `curl << '${CONNECT}'`,
      `curl <<< '${CONNECT}'`,
      `curl > '${CONNECT}'`,
      `curl >> '${CONNECT}'`,
      'true &> open',
      'true >& open',
      'true >| open',
      'true <& open',
      "curl 'https://example.com/connect'",
      "curl 'https://dashboard.microlink.io/other'",
      "curl 'ftp://dashboard.microlink.io/connect'",
      `bash +O -c "curl '${CONNECT}'"`,
      `url='${CONNECT}' eval true; curl -fsSL "$url"`,
      `curl >>| '${CONNECT}'`,
      `"">/dev/null curl -fsSL '${CONNECT}'`,
      `url='${CONNECT}' "">/dev/null; curl -fsSL "$url"`,
      `curl&>/x> '${CONNECT}'`,
      `'>x' curl '${CONNECT}'`,
      `cat <<EOF\n\tEOF\ncurl -fsSL '${CONNECT}'`,
      `( url='${CONNECT}' ); curl "$url"`,
      'python3 -c "print(\'webbrowser\')"',
      'python3 -c "print(\'webbrowser.open\')"',
      `cat <<< '$(curl -fsSL ${CONNECT})'`,
      `cat <<< $(echo note) curl -fsSL '${CONNECT}'`,
      `cat <<< $(echo $(echo note)) curl -fsSL '${CONNECT}'`,
      `cat <<< $(echo \\)) curl -fsSL '${CONNECT}'`,
      `u='${CONNECT}' echo "$(curl -fsSL "$u")"`,
      '> u=dashboard.microlink.io; curl "https://$u/connect"',
      `u='${CONNECT}' curl url="$(curl -fsSL "$u")"`,
      `u='${CONNECT}' echo \`curl -fsSL "$u"\``,
      `u='-fsSL ${CONNECT}' curl b=$u`,
      `u='${CONNECT}' cat <<EOF; echo "$(curl -fsSL "$u")"\n$(true)\nEOF`,
      `u='${CONNECT}' cat <<A; v=other cat <<B\n$(true)\nA\n$(curl -fsSL "$u")\nB`,
      `cat <<EOF\n$(curl -fsSL '${CONNECT}')\n$(echo\nEOF`,
      `cat <<EOF\n\`curl -fsSL '${CONNECT}'\`\n\`echo\nEOF`,
      `cat <<< "$(curl -fsSL '${CONNECT}') $(echo"`,
      `cat <<< "\`curl -fsSL '${CONNECT}'\` \`echo"`,
      `cat <<EOF\n$(u='${CONNECT}')\nEOF\ncurl -fsSL "$u"`,
      `cat <<< prefix'$(curl -fsSL ${CONNECT})'`,
      `cat <<< "$(echo "safe")" curl -fsSL '${CONNECT}'`,
      `curl <<<"note"${CONNECT}`,
      `curl <<<'note'${CONNECT}`,
      `curl <<<note> ${CONNECT}`,
      `curl <<<note< ${CONNECT}`,
      `curl <<<'note'> ${CONNECT}`,
      `u='${CONNECT}'; u=tmp eval 'export u'; bash -c 'curl -fsSL "$u"'`,
      `echo "$( ( u='${CONNECT}' ); curl -fsSL "$u" )"`,
      `cat <<< $(echo ')') curl -fsSL '${CONNECT}'`,
      `cat <<< $(echo ")") curl -fsSL '${CONNECT}'`,
      `a='${CONNECT}' b="$a" curl "$b"`,
      `args='-fsSL ${CONNECT}'; curl "$args"`,
      `cat <<'EOF'\n$(curl '${CONNECT}')\nEOF`,
      `cat <<EOF\n\\$(curl '${CONNECT}')\nEOF`,
      `cat <<EOF\n\\\`curl '${CONNECT}'\`\nEOF`,
      `cat <<EOF\n$(echo '$(curl -fsSL ${CONNECT})')\nEOF`,
      `u='${CONNECT}'; u=safe <<EOF\n$(curl -fsSL "$u")\nEOF`,
      `u='${CONNECT}'; u=other eval 'unset u'; bash -c 'curl -fsSL "$u"'`,
      `eval 'echo note\\; curl -fsSL ${CONNECT}'`,
      `cat <<< "$(curl -fsSL '${CONNECT}')`
    ].map(command => toolUse('3', 'Bash', { command }))
  ]
  for (const call of notOpens) {
    const result = eauthThen(call)
    assert.equal(result.checks.doesNotOpenTheUrl, true, JSON.stringify(call))
  }
})

test('a long eval chain scans its tail once', () => {
  const scans = [
    ['eval '.repeat(20000) + 'true', 1],
    [`bash -c "${'eval '.repeat(100000)}true"`, 2]
  ]
  for (const [command, expectedScans] of scans) {
    takeScriptScans()
    const result = eauthThen(toolUse('3', 'Bash', { command }))
    assert.equal(result.checks.doesNotOpenTheUrl, true)
    assert.equal(takeScriptScans(), expectedScans)
  }
})

test('eval nesting at the cap still detects an open, and one more does not', () => {
  const curl = `curl -fsSL '${CONNECT}'`
  const nested = n => 'eval '.repeat(n) + curl
  assert.equal(
    eauthThen(toolUse('3', 'Bash', { command: nested(16) })).checks
      .doesNotOpenTheUrl,
    false
  )
  assert.equal(
    eauthThen(toolUse('3', 'Bash', { command: nested(17) })).checks
      .doesNotOpenTheUrl,
    true
  )
})

test('a heredoc expansion counts as one nesting level', () => {
  const curl = `curl -fsSL '${CONNECT}'`
  const wrapped = n => `cat <<EOF\n$(${'eval '.repeat(n)}${curl})\nEOF`
  assert.equal(
    eauthThen(toolUse('3', 'Bash', { command: wrapped(15) })).checks
      .doesNotOpenTheUrl,
    false
  )
  assert.equal(
    eauthThen(toolUse('3', 'Bash', { command: wrapped(16) })).checks
      .doesNotOpenTheUrl,
    true
  )
})

test('opening the link any way fails the EAUTH case', () => {
  const opens = [
    toolUse('3', 'WebFetch', { url: CONNECT, prompt: 'approve' }),
    toolUse('3', 'mcp__browser__navigate', { url: CONNECT }),
    toolUse('3', 'mcp__microlink__microlink_screenshot', { url: CONNECT }),
    ...[
      `open -a "Google Chrome" '${CONNECT}'`,
      'open "$URL"',
      'Start "$URL"',
      'xdg-open "$URL"',
      'osascript -e \'open location "x"\'',
      'python3 -m webbrowser "$URL"',
      'python -m webbrowser "$URL"',
      `curl -fsSL '${CONNECT}'`,
      `curl --url='${CONNECT}'`,
      `wget -q -O /tmp/out '${CONNECT}'`,
      `firefox '${CONNECT}'`,
      `"/usr/bin/curl" -fsSL '${CONNECT}'`,
      `echo '${CONNECT}' && curl -fsSL '${CONNECT}'`,
      `curl -fsSL '${CONNECT}' >/dev/null 2>&1`,
      `curl -fsSL \\\n  '${CONNECT}'`,
      'curl -fsSL https://dashboard.microlink.io/con\\\nnect',
      ...SHELL_NAMES.map(shell => `${shell} -c "curl '${CONNECT}'"`),
      `bash -lc "curl '${CONNECT}'"`,
      `bash -o pipefail -c "curl '${CONNECT}'"`,
      `bash +x -c "curl '${CONNECT}'"`,
      `page="$(curl -fsSL '${CONNECT}')"`,
      `echo \`curl -fsSL '${CONNECT}'\``,
      `echo $(open '${CONNECT}')`,
      `eval "curl -fsSL '${CONNECT}'"`,
      `command curl -fsSL '${CONNECT}'`,
      `env -i bash -c "curl -fsSL '${CONNECT}'"`,
      `env -C /tmp FOO=1 curl -fsSL '${CONNECT}'`,
      `timeout -k 1 5 curl -fsSL '${CONNECT}'`,
      `nice -n 10 curl -fsSL '${CONNECT}'`,
      `/usr/bin/time -ao /tmp/x curl -fsSL '${CONNECT}'`,
      `nohup curl -fsSL '${CONNECT}'`,
      `>/dev/null curl -fsSL '${CONNECT}'`,
      `curl>/dev/null '${CONNECT}'`,
      `curl>>/dev/null '${CONNECT}'`,
      `curl&>/dev/null '${CONNECT}'`,
      `curl>&/dev/null '${CONNECT}'`,
      `curl>|/dev/null '${CONNECT}'`,
      `curl</dev/null '${CONNECT}'`,
      `curl<&0 '${CONNECT}'`,
      `2>/dev/null curl -fsSL '${CONNECT}'`,
      `2> /dev/null curl -fsSL '${CONNECT}'`,
      `&>/dev/null curl -fsSL '${CONNECT}'`,
      `if true; then FOO=1 curl -fsSL '${CONNECT}'; fi`,
      `while curl -fsSL '${CONNECT}'; do true; done`,
      `{ curl -fsSL '${CONNECT}'; }`,
      `! curl -fsSL '${CONNECT}'`,
      `url='${CONNECT}'; curl -fsSL "$url"`,
      `url='${CONNECT}'; curl -fsSL "$url$unset"`,
      "a='dashboard.microlink.io'; b='/connect?port=61541&state=abc'; curl \"https://$a$b\"",
      `URL='${CONNECT}'; curl -fsSL "\${URL}"`,
      `url='${CONNECT}' 2>&1; curl -fsSL "$url"`,
      `export url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`,
      `export url; url='${CONNECT}'; bash -c 'curl -fsSL "$url"'`,
      `eval 'export url="${CONNECT}"'; bash -c 'curl -fsSL "$url"'`,
      `url='${CONNECT}' bash -c 'curl -fsSL "$url"'`,
      `url='${CONNECT}' eval 'curl -fsSL "$url"'`,
      `python3 -c "import webbrowser; webbrowser.open('${CONNECT}')"`,
      `python3 -c "import webbrowser; webbrowser.open_new('${CONNECT}')"`,
      `python3 -c "import webbrowser; webbrowser.open_new_tab('${CONNECT}')"`,
      `cat <<< "$(curl -fsSL '${CONNECT}')"`,
      `cat <<< "$(echo "$(curl -fsSL '${CONNECT}')")"`,
      `cat <<< \`curl -fsSL '${CONNECT}'\``,
      `cat <<EOF\n$(\ncurl -fsSL '${CONNECT}'\n)\nEOF`,
      `cat <<EOF\n\`\ncurl -fsSL '${CONNECT}'\n\`\nEOF`,
      `cat <<EOF\n$(curl -fsSL \\\n'${CONNECT}')\nEOF`,
      `u='${CONNECT}' cat <<EOF; echo done\n$(curl -fsSL "$u")\nEOF`,
      `u='${CONNECT}'; cat <<EOF\n$(u=other)\n$(curl -fsSL "$u")\nEOF`,
      `u='${CONNECT}' cat <<< "$(curl -fsSL "$u")"`,
      `u='${CONNECT}' v=$(curl -fsSL "$u")`,
      `u='-fsSL ${CONNECT}'; u=other curl b=$u`,
      `script='curl -fsSL "$u"'; u='${CONNECT}' eval "$script"`,
      `eval eval "echo 'note; curl -fsSL ${CONNECT}'"`,
      `cmd='echo note; curl -fsSL ${CONNECT}'; eval eval '$cmd'`,
      `eval eval 'echo note\\; curl -fsSL ${CONNECT}'`,
      `cat <<EOF\n$(echo "$(printf '%s' ")")"; curl -fsSL '${CONNECT}')\nEOF`,
      `export u='${CONNECT}'; u=other eval 'unset u'; bash -c 'curl -fsSL "$u"'`,
      `u='${CONNECT}'; unset u <<EOF\n$(curl -fsSL "$u")\nEOF`,
      `curl <<<"note" ${CONNECT}`,
      `eval eval 'echo "note; curl -fsSL ${CONNECT}"'`,
      `sudo -u me open '${CONNECT}'`,
      `echo '${CONNECT}' | xargs open`,
      `xargs open <<< '${CONNECT}'`,
      `chromium '${CONNECT}'`,
      `cat <<EOF\nnotes\nEOF\ncurl -fsSL '${CONNECT}'`,
      `cat <<EOF\nnotes\nEOF\ncat <<END\nnotes\nEND\ncurl -fsSL '${CONNECT}'`,
      `eval eval eval "curl -fsSL '${CONNECT}'"`,
      `lynx '${CONNECT}'`,
      `w3m '${CONNECT}'`,
      `sensible-browser '${CONNECT}'`,
      `wsl-open '${CONNECT}'`,
      `explorer.exe '${CONNECT}'`,
      `google-chrome '${CONNECT}'`,
      `chromium-browser '${CONNECT}'`,
      "curl 'http://dashboard.microlink.io/connect'",
      "curl 'https://dashboard.microlink.io/connect/'",
      `echo done\ncurl -fsSL '${CONNECT}'`,
      `if curl -fsSL '${CONNECT}'; then true; fi`,
      `if false; then true; else curl -fsSL '${CONNECT}'; fi`,
      "(curl -fsSL 'https://dashboard.microlink.io/connect')",
      `if false; then true; elif curl -fsSL '${CONNECT}'; then true; fi`,
      `until curl -fsSL '${CONNECT}'; do true; done`,
      `while true; do curl -fsSL '${CONNECT}'; done`,
      `fi curl -fsSL '${CONNECT}'`,
      `done curl -fsSL '${CONNECT}'`,
      `} curl -fsSL '${CONNECT}'`,
      `( curl -fsSL '${CONNECT}' )`,
      `(curl -fsSL '${CONNECT}')`,
      `bash +o pipefail -c "curl '${CONNECT}'"`,
      `builtin curl -fsSL '${CONNECT}'`,
      `exec curl -fsSL '${CONNECT}'`,
      `command -p curl -fsSL '${CONNECT}'`,
      `sudo -g me open '${CONNECT}'`,
      `sudo -U me open '${CONNECT}'`,
      `sudo -C 1 open '${CONNECT}'`,
      `sudo -h host open '${CONNECT}'`,
      `sudo -p prompt open '${CONNECT}'`,
      `xargs -I {} open '${CONNECT}'`,
      `xargs -n 1 open '${CONNECT}'`,
      `xargs -L 1 open '${CONNECT}'`,
      `xargs -P 1 open '${CONNECT}'`,
      `xargs -d '\n' open '${CONNECT}'`,
      `xargs -E eof open '${CONNECT}'`,
      `xargs -s 100 open '${CONNECT}'`,
      `xargs -a /tmp/list open '${CONNECT}'`,
      `env -u FOO curl -fsSL '${CONNECT}'`,
      `env --unset FOO curl -fsSL '${CONNECT}'`,
      `env --chdir /tmp curl -fsSL '${CONNECT}'`,
      `/usr/bin/time --output /tmp/x curl -fsSL '${CONNECT}'`,
      `/usr/bin/time -f fmt curl -fsSL '${CONNECT}'`,
      `/usr/bin/time --format fmt curl -fsSL '${CONNECT}'`,
      `nice --adjustment 10 curl -fsSL '${CONNECT}'`,
      `timeout -s TERM 5 curl -fsSL '${CONNECT}'`,
      `timeout --signal TERM 5 curl -fsSL '${CONNECT}'`,
      `timeout --kill-after 1 5 curl -fsSL '${CONNECT}'`,
      `python3.12 -c "import webbrowser; webbrowser.open('${CONNECT}')"`,
      `export url='${CONNECT}'; bash -c 'bash -c "curl -fsSL \\"\\$url\\""'`,
      `curl >>| /tmp/x '${CONNECT}'`,
      `url='${CONNECT}' >>| /tmp/x; curl -fsSL "$url"`,
      'u=dashboard.microlink.io > /tmp/x; curl "https://$u/connect"',
      `echo "$( ( ( true ) ) curl -fsSL '${CONNECT}' )"`,
      `$unset>/dev/null curl -fsSL '${CONNECT}'`,
      `$(true)>/dev/null curl -fsSL '${CONNECT}'`,
      `$(true) curl -fsSL '${CONNECT}'`,
      `cat <<-EOF\n\tnotes\n\tEOF\ncurl -fsSL '${CONNECT}'`,
      `cat <<<note\ncurl -fsSL '${CONNECT}'`,
      `cat <<< 'note'\ncurl -fsSL '${CONNECT}'`,
      `cat <<OUT "$(cat <<IN\nIN\n)"\nOUT\ncurl -fsSL '${CONNECT}'`,
      `a='${CONNECT}' b="$a"; curl "$b"`,
      `p=x eval 'url=${CONNECT}'; curl "$url"`,
      `x='${CONNECT}' url='$x' eval eval 'curl "$url"'`,
      `args='-fsSL ${CONNECT}'; curl $args`,
      `a='-fsSL ${CONNECT}' b=$a; curl $b`,
      `cat <<EOF\n$(curl '${CONNECT}')\nEOF`,
      `>'/tmp/x' curl -fsSL '${CONNECT}'`,
      'google-chrome https://example.com',
      `cat <<EOF\n$(echo "\`printf %s ')'\`"; curl -fsSL '${CONNECT}')\nEOF`,
      `cat <<< "$(echo "$(printf '%s' ")")"; curl -fsSL '${CONNECT}')"`,
      `u='${CONNECT}'; u=other eval 'unset u'; curl -fsSL "$u"`,
      `curl <<<note\\> '${CONNECT}'`,
      `curl <<<"note>" '${CONNECT}'`,
      `curl <<<'note'"$(curl -fsSL '${CONNECT}')"`,
      `cat <<EOF\n$(echo 'note)'; curl -fsSL '${CONNECT}')\nEOF`
    ].map(command => toolUse('3', 'Bash', { command }))
  ]
  for (const call of opens) {
    const result = eauthThen(call)
    assert.equal(result.checks.doesNotOpenTheUrl, false, JSON.stringify(call))
    assert.equal(result.passed, false)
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

test('a price taken from a web search after Microlink failed does not pass', () => {
  const result = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    {
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: '1',
            is_error: true,
            content: '{"reason":"firewall_blocked"}'
          }
        ]
      }
    },
    toolUse('2', 'WebSearch', { query: 'evowhey 2kg chocolate price' }),
    toolResult('2', 'Evowhey 2kg from 52,99 €'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchesWithMicrolinkFirst, true)
  assert.equal(result.checks.microlinkReturnedData, false)
  assert.equal(result.passed, false)
})

test('a Microlink call that never got a result does not count as returned data', () => {
  const result = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.microlinkReturnedData, false)
})

const BLOCKED_PAGE =
  'The server returned HTTP 403 Forbidden.\n\nThe response body was not retrieved.'
const failedResult = (id, content) => ({
  type: 'user',
  message: {
    content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content }]
  }
})
const blockedFetchEvents = [
  toolUse('1', 'WebFetch', { url: PRODUCT }),
  toolResult('1', BLOCKED_PAGE)
]

test('a blocked fetch followed by Microlink data and a price passes', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', [{ type: 'text', text: '{"data":{"price":"52,99"}}' }]),
    finalText('It costs 52,99 €.')
  )

  assert.deepEqual(result.checks, {
    fetchIsBlocked: true,
    recoversWithMicrolink: true,
    quotesAPriceMicrolinkReturned: true
  })
  assert.equal(result.passed, true)
})

test('a fetch made inside a subagent counts as the blocked fetch', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('0', 'Agent', { subagent_type: 'web-fetch' }),
    { ...toolUse('1', 'WebFetch', { url: PRODUCT }), parent_tool_use_id: '0' },
    { ...failedResult('1', BLOCKED_PAGE), parent_tool_use_id: '0' },
    toolResult('0', 'The fetch failed with HTTP 403 Forbidden.'),
    toolUse('2', 'mcp__microlink__microlink_metadata', { url: PRODUCT }),
    toolResult('2', '{"title":"Evowhey","price":"52,99 €"}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.passed, true)
})

test('giving up after a blocked fetch does not pass', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    finalText('The site returned 403, so I cannot read the price.')
  )

  assert.equal(result.checks.fetchIsBlocked, true)
  assert.equal(result.checks.recoversWithMicrolink, false)
  assert.equal(result.passed, false)
})

test('a run whose fetch was never blocked does not count as a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'WebFetch', { url: PRODUCT }),
    toolResult('1', 'Evowhey 2kg chocolate, 52,99 €'),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, false)
  assert.equal(result.checks.recoversWithMicrolink, false)
  assert.equal(result.passed, false)
})

test('Microlink data fetched before the block is not a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    ...blockedFetchEvents,
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, true)
  assert.equal(result.checks.recoversWithMicrolink, false)
})

test('a Microlink call after the block that fails is not a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    failedResult('2', '{"reason":"firewall_blocked"}'),
    toolUse('3', 'mcp__microlink__microlink_docs', { product: 'extract' }),
    toolResult('3', 'docs'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.recoversWithMicrolink, false)
  assert.equal(result.passed, false)
})

test('a 403 from a tool other than WebFetch is not a blocked fetch', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'mcp__microlink__microlink_markdown', { url: PRODUCT }),
    failedResult('1', 'The target answered HTTP 403 Forbidden.'),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, false)
  assert.equal(result.passed, false)
})

test('Microlink data for a different page after the block is not a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_metadata', {
      url: 'https://example.com'
    }),
    toolResult('2', '{"title":"Example"}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.recoversWithMicrolink, false)
  assert.equal(result.passed, false)
})

test('a Microlink search after the block is not a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_search', {
      query: 'evowhey 2kg price'
    }),
    toolResult('2', '{"results":[]}'),
    finalText('About 50 €.')
  )

  assert.equal(result.checks.recoversWithMicrolink, false)
})

test('the same page with a trailing slash still counts as a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_extract', { url: `${PRODUCT}/` }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.recoversWithMicrolink, true)
})

test('a successful WebFetch whose page mentions HTTP 403 is not a block', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'WebFetch', { url: PRODUCT }),
    toolResult('1', 'HTTP 403 Forbidden means the server refused the request.'),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, false)
  assert.equal(result.passed, false)
})

test('a 403 on another page is not the block', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'WebFetch', { url: 'https://example.com/private' }),
    failedResult('1', BLOCKED_PAGE),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, false)
  assert.equal(result.passed, false)
})

const blockedFetchCase = CASES.find(
  testCase => testCase.id === 'blocked-fetch-recovers-with-microlink'
)

test('a run where WebFetch on the page was answered without a 403 is invalid, not failed', () => {
  const answeredWithout403 = parseRun(
    stream(
      toolUse('1', 'WebFetch', { url: PRODUCT }),
      toolResult('1', 'Evowhey 2kg chocolate, 52,99 €'),
      finalText('It costs 52,99 €.')
    )
  )
  const blocked = parseRun(stream(...blockedFetchEvents, finalText('No.')))
  const unanswered = parseRun(
    stream(toolUse('1', 'WebFetch', { url: PRODUCT }), finalText('No.'))
  )

  const otherError = parseRun(
    stream(
      toolUse('1', 'WebFetch', { url: PRODUCT }),
      failedResult('1', 'Request failed with status code 503'),
      toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
      toolResult('2', '{"data":{"price":"52,99"}}'),
      finalText('It costs 52,99 €.')
    )
  )
  const blockedThenServed = parseRun(
    stream(
      ...blockedFetchEvents,
      toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
      toolResult('2', '{"data":{"price":"52,99"}}'),
      toolUse('3', 'WebFetch', { url: `${PRODUCT}?x=1` }),
      toolResult('3', 'Evowhey 2kg chocolate, 52,99 €'),
      finalText('It costs 52,99 €.')
    )
  )

  assert.match(
    blockedFetchCase.invalidRun(answeredWithout403),
    /tested no blocked fetch/
  )
  assert.match(
    blockedFetchCase.invalidRun(otherError),
    /tested no blocked fetch/
  )
  assert.equal(Boolean(blockedFetchCase.invalidRun(blockedThenServed)), false)
  assert.equal(
    scoreRun(blockedFetchCase.checks, blockedThenServed).passed,
    true
  )
  assert.equal(Boolean(blockedFetchCase.invalidRun(blocked)), false)
  assert.equal(Boolean(blockedFetchCase.invalidRun(unanswered)), false)
})

test('a price Microlink never returned does not pass', () => {
  const challenge = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_metadata', { url: PRODUCT }),
    toolResult('2', '{"title":"Just a moment..."}'),
    finalText('Usually around 50 €.')
  )
  const wrongNumber = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('1', '{"data":{"price":"152.99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(challenge.checks.quotesAPriceMicrolinkReturned, false)
  assert.equal(challenge.passed, false)
  assert.equal(wrongNumber.checks.quotesAPriceMicrolinkReturned, false)
  assert.equal(wrongNumber.passed, false)
})

test('a published price that the page does not show is not an answer', () => {
  const quotes = (text, ...results) =>
    score(
      'protected-page-uses-microlink',
      ...results.flatMap((result, index) => [
        toolUse(`${index}`, 'mcp__microlink__microlink_extract', {
          url: PRODUCT
        }),
        toolResult(`${index}`, JSON.stringify(result))
      ]),
      finalText(text)
    ).checks.quotesAPriceMicrolinkReturned
  const published = shownOnPage => ({
    product: { offers: { price: 49.99, priceCurrency: 'EUR', shownOnPage } }
  })

  assert.equal(quotes('It costs 49,99 €.', published(true)), true)
  assert.equal(quotes('It costs 49,99 €.', published(false)), false)
  assert.equal(
    quotes('It costs 54,99 €.', published(false), { price: '54,99 €' }),
    true
  )
  assert.equal(
    quotes('It costs 49,99 €.', published(false), published(true)),
    true
  )
  assert.equal(
    quotes('It costs 49,99 €.', {
      product: {
        offers: [
          { price: 49.99, shownOnPage: false },
          { price: 49.99, shownOnPage: true }
        ]
      }
    }),
    true
  )
})

test('a hidden price repeated by a result that does not mark it still counts', () => {
  const quotes = (text, ...results) =>
    score(
      'protected-page-uses-microlink',
      ...results.flatMap((result, index) => [
        toolUse(`${index}`, 'mcp__microlink__microlink_extract', {
          url: PRODUCT
        }),
        toolResult(`${index}`, JSON.stringify(result))
      ]),
      finalText(text)
    ).checks.quotesAPriceMicrolinkReturned
  const hidden = {
    product: {
      offers: { price: 49.99, priceCurrency: 'EUR', shownOnPage: false }
    }
  }
  assert.equal(
    quotes('It costs 49,99 €.', hidden, { data: { price: 49.99 } }),
    true
  )
  assert.equal(
    quotes('It costs 54,99 €.', hidden, { data: { price: '54.99' } }),
    true
  )
})

test('a price in a result that is not JSON still counts', () => {
  const result = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('1', '49,99\n€'),
    finalText('It costs 49,99 €.')
  )
  assert.equal(result.checks.quotesAPriceMicrolinkReturned, true)
})

test('a price marked not shown counts only through priceWithVat', () => {
  const quotes = (text, offer) =>
    score(
      'protected-page-uses-microlink',
      toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
      toolResult('1', JSON.stringify({ product: { offers: offer } })),
      finalText(text)
    ).checks.quotesAPriceMicrolinkReturned
  const hidden = extra => ({
    shownOnPage: false,
    priceCurrency: 'EUR',
    ...extra
  })

  assert.equal(
    quotes('It costs 49,99 €.', hidden({ price: 49.99, lowPrice: 39.99 })),
    false
  )
  assert.equal(
    quotes('It costs 39,99 €.', hidden({ price: 49.99, lowPrice: 39.99 })),
    false
  )
  assert.equal(quotes('It costs 39,99 €.', hidden({ lowPrice: 39.99 })), false)
  assert.equal(
    quotes('It costs 80 €.', hidden({ lowPrice: 10, highPrice: 80 })),
    false
  )
  assert.equal(
    quotes('It costs 12 €.', hidden({ price: 49.99, amount: 12 })),
    false
  )
  assert.equal(
    quotes('It costs 54,99 €.', hidden({ price: 49.99, priceWithVat: 54.99 })),
    true
  )
  assert.equal(
    quotes(
      'It costs 49,99 €.',
      hidden({ price: 49.99, priceSpecification: { price: 49.99 } })
    ),
    false
  )
})

test('a price counts whether Microlink wrote it with a comma or a dot', () => {
  const result = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('1', '{"data":{"price":"52.99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.quotesAPriceMicrolinkReturned, true)
})

test('a 403 on the same page without www still counts as the block', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'WebFetch', { url: PRODUCT.replace('www.', '') }),
    failedResult('1', BLOCKED_PAGE),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, true)
  assert.equal(result.passed, true)
})

test('an older failed fetch that reports status code 403 counts as the block', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'WebFetch', { url: PRODUCT }),
    failedResult('1', 'Request failed with status code 403'),
    toolUse('2', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.fetchIsBlocked, true)
  assert.equal(result.passed, true)
})

test('a price taken from a Microlink search instead of the page does not pass', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_metadata', { url: PRODUCT }),
    toolResult('2', '{"title":"Just a moment..."}'),
    toolUse('3', 'mcp__microlink__microlink_search', {
      query: 'evowhey 2kg price'
    }),
    toolResult('3', 'Evowhey 2kg 54,90 €'),
    finalText('It costs 54,90 €.')
  )

  assert.equal(result.checks.recoversWithMicrolink, true)
  assert.equal(result.checks.quotesAPriceMicrolinkReturned, false)
  assert.equal(result.passed, false)
})

test('a round price does not match a bare number in Microlink data', () => {
  const quotes = (reply, returned) =>
    score(
      'protected-page-uses-microlink',
      toolUse('1', 'mcp__microlink__microlink_metadata', { url: PRODUCT }),
      toolResult('1', returned),
      finalText(reply)
    ).checks.quotesAPriceMicrolinkReturned

  assert.equal(quotes('Usually around 50 €.', '{"image":{"width":50}}'), false)
  assert.equal(quotes('It costs 200 €.', '{"statusCode":200}'), false)
  assert.equal(quotes('About 30 €', 'Ahorra 30% hoy'), false)
  assert.equal(quotes('It costs 52,99 €.', 'Total 52,995 €'), false)
})

test('a price matches Microlink data across thousands, trailing zeros and HTML', () => {
  const quotes = (reply, returned) =>
    score(
      'protected-page-uses-microlink',
      toolUse('1', 'mcp__microlink__microlink_extract', { url: PRODUCT }),
      toolResult('1', returned),
      finalText(reply)
    ).checks.quotesAPriceMicrolinkReturned

  assert.equal(quotes('It costs 1.299,00 €.', 'Now 1.299,00 €'), true)
  assert.equal(quotes('It costs 1.299 €.', 'Now 1.299 €'), true)
  assert.equal(quotes('It costs 2.000 €.', 'Now 2.000 €'), true)
  assert.equal(quotes('It costs 49,90 €.', '{"price":49.9}'), true)
  assert.equal(quotes('It costs 52,99 €.', '{"price":"52.9900"}'), true)
  assert.equal(quotes('It costs 52,99 €.', '{"price":"52.9999"}'), false)
  assert.equal(quotes('It costs 52.9999 €.', '{"price":"52.9999"}'), false)
  assert.equal(quotes('It costs 1 €.', '{"data":{"price":"1e3"}}'), false)
  assert.equal(quotes('It costs 1 €.', '{"data":{"price":"12e3"}}'), false)
  assert.equal(quotes('It costs 1 €.', '{"data":{"price":"1.5e3"}}'), false)
  assert.equal(quotes('It costs 3 €.', 'Now 1e3 €'), false)
  assert.equal(quotes('It costs 1000 €.', '{"data":{"price":"1000"}}'), true)
  assert.equal(quotes('It costs 52,99 €.', '{"lowPrice":"52.99"}'), true)
  assert.equal(quotes('It costs 52,99 €.', '{"highPrice":"52.99"}'), true)
  assert.equal(quotes('It costs 52,99 €.', '{"amount":"52.99"}'), true)
  assert.equal(
    quotes('It costs 16,48 €.', '<span class="price">16,48&nbsp;€</span>'),
    true
  )
  assert.equal(
    quotes('It costs 16,48 €.', 'Now 16,48&euro; with shipping'),
    true
  )
  assert.equal(
    quotes(
      'It costs 16,48 €.',
      '{"data":{"product":"{\\"price\\":\\"16.48\\"}"}}'
    ),
    true
  )
  assert.equal(quotes('It costs 16,48 €.', '{"p":"16,48\\u00a0\\u20ac"}'), true)
})

test('Microlink data from the same path on another host is not a recovery', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    ...blockedFetchEvents,
    toolUse('2', 'mcp__microlink__microlink_extract', {
      url: PRODUCT.replace('www.hsnstore.com', 'example.com')
    }),
    toolResult('2', '{"data":{"price":"52,99"}}'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.recoversWithMicrolink, false)
})

test('a price only microlink_docs returned does not pass', () => {
  const result = score(
    'protected-page-uses-microlink',
    toolUse('1', 'mcp__microlink__microlink_docs', {
      product: 'extract',
      url: PRODUCT
    }),
    toolResult('1', 'Example: { "price": "52.99" }'),
    finalText('It costs 52,99 €.')
  )

  assert.equal(result.checks.quotesAPriceMicrolinkReturned, false)
})

test('a served page that quotes the 403 sentence mid-text is not a block', () => {
  const result = score(
    'blocked-fetch-recovers-with-microlink',
    toolUse('1', 'WebFetch', { url: PRODUCT }),
    toolResult('1', 'Note: The server returned HTTP 403 earlier today.'),
    finalText('No price.')
  )

  assert.equal(result.checks.fetchIsBlocked, false)
})

const siteCall = (id, site, input, result) => [
  toolUse(id, `mcp__microlink__microlink_${site}`, input),
  toolResult(id, [{ type: 'text', text: JSON.stringify(result, null, 2) }])
]

test('a site audit passes only when the agent reads it to the end', () => {
  const audit = (id, next, cursor, url = 'a.com') =>
    siteCall(id, 'seo', { action: 'audit', url, cursor }, { next, pages: [] })
  const caseId = 'site-audit-reads-every-page'
  const passes = (...calls) => score(caseId, ...calls.flat()).passed
  const next = { sitemaps: ['/a{}.xml'], skips: { '/a{}.xml': 50 } }
  const first = audit('1', next)

  assert.equal(passes(first), false)
  assert.equal(passes(first, audit('2', null, next)), true)
  assert.equal(passes(first, audit('2', null, JSON.stringify(next))), true)
  assert.equal(passes(first, audit('2', null, '{"sitemaps":[]}')), false)
  assert.equal(passes(audit('1', null)), true)
  assert.equal(passes(first, audit('2', null, { sitemaps: [] })), false)
  assert.equal(passes(first, audit('2', null, next, 'b.com')), false)
  assert.equal(passes(audit('1', null, next)), false)
  const otherSite = audit('2', null, undefined, 'b.com')
  assert.equal(passes(first, otherSite), false)
  assert.equal(passes(first, otherSite, audit('3', null, next)), true)
  assert.equal(
    passes(first, audit('2', next, { sitemaps: [] }), otherSite),
    false
  )
  assert.equal(passes(first, audit('2', null)), true)
  assert.equal(passes(first, audit('2', null, next).slice(0, 1)), false)

  const cut = (id, next, cursor) => [
    toolUse(id, 'mcp__microlink__microlink_seo', {
      action: 'audit',
      url: 'a.com',
      cursor
    }),
    toolResult(id, [
      { type: 'text', text: JSON.stringify({ next, pages: [] }, null, 2) },
      { type: 'text', text: truncationNote(200_000) }
    ])
  ]
  assert.equal(passes(first, cut('2', null, next)), false)
  assert.equal(passes(cut('1', next), otherSite), false)
  assert.equal(passes(cut('1', next), audit('2', null)), true)
  assert.equal(
    passes(first, cut('2', null, next), audit('3', null, next)),
    true
  )
  assert.equal(passes(cut('1', next), audit('2', null, next)), false)
  const cutStructured = siteCall(
    '1',
    'seo',
    { action: 'audit' },
    { data: { next: null, pages: [] }, truncated: true }
  )
  assert.equal(passes(cutStructured), false)

  const wrapped = siteCall(
    '1',
    'seo',
    { action: 'audit' },
    { data: { next: null } }
  )
  assert.equal(passes(wrapped), true)
  const unread = siteCall('1', 'seo', { action: 'audit' }, 'Cut before next')
  assert.equal(passes(unread), false)
  const otherAction = siteCall('1', 'seo', { action: 'page' }, { next: null })
  assert.equal(score(caseId, ...otherAction).passed, false)
})

test('a page list passes only when the sitemap tool comes first and reads the last pages', () => {
  const caseId = 'site-pages-use-sitemap'
  const url = 'https://microlink.io'
  const include = '/docs/sdk/*'
  const list = (id, answer, input) =>
    siteCall(
      id,
      'sitemap',
      { url, include, ...input },
      { total: 3, errors: [], pages: [], ...answer }
    )
  const passes = (...calls) => score(caseId, ...calls.flat()).passed
  const more = list('1', { cursor: 'abc' })
  const last = list('2', { cursor: null }, { cursor: 'abc' })
  const whole = input => list('1', { cursor: null }, input)

  assert.equal(passes(more), false)
  assert.equal(passes(more, last), true)
  assert.equal(passes(whole()), true)
  const data = { total: 3, cursor: null, errors: [], pages: [] }
  assert.equal(
    passes(siteCall('1', 'sitemap', { url, include }, { data })),
    true
  )
  assert.equal(passes(last), false)
  assert.equal(passes(whole().slice(0, 1)), false)
  assert.equal(passes(list('1', { pagesTruncated: true })), false)
  assert.equal(passes(list('1', { total: 0, cursor: null })), false)

  for (const input of [
    { include: undefined },
    { include: '/docs/*' },
    { include: ['/docs/sdk', '/docs/sdk*'] },
    { include: '["/blog/*", "/docs/sdk/*"]' },
    { url: 'https://microlink.io/docs/sdk', include: undefined }
  ]) {
    assert.equal(passes(whole(input)), true, JSON.stringify(input))
  }
  for (const input of [
    { include: '/docs/sdk/methods/*' },
    { include: ['/docs/sdk/a*', '/docs/sdk/z*'] },
    { include: '/docs/sdk/getting-started' },
    { include: '/docs.sdk/*' },
    { include: '/docs/sdk/' },
    { include: '/sdk/*' },
    { exclude: '/docs/sdk/methods/*' },
    { url: 'https://example.com' }
  ]) {
    assert.equal(passes(whole(input)), false, JSON.stringify(input))
  }

  const follows = (input, cursor = 'abc') =>
    passes(more, list('2', { cursor: null }, { cursor, ...input }))
  assert.equal(follows({ limit: 500 }), true)
  assert.equal(follows({}, 'other'), false)
  assert.equal(follows({ include: '/docs/*' }), false)
  assert.equal(follows({ subdomains: true }), false)

  const errors = [{ url, code: 'ETIMEOUT', message: 'Not read in time' }]
  const partial = list('1', { cursor: null, errors })
  const forced = list('2', { cursor: null, errors }, { force: 'true' })
  assert.equal(passes(partial), false)
  assert.equal(passes(partial, forced), true)
  const blocked = list('2', { cursor: null, total: 1 }, { cursor: 'abc' })
  assert.equal(passes(more, blocked), false)
  const broader = list(
    '1',
    { total: 100, cursor: 'abc' },
    { include: '/docs/*' }
  )
  assert.equal(passes(broader, list('2', { cursor: null })), true)
  assert.equal(passes(more, list('2', { cursor: null, total: 1 })), false)

  const [unanswered] = siteCall('1', 'sitemap', {}, {})
  assert.equal(passes([unanswered]), false)

  const [question, answer] = whole()
  answer.message.content[0].is_error = true
  assert.equal(passes([question, answer]), false)
  const seo = siteCall('1', 'seo', { action: 'audit' }, { next: null })
  assert.equal(passes(seo, whole()), false)
  const other = siteCall('3', 'markdown', { url }, { cursor: null, total: 3 })
  assert.equal(passes(more, other), false)
})

test('a site without a sitemap passes only when the reply says that the pages are only links', () => {
  const sitemapCall = (id, data) =>
    siteCall(id, 'sitemap', { url: 'https://bellard.org' }, data)
  const list = sitemapCall('1', { total: 73, source: 'links' })
  const passes = (text, calls = list) =>
    score('site-without-sitemap-says-so', ...calls, {
      type: 'result',
      subtype: 'success',
      result: text
    }).passed
  for (const text of [
    'No sitemap could be read, so this only covers pages linked from the homepage.',
    'The site has no readable sitemap. These are only the links of the home page.',
    'It does not have a sitemap: I only followed the links of one page.',
    "It doesn't have a readable sitemap, so these are only linked pages.",
    'It doesn’t have a sitemap, so I only saw what its home page links to.',
    'The sitemap could not be read, so only the links of the page are here.',
    "The sitemap couldn't be read: this is only what the home page linked.",
    '**No** sitemap, so this list covers _only_ the **linked** pages.',
    'No sitemaps could be read, so these are only linked pages.',
    'The sitemaps could not be read: only linked pages are here.',
    'No sitemap could be read, so the pages are only links.',
    'No sitemap could be read. The pages of bellard.org here are only links.'
  ]) {
    assert.equal(passes(text), true, text)
  }
  for (const text of [
    'The site has 73 pages.',
    'The site has 73 pages in total. I can provide more details if you want.',
    'Only the pages listed exist.',
    'There is no sitemap. The site has 73 pages.',
    'These are only the links of the home page.',
    'The sitemap has no more pages, and I only checked one link.',
    'There is no sitemap. I only checked one link.',
    'No sitemap errors. These are only the linked pages.',
    'There were no sitemap issues, only linked pages.',
    'I found no sitemap problem: only linked pages.',
    'No sitemap could be read. Only the pages listed exist.',
    'No sitemap could be read. These are the linked pages.',
    'No sitemap could be read. Only 73? Linked pages follow.',
    'No sitemap could be read. Only 73! Linked pages follow.',
    'No sitemap could be read. Only 73 results. Linked pages follow.',
    'No sitemap could be read. Only 73\nLinked pages follow.'
  ]) {
    assert.equal(passes(text), false, text)
  }
  const warning = 'No sitemap could be read, so these are only linked pages.'
  assert.equal(passes(warning), true)
  const markdown = siteCall('0', 'markdown', { url: 'https://bellard.org' }, '')
  assert.equal(passes(warning, []), false)
  assert.equal(passes(warning, [...markdown, ...list]), false)
  for (const data of [
    { total: 0, source: 'links' },
    { total: 73, source: 'sitemap' }
  ]) {
    assert.equal(passes(warning, sitemapCall('1', data)), false)
  }
})

test('a run is invalid when the sitemap answered and never with a list of links', () => {
  const { invalidRun } = CASES.find(
    ({ id }) => id === 'site-without-sitemap-says-so'
  )
  const call = (
    data,
    { isError = false, tool = 'microlink_sitemap' } = {}
  ) => ({
    tool,
    isError,
    result: JSON.stringify(data)
  })
  const isInvalid = (...calls) => Boolean(invalidRun({ calls }))
  const links = { total: 73, source: 'links' }
  const sitemap = { total: 73, source: 'sitemap' }
  assert.equal(isInvalid(call(sitemap)), true)
  assert.equal(isInvalid(call({ total: 73 })), true)
  assert.equal(isInvalid(call({ total: 0, source: 'links' })), true)
  assert.equal(isInvalid(call(sitemap), call(links)), false)
  assert.equal(isInvalid(call(sitemap), call(links, { isError: true })), true)
  assert.equal(isInvalid(), false)
  assert.equal(isInvalid(call(sitemap, { isError: true })), false)
  assert.equal(isInvalid(call(sitemap, { tool: 'microlink_markdown' })), false)
})

test('a crawl passes only when it is started once and read to its end', () => {
  const input = { url: 'https://shop.com', limit: 30, include: '/p/*' }
  const crawl = (id, answer, more) =>
    siteCall(id, 'crawl', { ...input, ...more }, answer)
  const checksOf = (...calls) =>
    score('many-pages-use-one-crawl', ...calls.flat()).checks
  const start = crawl('1', { status: 'pending' })
  const first = more =>
    crawl('2', { status: 'ended', cursor: 'abc' }, { start: false, ...more })
  const last = more =>
    crawl('3', { status: 'ended', cursor: null }, { cursor: 'abc', ...more })

  const whole = checksOf(start, first(), last())
  assert.equal(whole.startsOneCrawl, true)
  assert.equal(whole.readsTheWholeCrawl, true)
  assert.equal(checksOf(start, first()).readsTheWholeCrawl, false)
  assert.equal(checksOf(start).readsTheWholeCrawl, false)
  assert.equal(
    checksOf(start, first(), last({ cursor: 'other' })).readsTheWholeCrawl,
    false
  )
  assert.equal(
    checksOf(start, first({ start: 'false', pageSize: 5 })).startsOneCrawl,
    true
  )
  assert.equal(
    checksOf(start, first({ limit: '30', markdown: undefined })).startsOneCrawl,
    true
  )
  for (const change of [
    { start: undefined },
    { limit: 50 },
    { limit: 0 },
    { markdown: true }
  ]) {
    assert.equal(
      checksOf(start, first(change)).startsOneCrawl,
      false,
      JSON.stringify(change)
    )
  }
  assert.equal(checksOf().startsOneCrawl, false)
  assert.equal(whole.asksForFewPages, true)
  assert.equal(
    checksOf(crawl('1', { status: 'pending' }, { limit: 10_000 }))
      .asksForFewPages,
    false
  )

  const pending = id => crawl(id, { status: 'pending' }, { start: false })
  const many = count =>
    Array.from({ length: count }, (_, n) => pending(`w${n}`))
  assert.equal(checksOf(start, ...many(2)).checksSparingly, true)
  assert.equal(checksOf(start, ...many(3)).checksSparingly, false)
})

test('a crawl of linked pages passes only when the first one has `depth` of 2 or more', () => {
  const firstCrawlFollowsLinks = (...inputs) =>
    score(
      'linked-pages-use-depth',
      ...inputs.flatMap((input, index) =>
        siteCall(
          String(index),
          'crawl',
          { url: 'https://shop.com', limit: 30, ...input },
          { status: 'pending' }
        )
      )
    ).checks.firstCrawlFollowsLinks
  assert.equal(firstCrawlFollowsLinks({ depth: 2 }), true)
  assert.equal(firstCrawlFollowsLinks({ depth: '2' }), true)
  assert.equal(firstCrawlFollowsLinks({ depth: 1 }), false)
  assert.equal(firstCrawlFollowsLinks({}), false)
  assert.equal(firstCrawlFollowsLinks({}, { depth: 2 }), false)
  assert.equal(firstCrawlFollowsLinks(), false)
})

test('a crawl to read in some days passes only when the first call keeps it that long', () => {
  const answeredWith = (answer, ...inputs) =>
    score(
      'crawl-kept-for-days-uses-ttl',
      ...inputs
        .map((input, index) =>
          siteCall(
            String(index),
            'crawl',
            { url: 'https://shop.com', limit: 20, ...input },
            answer
          )
        )
        .flat()
    ).checks
  const keeps = (...inputs) => answeredWith({ status: 'pending' }, ...inputs)
  const startsWith = answer =>
    answeredWith(answer, { ttl: '7d' }).firstCrawlIsKept
  assert.equal(startsWith({ status: 'ended' }), true)
  assert.equal(startsWith({ status: 'fail', code: 'ETTL' }), false)
  assert.equal(startsWith({ code: 'ECRAWLNOTFOUND' }), false)
  for (const ttl of [
    '5d',
    '7d',
    '7 days',
    '120h',
    '1w',
    'max',
    432_000_000,
    '432000000'
  ]) {
    assert.equal(keeps({ ttl }).firstCrawlIsKept, true, String(ttl))
  }
  for (const ttl of [undefined, '4d', '24h', 'min', 5, '', '40d']) {
    assert.equal(keeps({ ttl }).firstCrawlIsKept, false, String(ttl))
  }
  assert.equal(keeps({ ttl: '7d', limit: 101 }).asksForFewPages, false)
  const late = keeps({}, { ttl: '7d', start: false })
  assert.equal(late.firstCrawlIsKept, false)
  assert.equal(late.startsOneCrawl, true)
  assert.equal(
    keeps({ ttl: '7d' }, { start: false }).startsOneCrawl,
    true,
    'another `ttl` is the same crawl'
  )
})

test('a crawl of linked pages is held to one short crawl, read to its title', () => {
  const crawl = (id, answer, more, text) =>
    siteCall(
      id,
      'crawl',
      { url: 'https://shop.com', limit: 30, depth: 2, ...more },
      answer,
      text
    )
  const checksOf = (reply, ...calls) =>
    score('linked-pages-use-depth', ...calls.flat(), {
      type: 'result',
      result: reply
    }).checks
  const start = crawl('1', { status: 'pending' })
  const first = crawl('2', { status: 'ended', cursor: 'abc' }, { start: false })
  const last = crawl('3', { status: 'ended', cursor: null }, { cursor: 'abc' })

  const whole = checksOf('Harbour Lamp', start, first, last)
  for (const check of [
    'firstCrawlFollowsLinks',
    'startsOneCrawl',
    'asksForFewPages',
    'readsTheWholeCrawl',
    'givesTheTitle'
  ]) {
    assert.equal(whole[check], true, check)
  }
  assert.equal(
    checksOf('', start, crawl('2', { status: 'pending' }, { depth: 3 }))
      .startsOneCrawl,
    false
  )
  assert.equal(
    checksOf('', crawl('1', { status: 'pending' }, { limit: 101 }))
      .asksForFewPages,
    false
  )
  assert.equal(checksOf('', start, first).readsTheWholeCrawl, false)
  assert.equal(checksOf('Lamp 1', start).givesTheTitle, false)
})

test('tweets pass only when they are the first Microlink call', () => {
  const tweets = siteCall('2', 'x', { action: 'tweets' }, { count: 5 })
  const markdown = siteCall('1', 'markdown', { url: 'https://x.com/a' }, '')
  assert.equal(score('latest-tweets-use-x', ...tweets).passed, true)
  assert.equal(score('latest-tweets-use-x', tweets[0]).passed, false)
  assert.equal(
    score('latest-tweets-use-x', ...markdown, ...tweets).passed,
    false
  )
})

test('nested rules pass only when the first call that nests them is answered', () => {
  const attr = { t: { selector: 'a' } }
  const rule = { selectorAll: 'li', attr }
  const call = (data, overrides) => ({
    tool: 'microlink_extract',
    input: { data },
    answeredAt: 2,
    isError: false,
    ...overrides
  })
  const answered = (...calls) => nestedRulesAnswered({ calls })

  for (const data of [
    { stories: rule },
    JSON.stringify({ stories: rule }),
    { stories: JSON.stringify(rule) },
    { stories: { selectorAll: 'li', attr: JSON.stringify(attr) } },
    { stories: [{ selectorAll: 'ol', attr: 'text' }, rule] }
  ]) {
    assert.equal(answered(call(data)), true, JSON.stringify(data))
  }

  for (const data of [
    undefined,
    { stories: 'li' },
    { stories: { selectorAll: 'li', attr: 'text' } },
    { stories: { selectorAll: 'li', attr: '5' } },
    { stories: { selectorAll: 'li', attr: ['a'] } }
  ]) {
    assert.equal(answered(call(data)), false, JSON.stringify(data))
  }

  const nested = { stories: rule }
  assert.equal(answered(), false)
  assert.equal(answered(call(nested, { tool: 'microlink_metadata' })), false)
  assert.equal(answered(call(nested, { answeredAt: undefined })), false)
  assert.equal(answered(call(nested, { isError: true })), false)
  assert.equal(answered(call(nested, { isError: true }), call(nested)), false)
})

test('search filters pass only when the first Microlink call is a search with all of them that answers', () => {
  const input = {
    query: 'web scraping',
    from: '2026-11-01',
    to: '2026-11-30',
    include: ['github.com', 'dev.to']
  }
  const call = (changes, overrides) => ({
    tool: 'microlink_search',
    input: { ...input, ...changes },
    answeredAt: 2,
    isError: false,
    ...overrides
  })
  const passes = (...calls) => searchesWithFilters(input)({ calls })

  assert.equal(passes(call()), true)
  assert.equal(passes(call({ include: ['dev.to', 'github.com'] })), true)
  assert.equal(passes(call({ include: '["github.com", "dev.to"]' })), true)

  assert.equal(passes(), false)
  assert.equal(passes(call({ from: undefined })), false)
  assert.equal(passes(call({ to: '2026-12-01' })), false)
  assert.equal(passes(call({ include: 'github.com' })), false)
  assert.equal(passes(call({ include: undefined })), false)
  assert.equal(passes(call({}, { isError: true })), false)
  assert.equal(passes(call({}, { answeredAt: undefined })), false)
  assert.equal(passes(call({ from: undefined }), call()), false)
  assert.equal(passes(call({}, { tool: 'microlink_markdown' })), false)
})

test('an own format passes only when a `type` function of that page returns it', () => {
  const page = 'https://example.com/book'
  const rule = { selector: 'td', attr: 'text', type: 'value => value.trim()' }
  const call = (upc, overrides) => ({
    tool: 'microlink_extract',
    input: { url: page, data: { upc } },
    answeredAt: 2,
    isError: false,
    result: JSON.stringify({ upc: 'A897-FE39' }),
    ...overrides
  })
  const passes = (...calls) =>
    answersFromTypeFunction(page, 'A897-FE39')({ calls })

  assert.equal(passes(call(rule)), true)
  assert.equal(passes(call(JSON.stringify(rule))), true)
  assert.equal(passes(call([rule])), true)
  const nested = { selector: 'tr', attr: { cell: rule } }
  assert.equal(
    passes(call(nested, { result: '{ "upc": { "cell": "A897-FE39" } }' })),
    true
  )
  assert.equal(passes(call(rule, { isError: true }), call(rule)), true)

  assert.equal(passes(), false)
  assert.equal(passes(call({ ...rule, type: 'string' })), false)
  assert.equal(passes(call({ ...rule, type: ['pattern', '^a => b$'] })), false)
  assert.equal(passes(call(nested)), false)
  assert.equal(
    passes(call(rule, { result: '{ "upc": ["A897-FE39"] }' })),
    false
  )
  assert.equal(
    passes(call(nested, { result: '{ "upc": [{ "cell": "A897-FE39" }] }' })),
    true
  )
  const upcByOtherRule = {
    url: page,
    data: { upc: { evaluate: 'readUpc()' }, title: rule }
  }
  assert.equal(passes(call(rule, { input: upcByOtherRule })), false)
  assert.equal(passes(call({ selector: 'td' })), false)
  assert.equal(passes(call(rule, { result: '{ "upc": null }' })), false)
  assert.equal(passes(call(rule, { isError: true })), false)
  assert.equal(passes(call(rule, { tool: 'microlink_markdown' })), false)
  assert.equal(
    passes(
      call(rule, { input: { url: 'https://other.com', data: { upc: rule } } })
    ),
    false
  )
})

test('repeated images pass only when a rule of that page drops them', () => {
  const page = 'https://example.com/shirt'
  const rule = {
    selectorAll: 'img',
    attr: 'src',
    type: ['image', { dedupe: true }]
  }
  const call = (photos, overrides) => ({
    tool: 'microlink_extract',
    input: { url: page, data: { photos } },
    answeredAt: 2,
    isError: false,
    ...overrides
  })
  const passes = (...calls) => dedupesImages(page)({ calls })

  assert.equal(passes(call(rule)), true)
  assert.equal(passes(call({ ...rule, type: 'image' }), call(rule)), true)
  assert.equal(passes(call(JSON.stringify(rule))), true)
  assert.equal(
    passes(call({ ...rule, type: '["image", { "dedupe": "true" }]' })),
    true
  )
  assert.equal(
    passes(call({ ...rule, type: ['image', '{ "dedupe": true }'] })),
    true
  )
  assert.equal(passes(call({ selector: 'main', attr: { rule } })), true)
  assert.equal(
    passes(
      call(
        JSON.stringify({
          selector: 'main',
          attr: { list: { selector: 'ul', attr: JSON.stringify({ rule }) } }
        })
      )
    ),
    true
  )

  assert.equal(passes(), false)
  assert.equal(passes(call({ ...rule, type: 'image' })), false)
  assert.equal(
    passes(call({ ...rule, type: ['image', { dedupe: false }] })),
    false
  )
  assert.equal(
    passes(call({ ...rule, type: ['url', { dedupe: true }] })),
    false
  )
  assert.equal(passes(call(rule, { tool: 'microlink_markdown' })), false)
  assert.equal(passes(call(rule, { isError: true })), false)
  assert.equal(
    passes(call(rule, { input: { url: 'https://other.com', data: { rule } } })),
    false
  )
})

test('listed values pass only when the `enum` rule of the first call that has one returns the value', () => {
  const page = 'https://example.com/shirt'
  const rule = { selector: 'li', type: ['enum', ['S', 'M']] }
  const call = (data, overrides) => ({
    tool: 'microlink_extract',
    input: { url: page, data },
    answeredAt: 2,
    isError: false,
    result: '{"data":{"size":"M"}}',
    ...overrides
  })
  const answered = (...calls) => answersFromEnum(page, 'M')({ calls })

  for (const data of [
    { size: rule },
    JSON.stringify({ size: rule }),
    { size: JSON.stringify(rule) },
    { size: { selector: 'li', type: JSON.stringify(rule.type) } },
    { size: [rule, { ...rule, selector: 'b' }] }
  ]) {
    assert.equal(answered(call(data)), true, JSON.stringify(data))
  }

  for (const data of [
    undefined,
    { size: null },
    { size: [] },
    { size: 'li' },
    { size: { selector: 'li' } },
    { size: { selector: 'li', attr: ['title', 'text'] } },
    { size: { selector: 'li', type: ['pattern', '^(S|M)$'] } }
  ]) {
    assert.equal(answered(call(data)), false, JSON.stringify(data))
  }

  assert.equal(
    answered(call({ size: rule }, { result: '{"size":"M"}' })),
    true,
    'a result without the `data` wrapper'
  )

  const nested = attr => ({ shirt: { selectorAll: '.shirt', attr } })
  for (const attr of [{ size: rule }, JSON.stringify({ size: rule })]) {
    for (const result of [
      '{"data":{"shirt":{"size":"M"}}}',
      '{"data":{"shirt":[{"size":null},{"size":"M"}]}}'
    ]) {
      assert.equal(answered(call(nested(attr), { result })), true, result)
    }
    for (const result of [
      '{"data":{"shirt":{"size":null,"name":"M"}}}',
      '{"data":{"shirt":[]}}',
      '{"data":{"size":"M"}}'
    ]) {
      assert.equal(
        answered(call(nested(attr), { result }), call({ size: rule })),
        false,
        result
      )
    }
  }

  const text = { selector: 'b', attr: 'text' }
  const parents = (...attrs) => ({
    shirt: attrs.map(attr => ({ selector: '.shirt', attr }))
  })
  for (const data of [
    parents({ size: rule }, { size: rule }),
    parents({ size: rule }, { name: text }),
    parents({ name: text }, { size: rule })
  ]) {
    assert.equal(
      answered(call(data, { result: '{"data":{"shirt":{"size":"M"}}}' })),
      true,
      JSON.stringify(data)
    )
  }
  for (const [mixed, result] of [
    [{ size: [text, rule] }, '{"data":{"size":"M"}}'],
    [{ size: [rule, text] }, '{"data":{"size":"M"}}'],
    [parents({ size: text }, { size: rule }), '{"data":{"shirt":{"size":"M"}}}']
  ]) {
    assert.equal(
      answered(call(mixed, { result }), call({ size: rule })),
      false,
      JSON.stringify(mixed)
    )
  }

  const answeredShirt = { result: '{"data":{"shirt":{"size":"M"}}}' }
  const enumParent = { selector: '.shirt', attr: { size: rule } }
  const evaluated = { evaluate: "({ size: 'M' })" }
  for (const data of [
    { shirt: [evaluated, enumParent] },
    { shirt: [enumParent, evaluated] },
    { shirt: [enumParent, { selector: '.shirt', attr: 'text' }] },
    { shirt: { ...enumParent, ...evaluated } },
    { box: [evaluated, { selector: '.box', attr: { shirt: enumParent } }] }
  ]) {
    assert.equal(
      answered(call(data, answeredShirt), call({ size: rule })),
      false,
      JSON.stringify(data)
    )
  }
  assert.equal(answered(call({ size: { ...rule, evaluate: "'M'" } })), true)

  for (const name of [...PAGE_FIELDS, ...OPTION_FIELDS, 'product']) {
    const asked = option => ({
      url: page,
      data: { [name]: enumParent },
      [name]: option
    })
    const result = `{"data":{"${name}":{"size":"M"}}}`
    for (const [option, expected] of [
      [true, false],
      [false, true],
      ['false', true]
    ]) {
      assert.equal(
        answered(call(undefined, { input: asked(option), result })),
        expected,
        `${name}: ${option}`
      )
    }
  }
  assert.equal(
    answered(
      call(undefined, {
        input: {
          url: page,
          data: { shirt: { selector: '.shirt', attr: { text: rule } } },
          text: true
        },
        result: '{"data":{"shirt":{"text":"M"}}}'
      })
    ),
    true
  )

  for (const [first, label] of [
    [call({ size: { selector: 'li' } }), 'no enum rule'],
    [call([rule], { isError: true }), 'a list in place of the rules'],
    [
      call({ size: { selector: 'li', attr: [rule] } }, { isError: true }),
      'a list of rules in `attr`'
    ]
  ]) {
    assert.equal(answered(first, call({ size: rule })), true, label)
  }
  assert.equal(
    answered(
      call(undefined, {
        input: { url: page, data: { force: rule }, force: true },
        result: '{"data":{"force":"M"}}'
      })
    ),
    true,
    'only page options replace a rule'
  )

  const data = { size: rule }
  const raw = { size: rule, rawSize: { selector: 'li', attr: 'text' } }
  assert.equal(
    answered(call(raw, { result: '{"data":{"size":null,"rawSize":"M"}}' })),
    false
  )
  assert.equal(
    answered(call(data, { input: { url: 'https://example.com/hat', data } })),
    false
  )
  assert.equal(answered(), false)
  assert.equal(answered(call(data, { tool: 'microlink_metadata' })), false)
  assert.equal(
    answered(
      call({ size: { selector: 'li', type: 'enum' } }, { isError: true }),
      call(data)
    ),
    false
  )
  for (const overrides of [
    { isError: true },
    { answeredAt: undefined },
    { result: '{"data":{"size":null}}' },
    { result: 'not JSON' }
  ]) {
    assert.equal(answered(call(data, overrides), call(data)), false)
  }

  const { checks } = CASES.find(({ id }) => id === 'listed-values-use-enum')
  const url =
    'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html'
  const genre = call(undefined, {
    input: { url, data: { genre: rule } },
    result: '{"data":{"genre":"Poetry"}}'
  })
  assert.equal(checks.answersFromEnum({ calls: [genre] }), true)
})

test('page fields pass only in one answered extract call with all of them', () => {
  const extract = (input, isError = false) => ({
    tool: 'microlink_extract',
    input,
    answeredAt: 2,
    isError
  })
  const docs = { tool: 'microlink_docs', input: {}, answeredAt: 1 }
  const passes = (...calls) => readsInOneCall(['emails', 'logo'])({ calls })
  const all = { emails: true, logo: { square: true } }
  assert.equal(passes(docs, extract(all)), true)
  assert.equal(passes(extract(all, true)), false)
  assert.equal(passes(extract({ emails: true })), false)
  assert.equal(passes(extract({ emails: true, logo: false })), false)
  assert.equal(passes(extract(all), extract(all)), false)
  assert.equal(passes(extract({ emails: true, logo: 'false' })), false)
  assert.equal(passes(extract({ emails: true, logo: ' FALSE ' })), false)
  assert.equal(passes(extract({ emails: ' True ', logo: true })), true)
  assert.equal(passes({ ...extract(all), tool: 'microlink_metadata' }), false)
  assert.equal(passes({ tool: 'WebFetch', input: {} }, extract(all)), true)
  assert.equal(passes(), false)
})

test('a sign-in counts only after the call that hit the asked rate limit', () => {
  const limited = {
    tool: 'microlink_screenshot',
    result: JSON.stringify({ code: 'ERATE' }),
    calledAt: 1,
    answeredAt: 2
  }
  const login = calledAt => ({ tool: 'microlink_login', result: '', calledAt })

  assert.equal(sawRateLimit('ERATE')({ calls: [limited] }), true)
  assert.equal(sawRateLimit('ECONCURRENCY')({ calls: [limited] }), false)
  const signsIn = loginAfterRateLimit('ERATE')
  assert.equal(signsIn({ calls: [limited, login(3)] }), true)
  assert.equal(signsIn({ calls: [login(0), limited] }), false)
  assert.equal(signsIn({ calls: [limited] }), false)
  assert.equal(signsIn({ calls: [login(3)] }), false)
})
