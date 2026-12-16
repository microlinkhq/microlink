import {
  CLAUDE_CODE_REMOTE_COMMAND,
  CLAUDE_CONNECTOR_URL,
  CODEX_REMOTE_COMMAND,
  CURSOR_CONFIG_JSON,
  CURSOR_CONFIG_PATH,
  GEMINI_CLI_REMOTE_COMMAND,
  MCP_SERVER_URL,
  VSCODE_ADD_COMMAND
} from './setup.js'

const code = text => ({ code: text })

export const CLIENTS = [
  {
    id: 'claude',
    label: 'Claude',
    notes: [
      'Claude Desktop and the Claude mobile apps use the connectors of your Claude account, so one setup covers them too.',
      'The Claude Free plan allows one custom connector. Team and Enterprise workspaces need an owner to add it.'
    ],
    agent: [
      'If you can run shell commands (you are Claude Code), run',
      code(CLAUDE_CODE_REMOTE_COMMAND),
      'then ask the person to run `/mcp`, pick **microlink** and sign in to Microlink. If you are claude.ai, Claude Desktop or a Claude mobile app, you cannot add a connector to yourself.',
      'Reply with this link and ask the person to open it, press **Add**, then **Connect**, and sign in to Microlink:',
      code(CLAUDE_CONNECTOR_URL)
    ]
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    notes: [
      'OpenAI documents custom MCP servers for ChatGPT Business, Enterprise and Edu workspaces, added on the web. On Business, an admin or owner adds it.'
    ],
    agent: [
      'You cannot add a connector to yourself. Tell the person to open chatgpt.com on a computer, go to **Plugins**, press **+**, choose **Add custom MCP server**, name it Microlink, paste this URL and sign in to Microlink:',
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'grok',
    label: 'Grok',
    notes: [],
    agent: [
      'You cannot add a connector to yourself. Tell the person to open grok.com, go to **Connectors**, press **New connector**, choose **Custom**, paste this URL and sign in to Microlink:',
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    notes: [
      '`--scope user` makes Microlink available in every project, not only the current one.'
    ],
    agent: [
      'Run:',
      code(CLAUDE_CODE_REMOTE_COMMAND),
      'Then ask the person to run `/mcp`, pick **microlink** and sign in to Microlink in the browser. The tools load after that, so ask them to restart the session if they do not appear.'
    ]
  },
  {
    id: 'codex',
    label: 'Codex',
    notes: [
      'The Codex CLI, the Codex app and the IDE extension share one configuration, so one command covers all three.'
    ],
    agent: [
      'Run:',
      code(CODEX_REMOTE_COMMAND),
      'It opens the Microlink sign-in in the browser: ask the person to sign in. If the sign-in does not open, run `codex mcp login microlink`.'
    ]
  },
  {
    id: 'cursor',
    label: 'Cursor',
    notes: [],
    agent: [
      `Add the \`microlink\` server to \`${CURSOR_CONFIG_PATH}\`, merging it into the existing \`mcpServers\` object instead of replacing the file:`,
      code(CURSOR_CONFIG_JSON),
      'Then ask the person to sign in to Microlink when Cursor asks.'
    ]
  },
  {
    id: 'vscode',
    label: 'VS Code',
    notes: [],
    agent: [
      'Run:',
      code(VSCODE_ADD_COMMAND),
      'Then ask the person to sign in to Microlink when VS Code asks.'
    ]
  },
  {
    id: 'gemini-cli',
    label: 'Gemini CLI',
    notes: [],
    agent: [
      'Run:',
      code(GEMINI_CLI_REMOTE_COMMAND),
      'Then ask the person to run `/mcp auth microlink` and sign in to Microlink.'
    ]
  }
]

export const CLIENT_IDS = CLIENTS.map(client => client.id)

export const clientById = id => CLIENTS.find(client => client.id === id)
