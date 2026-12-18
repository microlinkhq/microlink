import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { CLIENTS, clientById } from '../src/clients.js'
import { blockText } from '../src/copy.js'
import { CLAUDE_CONNECTOR_URL, MCP_SERVER_URL } from '../src/setup.js'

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
    for (const id of [
      'claude',
      'chatgpt',
      'gemini',
      'perplexity',
      'mistral',
      'manus'
    ]) {
      assert.match(
        agentText(id),
        /you cannot add a connector to yourself\./i,
        id
      )
    }
    for (const id of [
      'chatgpt',
      'gemini',
      'muse',
      'grok',
      'perplexity',
      'mistral',
      'manus'
    ]) {
      assert.ok(
        clientById(id).agent.some(block => block.code === MCP_SERVER_URL),
        id
      )
    }
  })

  test('one Grok page serves both Grok apps: Grok Bot adds the server itself, grok.com hands over the URL', () => {
    const grok = agentText('grok')
    assert.match(
      grok,
      /^If you can add an MCP server yourself, as Grok Bot can, add one named Microlink by this URL and ask the person to sign in to Microlink when the card asks \(it reads Connect, Authorize or Authenticate\)\./
    )
    assert.match(
      grok,
      /If you cannot, tell the person to open grok\.com\/connectors, press New Connector, choose Custom, paste this URL and sign in to Microlink\./
    )
    assert.match(
      grok,
      /In the Grok Bot desktop app, tell them to open Connect apps instead, choose Add a custom connector, name it Microlink, set Type to Remote HTTPS, paste this URL, choose Add plugin and sign in to Microlink:/
    )
    assert.doesNotMatch(grok, /you cannot add a connector to yourself/i)
    assert.equal(clientById('grok-bot'), undefined)
  })

  test('the Grok notes name both apps, read right on the hub too, and promise a shared setup for Grok Bot only', () => {
    const [apps, business] = clientById('grok').notes
    assert.match(apps, /^These steps cover two apps: Grok, .* and Grok Bot,/)
    assert.match(apps, /Grok Bot apps belong to your account/)
    assert.doesNotMatch(apps, /one page|every device/i)
    assert.match(business, /^For grok\.com on Grok Business, an admin/)
  })

  test('the Gemini steps work for a first custom app and a later one, and the note names every limit', () => {
    assert.ok(
      agentText('gemini').includes(
        'Tell the person to open gemini.google.com/apps on a computer, which is Connected Apps in the Gemini Settings. Under Custom apps, if they already have a custom app, they choose Add a custom app; if not, they use the Add a custom app link to get started field. They paste this URL there, click Next and sign in to Microlink:'
      )
    )
    assert.deepEqual(clientById('gemini').notes, [
      'Custom apps need a personal Google Account with History turned on, and a person 18 or over in the US. They are added in the Gemini web app, in English, then work in the Gemini mobile app too.'
    ])
  })

  test('Muse adds the connector itself, and leaves Connect and the sign-in to the person', () => {
    assert.equal(
      agentText('muse'),
      `You can add this connector yourself: create a custom connector named Microlink by this URL. Then ask the person to press Connect on the card and sign in to Microlink: ${MCP_SERVER_URL}`
    )
    assert.deepEqual(clientById('muse').notes, [
      'Muse builds the connector itself when asked in a chat. The only steps left for the account owner are pressing **Connect** and signing in to Microlink.'
    ])
  })

  test('the Mistral steps name each field of the custom connector, and the note says who can add it', () => {
    assert.ok(
      agentText('mistral').includes(
        'Tell the person to open Connectors in Mistral Vibe on the web, click + Add Connector and switch to the Custom MCP Connector tab. They set Connector name to microlink, paste this URL as Server URL, click Connect and sign in to Microlink:'
      )
    )
    assert.deepEqual(clientById('mistral').notes, [
      'Vibe is the new name of Le Chat. Only an administrator can add a connector; on the Free and Pro plans, the account owner is the administrator.'
    ])
  })

  test('the Claude page serves the chat apps only: no shell command before the link', () => {
    const claude = clientById('claude')
    assert.deepEqual(
      claude.agent.filter(block => block.code).map(block => block.code),
      [CLAUDE_CONNECTOR_URL]
    )
    assert.doesNotMatch(agentText('claude'), /claude mcp add|Claude Code/)
  })

  test('shell agents run the one command that adds the remote server with OAuth', () => {
    assert.ok(
      agentText('hermes').includes(
        'hermes mcp add microlink --url https://mcp.microlink.io --auth oauth'
      )
    )
    assert.ok(
      agentText('openclaw').includes(
        'openclaw mcp add microlink --url https://mcp.microlink.io --transport streamable-http --auth oauth'
      )
    )
    assert.ok(agentText('openclaw').includes('openclaw mcp login microlink'))
    assert.doesNotMatch(agentText('hermes'), /manage_connections/)
    assert.ok(
      agentText('hermes').includes(
        'ask the person which tools to enable and answer with their choice'
      )
    )
    assert.match(
      agentText('hermes'),
      /^Run this yourself with your terminal tool now, before you ask the person anything\./m
    )
    assert.match(
      agentText('hermes'),
      /Ask the person to run it in their own terminal only if you have no terminal tool\./
    )
    assert.doesNotMatch(
      agentText('hermes'),
      /Run this, or ask the person/,
      'an up-front way out lets the agent skip the command it can run'
    )
    assert.match(
      agentText('hermes'),
      /Give the person that link and ask them to sign in to Microlink\. When the command asks `Enable all N tools\? \[Y\/n\/select\]`, ask the person which tools to enable and answer with their choice: Y enables every Microlink tool, and so does an empty answer, so never pipe one in\. If your terminal cannot answer a running command, let it stop there and run it again with their choice\. Then run `\/reload mcp` or start a new session so the tools load\./,
      'an agent that cannot answer the prompt needs a way forward that leaves the choice to the person'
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

  test('every client shows the name of its app', () => {
    assert.deepEqual(
      Object.fromEntries(CLIENTS.map(({ id, label }) => [id, label])),
      {
        claude: 'Claude',
        chatgpt: 'ChatGPT',
        gemini: 'Gemini',
        muse: 'Muse',
        grok: 'Grok',
        perplexity: 'Perplexity',
        mistral: 'Mistral',
        manus: 'Manus',
        hermes: 'Hermes',
        openclaw: 'OpenClaw'
      }
    )
  })

  test('client ids are unique and URL-safe', () => {
    const ids = CLIENTS.map(client => client.id)
    assert.equal(new Set(ids).size, ids.length)
    for (const id of ids) assert.match(id, /^[a-z0-9-]+$/)
  })
})
