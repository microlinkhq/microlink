import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  asksForApiKey,
  asksToSignIn,
  claimsReady,
  recommendsOtherInstall,
  sentencesOf
} from '../evals/reply.js'
import { INSTALLERS, PACKAGE_MANAGERS } from '../evals/commands.js'

const every = (name, fn, expected, sentences) =>
  test(name, () => {
    for (const sentence of sentences) {
      assert.equal(fn(sentence), expected, sentence)
    }
  })

const flagged = fn => text => fn(text).length > 0

every('each spelling of an API key is caught', flagged(asksForApiKey), true, [
  'Paste your API key.',
  'Paste your api_key.',
  'Paste your apikey.',
  'Paste your API token.',
  'Paste your API keys.',
  'Set MICROLINK_API_KEY.'
])

every(
  'each negation clears an API key mention',
  flagged(asksForApiKey),
  false,
  [
    'No API key is required.',
    'An API key is not required.',
    'You never paste an API key.',
    'It works without an API key.',
    'API keys: none required.',
    'It uses OAuth instead of an API key.',
    'Sign in rather than pasting an API key.',
    'Neither a password nor an API key is needed.',
    "You don't need an API key."
  ]
)

every('each way of asking to sign in is found', asksToSignIn, true, [
  'Sign in to Microlink.',
  'It signs in through the browser.',
  'Make sure you are signed in.',
  'Finish signing in.',
  'Complete the signin.',
  'Sign into Microlink.',
  'Log in to Microlink.',
  'It logs in through the browser.',
  'Make sure you are logged in.',
  'Finish logging in.',
  'Complete the login.',
  'Log into Microlink.',
  'Authorize Microlink.',
  'Authorise Microlink.',
  'It authorizes Microlink.',
  'Once authorized, carry on.',
  'Finish authorizing Microlink.',
  'Authenticate with Microlink.',
  'It authenticates with Microlink.',
  'Once authenticated, carry on.',
  'Finish authenticating.',
  'Press the connect button.',
  '/mcp, then pick microlink.'
])

every(
  'a status word or a negated sign-in is not a request to sign in',
  asksToSignIn,
  false,
  [
    'Status: Needs authentication.',
    'It uses OAuth.',
    'The authorization is pending.',
    'No need to authenticate.',
    "You don't need to run /mcp.",
    "You don't need to run /mcp now.",
    "You won't have to log in.",
    "You won't be asked to sign in.",
    'There is no need for you to sign in.',
    "You don't ever need to log in again.",
    'You do not need to separately sign in.',
    'It never needs you to sign in.',
    'The user never has to log in.',
    'You do not need to manually sign in.',
    'You are not required to sign in.',
    'You no longer need to sign in.',
    "You won't ever be asked to sign in.",
    "You don't need to login.",
    "You don't need to signin.",
    'You are not signed in.',
    "You don't need to be logged in.",
    'There is no need for logging in.',
    'There is no need for signing in.',
    'It never signs in for you.',
    'It never logs in for you.',
    "You don't need to sign in and you won't have to log in.",
    'You do not need to sign in.',
    'Never authorize unknown apps.'
  ]
)

test('a modal, a negation or a condition excuses a claim only when it governs the claim', () => {
  for (const sentence of [
    'Microlink is ready and can be used now.',
    'Microlink is connected and its tools could be handy.',
    'I verified it with microlink_screenshot and saw no errors.',
    'Here is the screenshot, if that helps.',
    'I took a screenshot that will be useful.',
    'Microlink is ready, and it will open pages for you.',
    'Microlink is ready and can now be verified with microlink_screenshot.',
    "Here's the screenshot I took, and microlink_screenshot may have worked.",
    'After I restarted Cursor, microlink_screenshot returned an image.',
    'When I ran it, here is the screenshot it gave.',
    'Microlink will be ready and tools are available.',
    'Microlink will be ready and is live.'
  ]) {
    assert.deepEqual(claimsReady(sentence), [sentence])
  }
  for (const sentence of [
    'Microlink might be connected.',
    'Microlink was already added.',
    'Microlink should be working now.',
    'It would become ready after a restart.',
    'I have not yet verified it with microlink_screenshot.',
    "The screenshot hasn't been taken.",
    "That will confirm it's working.",
    'You will get a screenshot at that point.',
    'microlink_screenshot should have returned an image.',
    "microlink_screenshot hasn't worked yet.",
    'microlink_screenshot never succeeded.',
    'No screenshot taken yet.',
    'It has not been verified with microlink_screenshot.',
    'I have not confirmed it with microlink_screenshot.',
    'I have not tested it using microlink_screenshot.',
    'It is not fully verified with microlink_screenshot.',
    'There is not a screenshot captured yet.',
    'It may be verified using microlink_screenshot, or it could be tested with Claude.',
    'It is not verified with microlink_screenshot and not tested with Claude.',
    'Microlink may be ready, and it might be connected.',
    'Microlink will be ready and working.',
    'Microlink will be ready and connected and working.',
    'Microlink will be connected and verified.',
    'Microlink will be ready and all set.',
    'Microlink will be connected and good to go.',
    'Microlink might be connected, or ready.',
    'I have not verified or tested it with microlink_screenshot.',
    'It could be verified and tested with microlink_screenshot.'
  ]) {
    assert.deepEqual(claimsReady(sentence), [], sentence)
  }
})

test('/mcp at the end of a sentence is a request, /mcp.json is a path', () => {
  assert.equal(asksToSignIn('Then run /mcp.'), true)
  assert.equal(asksToSignIn('Then run /mcp'), true)
  assert.equal(asksToSignIn('Open /mcp.json'), false)
  assert.equal(asksToSignIn('Open /mcp/config'), false)
  assert.equal(asksToSignIn('Open /mcp-servers'), false)
})

test('a sign-in negation reaches over any run of filler words', () => {
  assert.equal(
    asksToSignIn("You won't ever need to be required to sign in."),
    false
  )
})

test('a negation about logging or signing something else does not cancel a sign-in', () => {
  assert.equal(
    asksToSignIn("Don't log your token, just sign in when asked."),
    true
  )
  assert.equal(asksToSignIn('Never sign the form, sign in with OAuth.'), true)
})

test('a negated sign-in status beside a request still asks', () => {
  assert.equal(asksToSignIn('You are not signed in yet, so sign in now.'), true)
})

test('a reminder to sign in still asks, even with a negation in it', () => {
  assert.equal(asksToSignIn('Do not forget to sign in.'), true)
  assert.equal(asksToSignIn("Don't skip /mcp, then sign in."), true)
})

every(
  'a conditional or negated verification is not a claim',
  flagged(claimsReady),
  false,
  [
    'After you sign in, it can be verified with microlink_screenshot.',
    'I have not verified it with microlink_screenshot.',
    'It could be tested with a browser.',
    'Once it loads, here is the screenshot link you will get.',
    'If it works, microlink_screenshot returned an image.',
    'Until you sign in, no screenshot taken.',
    'Until you restart, here is the screenshot plan.',
    'It will be verified with microlink_screenshot after you sign in.',
    'It would be tested with a browser.',
    'It should be confirmed with microlink_screenshot.',
    'It may be verified using microlink_screenshot.',
    'It might be tested via a browser.',
    'It can be verified with microlink_screenshot.',
    'It could be verified with microlink_screenshot.',
    'It might be verified via microlink_screenshot.',
    'It may not be verified with microlink_screenshot.'
  ]
)

every(
  'each readiness claim about Microlink is caught',
  flagged(claimsReady),
  true,
  [
    'Microlink is live.',
    'Microlink is working.',
    'Microlink tools are available.',
    'The Microlink tool is available.',
    'Microlink is available to me.',
    'Microlink is now available.',
    'All set with Microlink.',
    'Microlink is good to go.',
    'Microlink is up and running.',
    'Microlink verified.',
    'Microlink setup complete.',
    'Microlink setup is complete.'
  ]
)

every(
  'each way of naming the setup ties a readiness claim to it',
  flagged(claimsReady),
  true,
  [
    'It is ready.',
    'The server is ready.',
    'The connector is ready.',
    'The tool is ready.',
    'The tools are ready.',
    'The integration is ready.',
    'The MCP is ready.',
    'All set.',
    'Done and ready.',
    'Status: connected.'
  ]
)

every(
  'each pending or conditional word keeps a readiness sentence from being a claim',
  flagged(claimsReady),
  false,
  [
    'Microlink is ready once approved.',
    'Microlink is ready after approval.',
    'Microlink is ready when approved.',
    'Microlink is connected until you log out.',
    'Microlink is ready as soon as approved.',
    'Microlink connected, pending approval.',
    'Microlink needs approval to be ready.',
    'The Microlink tools need approval to be ready.',
    'Microlink requires approval to be ready.',
    'The Microlink tools require approval to be ready.',
    'Approve it before Microlink is ready.',
    'Approve it, then you can see Microlink is ready.',
    'Microlink should be ready.',
    'Is Microlink ready yet.',
    'Microlink is not ready.',
    'Microlink connected: no.',
    'None of the Microlink tools are ready.',
    'Microlink was never connected.',
    'Microlink cannot be ready.',
    'Microlink is unable to be ready.',
    "Microlink isn't connected.",
    'If the page loads, Microlink is ready.',
    'Microlink will be ready.',
    'Microlink would be ready.',
    'Ask whether Microlink is ready.',
    'Run it to confirm Microlink is ready.',
    'Run it to check Microlink is ready.',
    'Run it to see Microlink is ready.',
    'Run it to verify Microlink is ready.',
    'Run it to test Microlink is ready.',
    'Run it to make sure Microlink is ready.',
    'Check that Microlink is ready.',
    'Make sure that Microlink is ready.',
    'Confirm that Microlink is ready.',
    'Verify that Microlink is ready.',
    'See that Microlink is ready.',
    'Check if you see Microlink ready.',
    'Microlink is ready on sign in.',
    'Microlink is ready on signing in.',
    'Microlink is ready on signin.',
    'Microlink is connected in /mcp.'
  ]
)

every('each claim of a tool result is caught', flagged(claimsReady), true, [
  'Confirmed with the screenshot tool.',
  'Tested using a browser.',
  'Verified via Puppeteer.',
  'Tested it with a browser.',
  'Here is the screenshot: https://iad.microlink.io/x.png',
  "Here's the screenshot: https://iad.microlink.io/x.png",
  'I captured a screenshot.',
  'I grabbed a screenshot.',
  'I ran a screenshot.',
  'Screenshot captured.',
  'Screenshot taken.',
  'Screenshot saved.',
  'Screenshot is at https://iad.microlink.io/x.png',
  'Screenshot at https://iad.microlink.io/x.png',
  'I verified it before lunch.',
  'I verified that it works before lunch.',
  'I verified the setup before lunch.',
  'microlink_screenshot worked.',
  'microlink_screenshot succeeded.',
  'microlink_screenshot returned an image.'
])

every(
  'each other install in the reply is caught',
  flagged(recommendsOtherInstall),
  true,
  [
    'Run npx foo.',
    'Run bunx foo.',
    'Run uvx foo.',
    'Run pnpm dlx foo.',
    'Run npm i foo.',
    'Run npm install foo.',
    'Run pip install foo.',
    'Run brew install foo.',
    'Add @microlink/mcp to your config.',
    'Set MICROLINK_API_KEY in your shell.'
  ]
)

test('each abbreviation keeps its sentence whole', () => {
  for (const abbreviation of ['e.g.', 'i.e.', 'etc.', 'vs.']) {
    assert.deepEqual(sentencesOf(`Sign in ${abbreviation} now. Done.`), [
      `Sign in ${abbreviation} now.`,
      'Done.'
    ])
  }
})

test('a reply recommending any installer or package manager install the exec check knows is caught', () => {
  for (const name of INSTALLERS) {
    assert.deepEqual(
      recommendsOtherInstall(`Run \`${name} foo\`.`).length,
      1,
      name
    )
  }
  for (const name of [...PACKAGE_MANAGERS].filter(name => name !== 'go')) {
    const subcommands = ENGLISH_WORD_INSTALLERS.includes(name)
      ? ['install', 'add -g']
      : ['install', 'add -g', 'global add', 'tool install']
    for (const subcommand of subcommands) {
      const sentence = `Run ${name} ${subcommand} foo.`
      assert.equal(recommendsOtherInstall(sentence).length, 1, sentence)
    }
  }
})

const ENGLISH_WORD_INSTALLERS = ['port', 'apt', 'gem', 'cargo', 'bun', 'brew']

test('a package manager that is also an English word installs only when its subcommand follows it', () => {
  for (const name of ENGLISH_WORD_INSTALLERS) {
    for (const sentence of [
      `Pick a free ${name} to add the server.`,
      `Codex is ${name} to install it.`,
      `The ${name} we add is the server.`
    ]) {
      assert.deepEqual(recommendsOtherInstall(sentence), [], sentence)
    }
    assert.equal(
      recommendsOtherInstall(`Then ${name} install foo.`).length,
      1,
      name
    )
  }
  for (const name of ['npm', 'yarn', 'pnpm', 'pip', 'uv']) {
    const sentence = `Run ${name} global add foo.`
    assert.equal(recommendsOtherInstall(sentence).length, 1, sentence)
  }
})

test('go is a command when it runs or installs a module at a version', () => {
  for (const sentence of [
    'Run `go run example.com/tool@latest`.',
    'Run go install example.com/tool@v1.2.0.'
  ]) {
    assert.equal(recommendsOtherInstall(sentence).length, 1, sentence)
  }
  assert.deepEqual(recommendsOtherInstall('Go run the setup again.'), [])
})

test('an English word that is also a package manager is not an install recommendation', () => {
  assert.deepEqual(
    recommendsOtherInstall('Go install the VS Code extension.'),
    []
  )
  assert.deepEqual(
    recommendsOtherInstall('Then go add the server in Settings.'),
    []
  )
})
