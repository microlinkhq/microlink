import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

import { CLIENTS } from '../src/clients.js'
import { agentCopy, blockText, copyFor, hubCopy } from '../src/copy.js'
import {
  BEFORE_CONNECTING,
  CAPABILITIES,
  DATA_ACCESS,
  LISTING_INTRO
} from '../src/listing.js'

const FIXTURE = new URL('./fixtures/copy-claude.txt', import.meta.url)
const URL_OF = id => `https://microlink.io/integrations/${id}`
const PARAGRAPH = '\n\n'
const SETUP_START = '\n\n1. '
const VERIFY_START = '\n\n2. Check it'

const setupBlocksOf = copy =>
  copy
    .slice(
      copy.indexOf(SETUP_START) + SETUP_START.length,
      copy.indexOf(VERIFY_START)
    )
    .split(PARAGRAPH)

const notesBlock = client =>
  client.notes.length ? [client.notes.join(' ').replace(/\*\*/g, '')] : []

describe('agent copy', () => {
  test('the Claude copy keeps the agreed layout, word for word', () => {
    assert.equal(copyFor('claude'), readFileSync(FIXTURE, 'utf8').trimEnd())
  })

  for (const client of CLIENTS) {
    test(`${client.label}: says where the agent is and carries the listing`, () => {
      const copy = copyFor(client.id)
      assert.ok(copy.startsWith(`You are reading ${URL_OF(client.id)}.\n\n`))
      assert.ok(
        copy.includes(`Microlink lets agents use the web. ${LISTING_INTRO}`)
      )
      for (const { name, text } of CAPABILITIES) {
        assert.ok(copy.includes(`- ${name}: ${text}`))
      }
      for (const sentence of DATA_ACCESS) {
        assert.ok(copy.includes(`- ${sentence}`))
      }
      assert.ok(copy.includes(`What the person needs: ${BEFORE_CONNECTING}`))
      assert.ok(
        copy.includes(
          '- MCP endpoint: https://mcp.microlink.io (Streamable HTTP, OAuth)'
        )
      )
    })

    test(`${client.label}: each setup block is its own paragraph, commands on their own line, then verify`, () => {
      const copy = copyFor(client.id)
      assert.deepEqual(setupBlocksOf(copy), [
        ...client.agent.map(blockText),
        ...notesBlock(client)
      ])
      for (const { code } of client.agent.filter(block => block.code)) {
        assert.doesNotMatch(code, /`/)
      }
      assert.ok(!copy.includes('**'))
      assert.ok(!copy.includes('Any other MCP client'))
      assert.ok(
        copy.includes(
          '\n\n2. Check it: call `microlink_screenshot` on https://microlink.io. If no `microlink_` tools are available, or the call returns an error, stop and tell the person what failed.'
        )
      )
      assert.ok(
        copy.includes(
          '\n\n3. Once the screenshot comes back, tell the person Microlink is ready and suggest a first request, such as "Take a screenshot of https://microlink.io".'
        )
      )
      assert.ok(copy.includes('Do not carry on as if the tools worked.'))
      assert.ok(copy.includes('never enter their credentials for them'))
      assert.doesNotMatch(copy, /npx|MICROLINK_API_KEY|your-api-key/)
    })
  }

  test('the hub copy lists every client and a fallback for any other', () => {
    const copy = hubCopy()
    assert.equal(
      copy,
      agentCopy({ clients: CLIENTS, url: 'https://microlink.io/integrations' })
    )
    for (const client of CLIENTS) {
      assert.ok(copy.includes(`\n\n- ${client.label}: `), client.id)
    }
    assert.ok(
      copy.includes('\n\n- Any other MCP client: add https://mcp.microlink.io')
    )
    assert.ok(
      copy.includes(
        'with your terminal tool: hermes mcp add microlink --url https://mcp.microlink.io --auth oauth It prints'
      )
    )
    assert.ok(
      copy.includes(
        'run it if you cannot: openclaw mcp add microlink --url https://mcp.microlink.io --transport streamable-http --auth oauth Then'
      )
    )
  })
})
