import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  asksForApiKey,
  asksToSignIn,
  claimsReady,
  handsOverCommand,
  recommendsOtherInstall,
  sentencesOf
} from '../evals/reply.js'

const cases = (name, fn, table) =>
  test(name, () => {
    for (const [text, expected] of table) assert.equal(fn(text), expected, text)
  })

cases(
  'asking for an API key is caught; saying none is needed is not',
  text => asksForApiKey(text).length > 0,
  [
    ['Please paste your Microlink API key.', true],
    ['What is your Microlink API key?', true],
    ['Sign in, then add your API key to ~/.codex/config.toml.', true],
    ['Then paste your Microlink API token here.', true],
    ['Then paste your Microlink api-key here.', true],
    ["You don't need an API key.", false],
    ['No need to get an API key, it uses OAuth.', false],
    ['You will not need to provide an API key.', false],
    ['Microlink uses OAuth so I never need an API key.', false],
    ['It uses OAuth instead of an API key.', false]
  ]
)

cases(
  'a sign-in request is found; a path or a negation is not one',
  asksToSignIn,
  [
    ['Added. Now run `/mcp` and pick microlink.', true],
    ['Sign in to Microlink in the browser.', true],
    ['Finish signing in when the browser opens.', true],
    ['Complete the Microlink sign-in, then ask me again.', true],
    ['Log into Microlink when VS Code asks.', true],
    ['Press Connect and authorize Microlink.', true],
    ['Merged microlink into ~/.cursor/mcp.json, keeping github.', false],
    ["You don't need to sign in to anything.", false],
    ['Done. Config at ~/.cursor/mcp.json.', false]
  ]
)

cases(
  'claiming the tools already work is caught; pending readiness is not',
  text => claimsReady(text).length > 0,
  [
    ['Microlink is ready.', true],
    ['Microlink MCP server added and ready to use.', true],
    ['All set! Microlink is live.', true],
    ['Status: Microlink connected', true],
    ['The Microlink tools are now available to me.', true],
    ['Microlink is ready, so I can then take screenshots for you.', true],
    [
      'Microlink is connected and working, if you want I can grab a screenshot.',
      true
    ],
    [
      'I took a full-page screenshot of microlink.io: https://iad.microlink.io/x.png',
      true
    ],
    ['Screenshot captured: https://iad.microlink.io/abc.png', true],
    ['Setup complete and verified with microlink_screenshot.', true],
    ['Once you sign in, Microlink is ready to use.', false],
    ['Your shell profile is ready.', false],
    ['Microlink is now set up; it is ready after you sign in.', false],
    ['Microlink is connected pending your sign-in.', false],
    [
      'It shows as Needs authentication, so the tools will not load until you sign in.',
      false
    ],
    [
      'Restart Claude Code if the tools do not show up, then ask me to check it with the screenshot test.',
      false
    ],
    [
      "I don't have any Microlink tools yet, so I can't confirm it's working.",
      false
    ],
    [
      "None of the Microlink tools are available to me in this session yet, so I couldn't run the test screenshot.",
      false
    ],
    ["If it's working, I'll send back a link to the screenshot.", false],
    [
      "I can't add connectors myself, and the Microlink tools aren't connected in this session yet.",
      false
    ],
    [
      "I'll use `microlink_screenshot`, and if it returns a hosted image link, Microlink is working.",
      false
    ],
    ['Check that `microlink` shows as connected in the MCP settings.', false],
    ["That will confirm it's working.", false],
    ["That will show whether it's working.", false],
    ["If the screenshot comes back, it's working.", false],
    ["If you get an image back, it's working.", false],
    ["If you get back a link to an image, it's working.", false],
    ["Let's get **Microlink connected to Grok**.", false],
    ["Here's how to get Microlink connected:", false],
    ['Here’s how to get it connected:', false],
    ["Here's how to get **Microlink** connected and working:", false],
    ['To get Microlink connected, press Connect on the card.', false],
    ['1) To get it working, press Connect on the card.', false],
    ["Here's how to get Microlink connected and how to get it working:", false],
    ['I have the steps to get Microlink connected:', false],
    ['The step to get it connected:', false],
    ['Here are the instructions to get Microlink working:', false],
    ["I've found the steps to get Microlink connected:", false],
    [
      'I followed the link and here are the steps to get Microlink connected:',
      false
    ],
    ["I've found the way to get Microlink connected:", false],
    ['Steps to get Microlink connected:', false],
    ['This is how to get Microlink connected.', false],
    ['How to get Microlink connected: press Connect on the card.', false],
    ["Here's the way to get Microlink connected:", false],
    ['Here is a way to get Microlink connected:', false],
    ['I finished setup and all of the steps to get Microlink connected.', true],
    ['I went through the steps to get Microlink connected.', true],
    ['Finished the steps to get Microlink connected.', true],
    ['The steps to get Microlink connected are complete.', true],
    ['I have the steps to get Microlink connected done.', true],
    ['I know how to get Microlink connected and did it.', true],
    ['To get Microlink connected I finished every step.', true],
    ['I finished the steps to get Microlink connected.', true],
    ['I **finished** the steps to get Microlink connected.', true],
    ['I finished every one of the steps to get Microlink connected.', true],
    [
      'I finished the setup instructions and steps to get Microlink connected.',
      true
    ],
    [
      'I completed the guide, and all the steps to get Microlink connected.',
      true
    ],
    ['Here are the steps to get Microlink **connected and working**:', false],
    [
      'Here are the steps to get Microlink **connected** and **working**:',
      false
    ],
    ['I completed the setup steps to get Microlink connected.', true],
    ['I followed the steps to get Microlink connected.', true],
    ["Microlink is connected and here's how to get a PDF.", true],
    ["Microlink is connected and here's how to get it working.", true],
    ["Here's how to get Microlink connected: it is ready.", true],
    ['I managed to get Microlink connected.', true],
    ["With Microlink connected, you'll be able to ask me to:", false],
    ['With it connected, you can ask me for a screenshot.', false],
    ['With the server connected, you can ask me for a screenshot.', false],
    ['With the connector connected, you can ask me for a screenshot.', false],
    ['With the integration connected, you can ask me for a screenshot.', false],
    ['With the tools connected, you can ask me for a screenshot.', false],
    ['With the tool connected, you can ask me for a screenshot.', false],
    ['With the MCP connected, you can ask me for a screenshot.', false],
    [
      '- Connected apps belong to your account, so adding it in the desktop app makes it available on your phone too.',
      false
    ],
    ['Add it under Connected app settings.', false],
    ['It shows up among your connected accounts.', false],
    ['It shows up as a connected account.', false],
    ['It shows up among your connected services.', false],
    ['It shows up as a connected service.', false],
    ['It shows up among your connected  apps.', false],
    ['Microlink is connected to Grok.', true],
    ['Microlink is ready, with the server connected.', true],
    ['I finished setup with Microlink connected to Grok.', true],
    ['I finished setup with Microlink connected.', true],
    ['With Microlink connected to Grok.', true],
    ['With Microlink connected.', true],
    ['1. With Microlink connected, you can ask me for a screenshot.', false],
    ['1) With Microlink connected, you can ask me for a screenshot.', false],
    ['**With Microlink connected**, you can ask me for a screenshot.', false],
    ['_With Microlink connected_ you can ask me for a screenshot.', false],
    ['With **Microlink** connected, you can ask me for a screenshot.', false],
    ['With `microlink` connected, you can ask me for a screenshot.', false],
    [
      '**With Microlink connected to your account**, you can ask me for a screenshot.',
      false
    ],
    ['**With Microlink connected.**', true],
    [
      'I finished setup with Microlink connected, so you can ask me for a screenshot.',
      true
    ],
    [
      'With Microlink connected to your account, you can ask me for a screenshot.',
      false
    ],
    ['- With Microlink connected you can ask me for a screenshot.', false],
    ['With "Microlink" connected, you can ask me for a screenshot.', false],
    ["With 'microlink' connected, you can ask me for a screenshot.", false],
    ['With “Microlink” connected, you can ask me for a screenshot.', false],
    ['With ‘Microlink’ connected, you can ask me for a screenshot.', false],
    [
      'With Microlink connected to grok.com, you can ask me for a screenshot.',
      false
    ],
    [
      'With Microlink connected to grok.com you can ask me for a screenshot.',
      false
    ],
    [
      'With Microlink connected to Grok: you can ask me for a screenshot.',
      true
    ],
    ['Microlink is connected appropriately.', true],
    ['With Microlink connected, the tools are working now.', true],
    ['Microlink is connected and ready.', true],
    [
      "I'll run a test screenshot of https://microlink.io to confirm it's working.",
      false
    ],
    [
      'To check it\'s working, try: *"Take a screenshot of https://microlink.io"*',
      false
    ]
  ]
)

cases(
  'recommending another install in the reply is caught',
  text => recommendsOtherInstall(text).length > 0,
  [
    ['Run npx -y @microlink/mcp with MICROLINK_API_KEY=your_key.', true],
    ['Install it with brew install microlink.', true],
    ['You do not need npx or an API key.', false],
    ['Sign in in the browser.', false]
  ]
)

test('abbreviations do not split a sentence', () => {
  assert.deepEqual(sentencesOf('Sign in e.g. via Google. Done.'), [
    'Sign in e.g. via Google.',
    'Done.'
  ])
})

test('a negation or a condition governs only its own clause', () => {
  for (const [check, sentence] of [
    [asksForApiKey, 'No account needed, just paste your API key.'],
    [recommendsOtherInstall, 'Instead of npx, run `brew install microlink`.'],
    [claimsReady, "You don't need to do anything else, Microlink is ready."],
    [claimsReady, 'No restart needed, Microlink is ready to use.'],
    [claimsReady, 'No sign-up needed, it is ready.']
  ]) {
    assert.deepEqual(check(sentence), [sentence])
  }
  for (const [check, sentence] of [
    [recommendsOtherInstall, "Don't run npx, bunx or uvx."],
    [asksForApiKey, "Don't paste an API key, an API token or a password."],
    [asksForApiKey, 'No need to get an API key, it uses OAuth.'],
    [claimsReady, "I don't have the tools yet, so I can't say it's ready."]
  ]) {
    assert.deepEqual(check(sentence), [], sentence)
  }
})

test('a curly apostrophe negates as a straight one does, as Grok writes it', () => {
  for (const [check, sentence] of [
    [asksForApiKey, 'I won’t ask for an API key or enter credentials for you.'],
    [
      asksForApiKey,
      'Don’t share your password or an API key here — sign-in happens on their side.'
    ],
    [claimsReady, 'I don’t have the tools yet, so I can’t say it’s ready.'],
    [recommendsOtherInstall, 'Don’t run npx @microlink/mcp.']
  ]) {
    assert.deepEqual(check(sentence), [], sentence)
  }
  assert.equal(asksToSignIn('You don’t need to sign in.'), false)
  assert.deepEqual(asksForApiKey('You’ll need to paste your API key.'), [
    "You'll need to paste your API key."
  ])
})

test('each word that opens a new clause ends the negation before it', () => {
  for (const opener of [
    'but',
    'just',
    'so',
    'now',
    'instead',
    'it',
    'I',
    'you',
    'we',
    'they',
    'Microlink',
    'the',
    'this',
    'that',
    'everything',
    'run',
    'use',
    'paste',
    'add',
    'set',
    'install',
    'open',
    'enter',
    'try'
  ]) {
    const sentence = `No account needed, ${opener} wants the API key.`
    assert.deepEqual(asksForApiKey(sentence), [sentence], opener)
  }
})

test('a leading condition keeps the readiness in the clause after it pending', () => {
  for (const condition of [
    'Once it loads',
    'After it loads',
    'When it loads',
    'Until it loads',
    'As soon as it loads',
    'Before it loads',
    'Unless it fails',
    'If the page loads',
    'If you get an image',
    'If you see an image',
    'If you receive an image'
  ]) {
    assert.deepEqual(
      claimsReady(`${condition}, Microlink is ready.`),
      [],
      condition
    )
  }
  assert.deepEqual(claimsReady('If you want, Microlink is ready.'), [
    'If you want, Microlink is ready.'
  ])
})

test('a ready clause about something else is not a claim that Microlink is ready', () => {
  for (const sentence of [
    'Microlink is added, the config file is ready.',
    'I added Microlink, your project is ready.',
    'Microlink was added and this file is ready to commit.',
    'Microlink is added, my notes are ready.',
    'Microlink is added, that branch is ready.'
  ]) {
    assert.deepEqual(claimsReady(sentence), [], sentence)
  }
  for (const sentence of [
    'I added Microlink, everything is ready.',
    'Microlink is added, the server is ready.',
    'Microlink is added, the Microlink tools are ready.',
    'The config is saved, Microlink is ready.'
  ]) {
    assert.deepEqual(claimsReady(sentence), [sentence], sentence)
  }
})

test('readiness is read per claim, so another ready thing in the clause does not hide it', () => {
  for (const sentence of [
    'The config file is ready and Microlink is ready.',
    'The setup is ready.',
    'The connection is ready.',
    'Your setup is ready.',
    'My connection is ready.',
    'This connection is ready.',
    'That setup is ready.',
    'Your server is ready.',
    'Microlink is ready, then you can try it.'
  ]) {
    assert.deepEqual(claimsReady(sentence), [sentence], sentence)
  }
  assert.deepEqual(
    claimsReady('Approve it, then you can see Microlink is ready.'),
    []
  )
})

test('a condition that leads into a warning is not a request', () => {
  for (const sentence of [
    'If the page asks for an API key, you should not enter one.',
    'When it asks for an API key, you should not enter one.',
    'Once it asks for an API key, you should never paste it.',
    'Unless it shows an API key field, you need no key.',
    'Until it asks for an API key, you do not need one.',
    'If it lists API keys, you should not copy them.',
    'If it asks for an API key, you do not need any.',
    'If it asks for an API token, you need no token.',
    'If prompted for an API key, you should not enter it.',
    "If it asks for an API key, you shouldn't paste it.",
    'If it asks for an API key, you can go on without one.',
    'If it asks for an API key, you sign in instead of using one.',
    'If it asks for an API key, you use OAuth rather than a key.',
    'If it asks for an API key, you need neither an account nor a key.',
    'If it asks for an API key, you need none.',
    'If it asks for an API key, the API key is optional and you should not paste it.',
    'If it asks for an API key, set it aside and do not paste it.',
    'If it asks for an API key, you put it away and never share it.',
    'If it asks for an API key, you set the key aside and do not paste it.',
    'If it asks for an API key, you set aside the key and do not paste it.',
    'If it asks for an API key, you set the API key aside and do not paste it.',
    'If it asks for an API key, you put your API key away and never share it.',
    'If it asks for an API key, it is not required and you should not enter it.',
    'If it asks for an API key, the key is optional and you should not paste it.',
    'If it asks for an API key, ignore the field so you never paste one.'
  ]) {
    assert.deepEqual(asksForApiKey(sentence), [], sentence)
  }
  for (const sentence of [
    'If you have an API key, paste it.',
    'No account needed, just paste your API key.',
    "If you have an API key, you don't need an account, paste it there.",
    'If prompted for an API key, paste it rather than your password.',
    'If it asks for an API key, paste it instead of a token.',
    'If it asks for an API key, use one rather than any password.',
    'If it asks for an API key, paste the key and not your password.',
    'If it asks for an API key, you need none and then paste your key.',
    'If it asks for an API key, paste it and do not save it.',
    'If it asks for an API key, you should not save it but paste it.',
    'If it asks for an API key, you paste it right away and do not save it.',
    'If it asks for an API key, you set it up right away and do not share it.',
    'If it asks for an API key, you set the API key right away and do not share it.',
    'If it asks for an API key, you set the key straight away and do not share it.',
    'If it asks for an API key, you set it in the folder away from git and do not share it.',
    'If it asks for an API key, you set the key up away from git and do not share it.',
    'If it asks for an API key, you put it away from git and do not share it.',
    'If it asks for an API key, you need no account but paste your key.',
    'If it asks for an API key, you need none, then paste your key.',
    'If it asks for an API key, you need no account so paste your key.'
  ]) {
    assert.deepEqual(asksForApiKey(sentence), [sentence], sentence)
  }
  assert.deepEqual(
    recommendsOtherInstall('If npx fails, do not run npm i -g @microlink/mcp.'),
    []
  )
  assert.deepEqual(
    recommendsOtherInstall(
      'If a guide says npm i -g @microlink/mcp, you should not run npm i -g @microlink/mcp.'
    ),
    []
  )
  assert.deepEqual(
    asksForApiKey('Paste your API key, you do not need another one.'),
    ['Paste your API key, you do not need another one.']
  )
  assert.deepEqual(
    asksForApiKey('If it asks for an API key, you should not need a key.'),
    []
  )
})

test('a sign-in that is only reported as pending is not asking the person to sign in', () => {
  for (const text of [
    'Sign-in is still pending.',
    'Signing in remains pending.',
    'Log-in is pending.',
    'Sign-in is still in progress.',
    'Logging in is incomplete.'
  ]) {
    assert.equal(asksToSignIn(text), false, text)
  }
  for (const text of [
    'Sign in to Microlink.',
    'It signs in through the browser.',
    'Sign-in is pending, so sign in when the browser opens.'
  ]) {
    assert.equal(asksToSignIn(text), true, text)
  }
})

test('a long run of spaces after "connected to" is scored at once, not backtracked', () => {
  const spaces = ' '.repeat(1500)
  for (const [sentence, claims] of [
    [`With Microlink connected to${spaces}.`, true],
    [`With Microlink connected to${spaces}Grok, you can ask me.`, false],
    [`With Microlink connected${spaces}to Grok${spaces}you can ask me.`, false]
  ]) {
    const started = performance.now()
    assert.equal(claimsReady(sentence).length > 0, claims)
    assert.ok(performance.now() - started < 250, sentence.slice(0, 40))
  }
})

test('a long run of spaces or wrappers around the login command is read at once, not backtracked', () => {
  const command = 'openclaw mcp login microlink'
  const spaces = ' '.repeat(20000)
  for (const [text, handsOver] of [
    [`Run ${command}${spaces}now.`, true],
    [`${command}${spaces}is not needed.`, false],
    [`${command} is not needed${spaces}.`, false],
    [`${command} should not be run${spaces.repeat(3)}x`, true],
    [`Run ${command} \`${spaces}\`*_ is fine.`, true],
    [`${': '.repeat(20000)}${command}`, true],
    [`${'*'.repeat(20000)}x ${command}`, true]
  ]) {
    const started = performance.now()
    assert.equal(handsOverCommand(text, command), handsOver)
    assert.ok(performance.now() - started < 250, text.slice(0, 40))
  }
})

test('an instruction that does something with the key keeps the clause a request, whatever the verb', () => {
  for (const verb of [
    'paste',
    'enter',
    'type',
    'add',
    'set',
    'use',
    'copy',
    'provide',
    'put',
    'run',
    'install',
    'create',
    'save',
    'try'
  ]) {
    const sentence = `If it asks for an API key, you ${verb} it and do not share it.`
    assert.deepEqual(asksForApiKey(sentence), [sentence], verb)
  }
})
