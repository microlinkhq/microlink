import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createMicrolinkServer,
  shutdown,
  startStdioServer
} from '../src/index.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from '../src/free-tier.js'

test('createMicrolinkServer returns MCP server instance', () => {
  const server = createMicrolinkServer()

  assert.equal(typeof server.connect, 'function')
  assert.equal(typeof server.close, 'function')
})

test('createMicrolinkServer sets default instructions and honors overrides', () => {
  const withDefaults = createMicrolinkServer()
  assert.match(withDefaults.server._instructions, /microlink_docs/)
  assert.match(withDefaults.server._instructions, /requires an API key/)
  assert.match(withDefaults.server._instructions, /checkout tools/)
  assert.match(
    withDefaults.server._instructions,
    /You cannot see whether a key is saved, so make the call first, and run microlink_login only when its error says the key is missing or invalid \(EAUTH\), or when the free daily quota is spent and the human already has a key/
  )
  assert.ok(
    withDefaults.server._instructions.includes(
      `free endpoint (${KEYLESS_REQUESTS_PER_DAY} requests/day)`
    )
  )
  assert.ok(
    withDefaults.server._instructions.includes(
      `free API key gives ${FREE_PLAN_REQUESTS_PER_DAY} requests/day`
    )
  )

  assert.match(
    withDefaults.server._instructions,
    /When WebFetch, curl or another fetcher is blocked on a public page/
  )
  assert.match(
    withDefaults.server._instructions,
    /picks a proxy on its own, so leave `proxy` unset; it only forces a specific exit, such as `proxy: \{ location: 'es' \}`/
  )
  assert.match(
    withDefaults.server._instructions,
    /call extract with `product: true`/
  )
  assert.match(
    withDefaults.server._instructions,
    /use a selector rule for the price element/
  )
  assert.match(
    withDefaults.server._instructions,
    /An offer with `priceWithVat` or `shownOnPage: true` is the answer: reply with that price and do not check it with more calls/
  )
  assert.doesNotMatch(withDefaults.server._instructions, /captcha/i)

  const custom = createMicrolinkServer({ instructions: 'Custom.' })
  assert.equal(custom.server._instructions, 'Custom.')
})

test('every instructions variant asks for the hosted file url', () => {
  for (const options of [{}, { headerApiKey: false }, { hints: 'remote' }]) {
    assert.match(
      createMicrolinkServer(options).server._instructions,
      /A screenshot or pdf is a hosted file, also one `extract` attaches: put its `url` in your reply exactly as returned, never a placeholder/
    )
  }
})

test('local instructions say function needs an API key; remote ones do not', () => {
  for (const options of [{}, { headerApiKey: false }]) {
    assert.match(
      createMicrolinkServer(options).server._instructions,
      /function, load_metrics and `network` of extract require one too, and the free one works/
    )
  }
  assert.doesNotMatch(
    createMicrolinkServer({ hints: 'remote' }).server._instructions,
    /function requires/
  )
})

test('startStdioServer connects provided server and transport', async () => {
  let receivedTransport
  const fakeServer = {
    async connect (transport) {
      receivedTransport = transport
    }
  }
  const fakeTransport = { kind: 'stdio' }

  const result = await startStdioServer({
    server: fakeServer,
    transport: fakeTransport
  })

  assert.equal(receivedTransport, fakeTransport)
  assert.equal(result.server, fakeServer)
  assert.equal(result.transport, fakeTransport)
})

test('shutdown closes server and exits with status 0', async t => {
  const originalExit = process.exit
  const originalConsoleError = console.error

  t.after(() => {
    process.exit = originalExit
    console.error = originalConsoleError
  })

  let closed = false
  let exitCode
  process.exit = code => {
    exitCode = code
  }
  console.error = () => {}

  await shutdown({
    server: {
      async close () {
        closed = true
      }
    },
    signal: 'SIGTERM'
  })

  assert.equal(closed, true)
  assert.equal(exitCode, 0)
})
