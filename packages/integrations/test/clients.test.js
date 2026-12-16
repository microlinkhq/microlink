import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { CLIENTS, clientById } from '../src/clients.js'
import { blockText } from '../src/copy.js'
import { MCP_SERVER_URL } from '../src/setup.js'

const agentText = id => clientById(id).agent.map(blockText).join(' ')

describe('client setup steps', () => {
  test('a Claude agent replies with the Add custom connector link prefilled with the Microlink server', () => {
    const [link] = agentText('claude').match(/https:\/\/claude\.ai\/\S+/)
    const url = new URL(link)
    assert.equal(
      url.origin + url.pathname,
      'https://claude.ai/customize/connectors'
    )
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      modal: 'add-custom-connector',
      connectorName: 'Microlink',
      connectorUrl: MCP_SERVER_URL
    })
  })

  test('chat apps cannot add a connector to themselves, so their agent hands over the URL', () => {
    for (const id of ['claude', 'chatgpt', 'grok']) {
      assert.match(
        agentText(id),
        /you cannot add a connector to yourself\./i,
        id
      )
    }
    for (const id of ['chatgpt', 'grok']) {
      assert.ok(
        clientById(id).agent.some(block => block.code === MCP_SERVER_URL),
        id
      )
    }
  })

  test('the Claude page also serves Claude Code, which runs the command before the link', () => {
    const text = agentText('claude')
    assert.ok(
      text.includes(
        'If you can run shell commands (you are Claude Code), run claude mcp add --scope user --transport http microlink https://mcp.microlink.io'
      )
    )
    assert.ok(
      text.indexOf('claude mcp add') <
        text.indexOf('https://claude.ai/customize/connectors')
    )
  })

  test('coding agents run the one command that adds the remote server', () => {
    assert.ok(
      agentText('claude-code').includes(
        'claude mcp add --scope user --transport http microlink https://mcp.microlink.io'
      )
    )
    assert.ok(
      agentText('codex').includes(
        'codex mcp add microlink --url https://mcp.microlink.io'
      )
    )
    assert.ok(
      agentText('gemini-cli').includes(
        'gemini mcp add --scope user --transport http microlink https://mcp.microlink.io'
      )
    )
    assert.ok(
      agentText('vscode').includes(
        `code --add-mcp '{"name":"microlink","type":"http","url":"${MCP_SERVER_URL}"}'`
      )
    )
  })

  test('a Cursor agent merges the server into mcp.json instead of replacing the file', () => {
    const text = agentText('cursor')
    assert.ok(text.includes('~/.cursor/mcp.json'))
    assert.ok(text.includes('merging it into the existing'))
    assert.ok(
      text.includes(`{"mcpServers":{"microlink":{"url":"${MCP_SERVER_URL}"}}}`)
    )
  })

  test('every client has steps with a command or URL of its own, and never asks for an API key', () => {
    for (const client of CLIENTS) {
      assert.ok(client.agent.length > 0, client.id)
      assert.ok(
        client.agent.some(block => Boolean(block.code)),
        client.id
      )
      assert.doesNotMatch(
        agentText(client.id),
        /npx|api key|MICROLINK_API_KEY/i,
        client.id
      )
    }
  })

  test('client ids are unique and URL-safe', () => {
    const ids = CLIENTS.map(client => client.id)
    assert.equal(new Set(ids).size, ids.length)
    for (const id of ids) assert.match(id, /^[a-z0-9-]+$/)
  })
})
