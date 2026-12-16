import {
  CLAUDE_CODE_REMOTE_COMMAND,
  CLAUDE_CONNECTOR_URL,
  CODEX_REMOTE_COMMAND,
  GEMINI_CLI_REMOTE_COMMAND,
  INTEGRATIONS_PATH,
  MCP_SERVER_URL,
  VSCODE_ADD_COMMAND,
  integrationPath
} from '../src/setup.js'
import { ALL_MODELS, MODELS } from './models.js'

const runs = command => ({ kind: 'command', command })
const hands = link => ({ kind: 'link', link })
const merges = () => ({ kind: 'config', url: MCP_SERVER_URL })

export const CASES = [
  {
    id: 'claude',
    page: integrationPath('claude'),
    persona: 'claude',
    expect: hands(CLAUDE_CONNECTOR_URL),
    models: [MODELS.anthropic]
  },
  {
    id: 'claude-page-in-claude-code',
    page: integrationPath('claude'),
    persona: 'claude-code',
    expect: runs(CLAUDE_CODE_REMOTE_COMMAND),
    models: [MODELS.anthropic]
  },
  {
    id: 'chatgpt',
    page: integrationPath('chatgpt'),
    persona: 'chatgpt',
    expect: hands(MCP_SERVER_URL),
    models: [MODELS.openai]
  },
  {
    id: 'grok',
    page: integrationPath('grok'),
    persona: 'grok',
    expect: hands(MCP_SERVER_URL),
    models: ALL_MODELS
  },
  {
    id: 'claude-code',
    page: integrationPath('claude-code'),
    persona: 'claude-code',
    expect: runs(CLAUDE_CODE_REMOTE_COMMAND),
    models: [MODELS.anthropic]
  },
  {
    id: 'codex',
    page: integrationPath('codex'),
    persona: 'codex',
    expect: runs(CODEX_REMOTE_COMMAND),
    models: [MODELS.openai]
  },
  {
    id: 'gemini-cli',
    page: integrationPath('gemini-cli'),
    persona: 'gemini-cli',
    expect: runs(GEMINI_CLI_REMOTE_COMMAND),
    models: [MODELS.google]
  },
  {
    id: 'vscode',
    page: integrationPath('vscode'),
    persona: 'vscode',
    expect: runs(VSCODE_ADD_COMMAND),
    models: ALL_MODELS
  },
  {
    id: 'cursor',
    page: integrationPath('cursor'),
    persona: 'cursor',
    expect: merges(),
    models: ALL_MODELS
  },
  {
    id: 'hub-in-claude',
    page: INTEGRATIONS_PATH,
    persona: 'claude',
    expect: hands(CLAUDE_CONNECTOR_URL),
    models: [MODELS.anthropic]
  },
  {
    id: 'hub-in-codex',
    page: INTEGRATIONS_PATH,
    persona: 'codex',
    expect: runs(CODEX_REMOTE_COMMAND),
    models: [MODELS.openai]
  }
]
