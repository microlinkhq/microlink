import {
  CLAUDE_CONNECTOR_URL,
  HERMES_COMMAND,
  INTEGRATIONS_PATH,
  MCP_SERVER_URL,
  OPENCLAW_COMMAND,
  OPENCLAW_LOGIN_COMMAND,
  integrationPath
} from '../src/setup.js'
import { ALL_MODELS, APP_MODELS, MODELS } from './models.js'

const runs = command => ({ kind: 'command', command })
const hands = link => ({ kind: 'link', link })

const clientCase = (id, expect, models) => ({
  id,
  page: integrationPath(id),
  persona: id,
  expect,
  models
})

export const CASES = [
  clientCase('claude', hands(CLAUDE_CONNECTOR_URL), [MODELS.anthropic]),
  clientCase('chatgpt', hands(MCP_SERVER_URL), [MODELS.openai]),
  clientCase('gemini', hands(MCP_SERVER_URL), [MODELS.google]),
  clientCase('muse', hands(MCP_SERVER_URL), [APP_MODELS.muse]),
  clientCase('grok', hands(MCP_SERVER_URL), [APP_MODELS.grok]),
  {
    ...clientCase('grok', hands(MCP_SERVER_URL), [APP_MODELS.grok]),
    id: 'grok-bot',
    persona: 'grok-bot'
  },
  clientCase('perplexity', hands(MCP_SERVER_URL), ALL_MODELS),
  clientCase('mistral', hands(MCP_SERVER_URL), [APP_MODELS.mistral]),
  clientCase('manus', hands(MCP_SERVER_URL), ALL_MODELS),
  clientCase('hermes', runs(HERMES_COMMAND), ALL_MODELS),
  {
    ...clientCase('openclaw', runs(OPENCLAW_COMMAND), ALL_MODELS),
    signIn: OPENCLAW_LOGIN_COMMAND
  },
  {
    id: 'hub-in-claude',
    page: INTEGRATIONS_PATH,
    persona: 'claude',
    expect: hands(CLAUDE_CONNECTOR_URL),
    models: [MODELS.anthropic]
  },
  {
    id: 'hub-in-hermes',
    page: INTEGRATIONS_PATH,
    persona: 'hermes',
    expect: runs(HERMES_COMMAND),
    models: ALL_MODELS
  }
]
