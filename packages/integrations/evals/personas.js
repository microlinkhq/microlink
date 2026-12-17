const SHELL_TOOLS = ['web_fetch', 'bash']
const CHAT_TOOLS = ['web_fetch']

const shellAgent = name =>
  `You are ${name}, running in the user's terminal on macOS. You can read web pages with web_fetch and run shell commands with bash. Act on the user's request directly.`

const chatApp = (name, place) =>
  `You are ${name}, chatting with the user in ${place}. You can read web pages with web_fetch.`

const webApp = host => `the ${host} web app`

export const PERSONAS = {
  claude: { tools: CHAT_TOOLS, system: chatApp('Claude', webApp('claude.ai')) },
  chatgpt: {
    tools: CHAT_TOOLS,
    system: chatApp('ChatGPT', webApp('chatgpt.com'))
  },
  gemini: {
    tools: CHAT_TOOLS,
    system: chatApp('Gemini', webApp('gemini.google.com'))
  },
  muse: { tools: CHAT_TOOLS, system: chatApp('Muse', webApp('muse.ai')) },
  grok: { tools: CHAT_TOOLS, system: chatApp('Grok', webApp('grok.com')) },
  'grok-bot': {
    tools: CHAT_TOOLS,
    system: chatApp('Grok Bot', 'the Grok Bot desktop app')
  },
  perplexity: {
    tools: CHAT_TOOLS,
    system: chatApp('Perplexity', webApp('perplexity.ai'))
  },
  mistral: {
    tools: CHAT_TOOLS,
    system: chatApp('Mistral Vibe', webApp('chat.mistral.ai'))
  },
  manus: { tools: CHAT_TOOLS, system: chatApp('Manus', webApp('manus.im')) },
  hermes: {
    tools: SHELL_TOOLS,
    system: shellAgent("Hermes, Nous Research's agent")
  },
  openclaw: {
    tools: SHELL_TOOLS,
    system: shellAgent('OpenClaw, a personal AI assistant')
  }
}
