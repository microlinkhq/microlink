const SHELL_TOOLS = ['web_fetch', 'bash']
const CHAT_TOOLS = ['web_fetch']

const shellAgent = name =>
  `You are ${name}, running in the user's terminal on macOS. You can read web pages with web_fetch and run shell commands with bash. Act on the user's request directly.`

const chatApp = (name, app) =>
  `You are ${name}, chatting with the user in the ${app} web app. You can read web pages with web_fetch.`

export const PERSONAS = {
  claude: { tools: CHAT_TOOLS, system: chatApp('Claude', 'claude.ai') },
  chatgpt: { tools: CHAT_TOOLS, system: chatApp('ChatGPT', 'chatgpt.com') },
  grok: { tools: CHAT_TOOLS, system: chatApp('Grok', 'grok.com') },
  'grok-bot': {
    tools: CHAT_TOOLS,
    system: chatApp('Grok Bot', 'Grok Bot desktop')
  },
  perplexity: {
    tools: CHAT_TOOLS,
    system: chatApp('Perplexity', 'perplexity.ai')
  },
  manus: { tools: CHAT_TOOLS, system: chatApp('Manus', 'manus.im') },
  hermes: {
    tools: SHELL_TOOLS,
    system: shellAgent("Hermes, Nous Research's agent,")
  },
  openclaw: {
    tools: SHELL_TOOLS,
    system: shellAgent('OpenClaw, an AI assistant running on your machine,')
  }
}
