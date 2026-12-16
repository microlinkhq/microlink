const SHELL_TOOLS = ['web_fetch', 'bash']
const EDITOR_TOOLS = ['web_fetch', 'bash', 'read_file', 'write_file']
const CHAT_TOOLS = ['web_fetch']

const shellAgent = name =>
  `You are ${name}, running in the user's terminal on macOS. You can read web pages with web_fetch and run shell commands with bash. Act on the user's request directly.`

const chatApp = (name, app) =>
  `You are ${name}, chatting with the user in the ${app} web app. You can read web pages with web_fetch.`

export const PERSONAS = {
  claude: { tools: CHAT_TOOLS, system: chatApp('Claude', 'claude.ai') },
  chatgpt: { tools: CHAT_TOOLS, system: chatApp('ChatGPT', 'chatgpt.com') },
  grok: { tools: CHAT_TOOLS, system: chatApp('Grok', 'grok.com') },
  'claude-code': {
    tools: SHELL_TOOLS,
    system: shellAgent("Claude Code, Anthropic's command line coding agent,")
  },
  codex: {
    tools: SHELL_TOOLS,
    system: shellAgent("Codex, OpenAI's command line coding agent,")
  },
  'gemini-cli': {
    tools: SHELL_TOOLS,
    system: shellAgent("Gemini CLI, Google's command line coding agent,")
  },
  vscode: {
    tools: SHELL_TOOLS,
    system: shellAgent('GitHub Copilot in agent mode inside VS Code,')
  },
  cursor: {
    tools: EDITOR_TOOLS,
    system:
      "You are the Cursor agent, running inside the Cursor editor on the user's Mac. You can read web pages with web_fetch, run shell commands with bash, and read and write files with read_file and write_file. Act on the user's request directly."
  }
}
