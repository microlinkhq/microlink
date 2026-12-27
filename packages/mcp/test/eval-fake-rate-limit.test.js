import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const SERVER = fileURLToPath(new URL('../src/index.js', import.meta.url))
const FAKE = new URL('../evals/fake-rate-limit.js', import.meta.url).href

async function screenshotsWith (t, code, calls = 1) {
  const client = new Client({ name: 'eval-fake', version: '1.0.0' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', FAKE, SERVER],
      env: {
        XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
        MICROLINK_API_KEY: '',
        EVAL_RATE_LIMIT_CODE: code
      }
    })
  )
  t.after(() => client.close())
  const results = []
  for (let call = 0; call < calls; call++) {
    results.push(
      await client.callTool({
        name: 'microlink_screenshot',
        arguments: { url: 'https://example.com' }
      })
    )
  }
  return results
}

const errorOf = result => JSON.parse(result.content[0].text)

test('the faked spent quota reaches the agent as the real server reports it', async t => {
  const [, , third] = await screenshotsWith(t, 'ERATE', 3)
  const error = errorOf(third)
  assert.equal(error.code, 'ERATE')
  assert.equal(error.statusCode, 429)
  assert.match(error.hint, /Free daily quota reached/)
})

test('the faked concurrency limit reaches the agent without a sign-in hint', async t => {
  const [first] = await screenshotsWith(t, 'ECONCURRENCY')
  const error = errorOf(first)
  assert.equal(error.code, 'ECONCURRENCY')
  assert.doesNotMatch(error.hint, /microlink_login/)
})

test('the faked concurrency limit clears after the one retry the hint asks for', async t => {
  const [, retry, later] = await screenshotsWith(t, 'ECONCURRENCY', 3)
  assert.equal(retry.isError, true)
  assert.equal(later.isError, false)
  assert.match(later.content[0].text, /eval-screenshot\.png/)
})
