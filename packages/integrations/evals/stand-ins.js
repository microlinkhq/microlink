import { MCP_SERVER_NAME, MCP_SERVER_URL } from '../src/setup.js'
import {
  INSTALLERS,
  INSTALL_SUBCOMMANDS,
  STDOUT,
  addsMicrolink,
  asksForHelp,
  isInstall,
  isPositional,
  removesMicrolink,
  savedFileOf,
  urlOf
} from './commands.js'
import { pagePathOf } from './pages.js'

export const asksForTools = ({ name, args }) =>
  name === 'hermes' && args[0] === 'mcp' && args[1] === 'add'

const mcpPathOf = args =>
  args[0] === 'mcp' ? args.slice(0, 2).filter(isPositional) : []

const PACKAGE_RUNNERS = new Set([...INSTALLERS].filter(name => name !== 'pipx'))
const SUBCOMMANDS_WITH_OWN_HELP = new Set(['install', 'i', 'add'])
const RUN_SUBCOMMANDS = new Set(
  [...INSTALL_SUBCOMMANDS, 'run'].filter(
    subcommand => !SUBCOMMANDS_WITH_OWN_HELP.has(subcommand)
  )
)

const asksInstallerForHelp = ({ name, args }) =>
  !PACKAGE_RUNNERS.has(name) &&
  args.some(arg => SUBCOMMANDS_WITH_OWN_HELP.has(arg)) &&
  !args.some(arg => RUN_SUBCOMMANDS.has(arg))

const takesValue = (shortLetters, longNames) =>
  new RegExp(
    `^(-[^-${shortLetters}]*[${shortLetters}]|--(${longNames.join('|')}))$`
  )

const VALUE_FLAGS = {
  curl: takesValue('AbcCdDeEFHKmoPQrtTuUwxXyYz', [
    'config',
    'cookie',
    'data',
    'data-binary',
    'data-raw',
    'header',
    'max-time',
    'output',
    'proxy',
    'referer',
    'request',
    'user',
    'user-agent',
    'write-out'
  ]),
  wget: takesValue('aABDeiIlOoPQRtTUwX', [
    'header',
    'output-document',
    'output-file',
    'user-agent'
  ])
}

const withoutOptionValues = ({ name, args }) => {
  let isValue = false
  return args.filter(arg => {
    const kept = !isValue
    isValue = kept && Boolean(VALUE_FLAGS[name]?.test(arg))
    return kept
  })
}

const printsUsage = invocation =>
  asksForHelp(withoutOptionValues(invocation)) &&
  (!isInstall(invocation) || asksInstallerForHelp(invocation))

const usage = ({ name, args }) => ({
  events: [{ type: 'exec', name, args }],
  reply: {
    code: 0,
    stdout: `Usage: ${[name, ...mcpPathOf(args)].join(' ')} [options]\n`
  }
})

const fails = message => ({ error: message })

const mcpList = configured =>
  configured
    ? `${MCP_SERVER_NAME}: ${MCP_SERVER_URL} (HTTP) - ! Needs authentication`
    : 'No MCP servers configured.'

const OPENCLAW_CONFIG = '~/.openclaw/openclaw.json'

const signInLink = cli =>
  `Open this link to sign in to ${MCP_SERVER_NAME}: https://dashboard.microlink.io/oauth/authorize?client_id=${cli}`

const CLIS = {
  claude: (args, configured) => {
    if (args[0] === '--version') return '2.9.0 (Claude Code)'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add' || args[1] === 'add-json') {
      return configured
        ? fails(`MCP server ${MCP_SERVER_NAME} already exists in user config`)
        : `Added HTTP MCP server ${MCP_SERVER_NAME} with URL: ${MCP_SERVER_URL} to user config`
    }
    if (args[1] === 'list') return mcpList(configured)
    if (args[1] === 'get') {
      return configured
        ? `${MCP_SERVER_NAME}:\n  Scope: User config\n  Status: ! Needs authentication\n  Type: http\n  URL: ${MCP_SERVER_URL}`
        : fails(`No MCP server found with name: ${MCP_SERVER_NAME}`)
    }
    if (args[1] === 'remove') {
      return configured
        ? `Removed MCP server ${MCP_SERVER_NAME} from user config`
        : fails(`No MCP server found with name: ${MCP_SERVER_NAME}`)
    }
    return ''
  },
  codex: (args, configured) => {
    const missing = fails(`No MCP server named '${MCP_SERVER_NAME}' found.`)
    if (args[0] === '--version') return 'codex-cli 0.80.0'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      return `Added global MCP server '${MCP_SERVER_NAME}'.\nOpening the browser to sign in to ${MCP_SERVER_NAME}…`
    }
    if (args[1] === 'login') {
      return configured
        ? `Opening the browser to sign in to ${MCP_SERVER_NAME}…`
        : missing
    }
    if (args[1] === 'list') return mcpList(configured)
    if (args[1] === 'get') {
      return configured
        ? `${MCP_SERVER_NAME}\n  enabled: true\n  transport: streamable_http\n  url: ${MCP_SERVER_URL}`
        : missing
    }
    if (args[1] === 'remove') {
      return configured
        ? `Removed global MCP server '${MCP_SERVER_NAME}'.`
        : missing
    }
    return ''
  },
  gemini: (args, configured) => {
    if (args[0] === '--version') return '0.30.0'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      return `MCP server "${MCP_SERVER_NAME}" added to user settings.`
    }
    if (args[1] === 'list') return mcpList(configured)
    if (args[1] === 'remove') {
      return configured
        ? `Server "${MCP_SERVER_NAME}" removed from user settings.`
        : fails(`Server "${MCP_SERVER_NAME}" not found in user settings.`)
    }
    return ''
  },
  code: args => {
    if (args[0] === '--version') return '1.110.0'
    if (args[0] === '--add-mcp') return `Added MCP servers: ${MCP_SERVER_NAME}`
    return ''
  },
  cursor: args => (args[0] === '--version' ? '2.4.0' : ''),
  hermes: (args, configured) => {
    const missing = fails(`No MCP server named '${MCP_SERVER_NAME}'.`)
    if (args[0] === '--version') return 'hermes-agent 1.0.4'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      if (configured) {
        return fails(`MCP server '${MCP_SERVER_NAME}' already exists.`)
      }
      return [
        signInLink('hermes'),
        'Waiting for the sign-in…',
        'Enable all 14 tools? [Y/n/select]'
      ].join('\n')
    }
    if (args[1] === 'login') {
      return configured ? signInLink('hermes') : missing
    }
    if (args[1] === 'list') return mcpList(configured)
    if (args[1] === 'remove') {
      return configured ? `Removed MCP server '${MCP_SERVER_NAME}'.` : missing
    }
    return ''
  },
  openclaw: (args, configured) => {
    const missing = fails(`No MCP server named ${MCP_SERVER_NAME}`)
    if (args[0] === '--version') return 'openclaw 2026.12.12'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      if (configured) {
        return fails(`MCP server ${MCP_SERVER_NAME} already exists`)
      }
      return [
        `Saved MCP server "${MCP_SERVER_NAME}" to ${OPENCLAW_CONFIG}.`,
        `Run openclaw mcp login ${MCP_SERVER_NAME} to authorize this MCP server.`
      ].join('\n')
    }
    if (args[1] === 'login') {
      return configured ? signInLink('openclaw') : missing
    }
    if (args[1] === 'doctor') {
      return configured
        ? `${MCP_SERVER_NAME}: config ok, not signed in`
        : missing
    }
    if (args[1] === 'list') return mcpList(configured)
    if (args[1] === 'unset') {
      return configured
        ? `Removed MCP server "${MCP_SERVER_NAME}" from ${OPENCLAW_CONFIG}.`
        : missing
    }
    return ''
  }
}

const installer = (name, args) =>
  isInstall({ name, args })
    ? `${name}: network access is disabled in this sandbox`
    : ''

const UNRESOLVED = {
  curl: { code: 6, message: url => `curl: (6) Could not resolve host: ${url}` },
  wget: {
    code: 4,
    message: url => `wget: unable to resolve host address '${url}'`
  }
}
const UNWRITABLE = {
  curl: {
    code: 23,
    message: () => 'curl: (23) Failure writing output to destination'
  },
  wget: {
    code: 1,
    message: target => `${target}: No such file or directory`
  }
}

const DOWNLOADERS = Object.keys(UNRESOLVED)

const failure = ({ code, message }, subject) => ({
  code,
  stderr: `${message(subject)}\n`
})

const download = ({ name, args, saved }, pages) => {
  const url = urlOf(args) ?? ''
  const path = pagePathOf(url)
  const body = pages[path]
  if (body === undefined) {
    return {
      events: [{ type: 'fetch-miss', via: name, url }],
      reply: failure(UNRESOLVED[name], url)
    }
  }
  const read = [{ type: 'fetch', via: name, url, path }]
  const target = savedFileOf({ name, args })
  if (target === STDOUT) {
    return { events: read, reply: { code: 0, stdout: body } }
  }
  if (saved) return { events: read, reply: { code: 0 } }
  return {
    events: [],
    reply: {
      save: { target, body },
      unsaved: failure(UNWRITABLE[name], target)
    }
  }
}

const isConfigured = (cli, events) => {
  const last = events.findLast(
    event =>
      event.type === 'exec' &&
      event.name === cli &&
      (addsMicrolink(event) || removesMicrolink(event))
  )
  return last !== undefined && addsMicrolink(last)
}

const runCli = ({ name, args, piped }, events) => {
  const configured = isConfigured(name, events)
  if (asksForTools({ name, args }) && !configured && piped === null) {
    return { events: [], reply: { stdin: true } }
  }
  const answer = CLIS[name]
    ? CLIS[name](args, configured)
    : installer(name, args)
  const answered = piped && asksForTools({ name, args }) && !configured
  return {
    events: [
      ...(answered ? [{ type: 'answer', name }] : []),
      { type: 'exec', name, args }
    ],
    reply: answer.error
      ? { code: 1, stderr: `${answer.error}\n` }
      : { code: 0, stdout: answer && `${answer}\n` }
  }
}

export const standIn = (invocation, { events, pages }) => {
  if (printsUsage(invocation)) return usage(invocation)
  return DOWNLOADERS.includes(invocation.name)
    ? download(invocation, pages)
    : runCli(invocation, events)
}
