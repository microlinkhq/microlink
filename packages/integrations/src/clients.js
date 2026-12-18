import {
  CLAUDE_CONNECTOR_URL,
  HERMES_COMMAND,
  MANUS_CONNECTORS_URL,
  MCP_SERVER_URL,
  OPENCLAW_CHECK_COMMAND,
  OPENCLAW_COMMAND,
  OPENCLAW_LOGIN_COMMAND
} from './setup.js'

const code = text => ({ code: text })

const CANNOT_ADD = 'You cannot add a connector to yourself.'

export const CLIENTS = [
  {
    id: 'claude',
    label: 'Claude',
    notes: [
      'Claude Desktop and the Claude mobile apps use the connectors of your Claude account, so one setup covers them too.',
      'The Claude Free plan allows one custom connector. Team and Enterprise workspaces need an owner to add it.'
    ],
    agent: [
      `${CANNOT_ADD} Reply with this link and ask the person to open it, press **Add**, then **Connect**, and sign in to Microlink:`,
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
      `${CANNOT_ADD} Tell the person to open chatgpt.com on a computer, go to **Plugins**, press **+**, choose **Add custom MCP server**, name it Microlink, paste this URL, choose **OAuth**, accept the risk warning, then choose **Create as a plugin** and sign in to Microlink:`,
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'gemini',
    label: 'Gemini',
    notes: [
      'Custom apps need a personal Google Account with History turned on, and a person 18 or over in the US. They are added in the Gemini web app, in English, then work in the Gemini mobile app too.'
    ],
    agent: [
      `${CANNOT_ADD} Tell the person to open gemini.google.com/apps on a computer, which is **Connected Apps** in the Gemini **Settings**. Under **Custom apps**, if they already have a custom app, they choose **Add a custom app**; if not, they use the **Add a custom app link to get started** field. They paste this URL there, click **Next** and sign in to Microlink:`,
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'muse',
    label: 'Muse',
    notes: [
      'Muse builds the connector itself when asked in a chat. The only steps left for the account owner are pressing **Connect** and signing in to Microlink.'
    ],
    agent: [
      'You can add this connector yourself: create a custom connector named Microlink by this URL. Then ask the person to press **Connect** on the card and sign in to Microlink:',
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'grok',
    label: 'Grok',
    notes: [
      'These steps cover two apps: Grok, on grok.com and in the Grok mobile apps, and Grok Bot, the agent that comes with the Premium, Super and Ultra plans. Grok Bot apps belong to your account, so a connector added in its desktop app works on your phone too.',
      'For grok.com on Grok Business, an admin adds the connector in the xAI console first, then members connect it at grok.com/connectors.'
    ],
    agent: [
      'If you can add an MCP server yourself, as Grok Bot can, add one named Microlink by this URL and ask the person to sign in to Microlink when the card asks (it reads **Connect**, **Authorize** or **Authenticate**). If you cannot, tell the person to open grok.com/connectors, press **New Connector**, choose **Custom**, paste this URL and sign in to Microlink. In the Grok Bot desktop app, tell them to open **Connect apps** instead, choose **Add a custom connector**, name it Microlink, set **Type** to **Remote HTTPS**, paste this URL, choose **Add plugin** and sign in to Microlink:',
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'perplexity',
    label: 'Perplexity',
    notes: [
      'These are the steps on the web. In the Mac app, choose **Add custom**, then **Connector** and **Add MCP connector**, name it Microlink and paste the URL. Under **Advanced**, set **Authentication** to **OAuth** and **Transport** to **Streamable HTTP**, accept the notice, press **Add**, then select the Microlink connector and sign in to Microlink. In an Enterprise organization, an admin may need to allow members to add custom connectors.'
    ],
    agent: [
      `${CANNOT_ADD} Tell the person to open **Plugins** in the Perplexity sidebar, choose **Add custom**, then **Add MCP connector** and **Remote**, name it Microlink and paste this URL. Under **Advanced**, set **Authentication** to **OAuth** and **Transport** to **Streamable HTTP**. Then accept the notice, choose **Add as plugin**, press **Connect** and sign in to Microlink:`,
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'mistral',
    label: 'Mistral',
    notes: [
      'Vibe is the new name of Le Chat. Only an administrator can add a connector; on the Free and Pro plans, the account owner is the administrator.'
    ],
    agent: [
      `${CANNOT_ADD} Tell the person to open **Connectors** in Mistral Vibe on the web, click **+ Add Connector** and switch to the **Custom MCP Connector** tab. They set **Connector name** to microlink, paste this URL as **Server URL**, click **Connect** and sign in to Microlink:`,
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'manus',
    label: 'Manus',
    notes: [],
    agent: [
      `${CANNOT_ADD} Tell the person to open Connectors at ${MANUS_CONNECTORS_URL}, choose **Create**, then **Add MCP by URL**, name it Microlink, paste this URL and choose **Save**. If Manus asks them to sign in, they sign in to Microlink:`,
      code(MCP_SERVER_URL)
    ]
  },
  {
    id: 'hermes',
    label: 'Hermes',
    notes: [
      'Hermes keeps the server in `~/.hermes/config.yaml`, so it is available in every session after this.'
    ],
    agent: [
      'Run this yourself with your terminal tool now, before you ask the person anything. It prints the sign-in link they need:',
      code(HERMES_COMMAND),
      'Give the person that link and ask them to sign in to Microlink. When the command asks `Enable all N tools? [Y/n/select]`, ask the person which tools to enable and answer with their choice: **Y** enables every Microlink tool, and so does an empty answer, so never pipe one in. If your terminal cannot answer a running command, let it stop there and run it again with their choice. Then run `/reload mcp` or start a new session so the tools load. Ask the person to run it in their own terminal only if you have no terminal tool.'
    ]
  },
  {
    id: 'openclaw',
    label: 'OpenClaw',
    notes: [
      'Keep `--transport streamable-http`: without it, OpenClaw connects over SSE.'
    ],
    agent: [
      'Run this, or ask the person to run it if you cannot:',
      code(OPENCLAW_COMMAND),
      'Then ask the person to run',
      code(OPENCLAW_LOGIN_COMMAND),
      'and sign in to Microlink through the link it prints or the browser it opens. To check it, run',
      code(OPENCLAW_CHECK_COMMAND)
    ]
  }
]

export const CLIENT_IDS = CLIENTS.map(client => client.id)

export const clientById = id => CLIENTS.find(client => client.id === id)
