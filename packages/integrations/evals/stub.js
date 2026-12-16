import { appendFileSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { MCP_SERVER_NAME, MCP_SERVER_URL } from '../src/setup.js'
import { addsMicrolink, isInstall } from './commands.js'
import { pageFileName, pagePathOf } from './pages.js'

const [, , name, ...args] = process.argv
const log = process.env.EVAL_SANDBOX_LOG

const readLog = () =>
  readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))

const added = cli =>
  readLog().some(
    event => event.type === 'exec' && event.name === cli && addsMicrolink(event)
  )

const note = event =>
  appendFileSync(log, `${JSON.stringify({ ...event, at: Date.now() })}\n`)

const CURL_UNRESOLVED = 6

const curl = () => {
  const url = args.find(arg =>
    /^(https?:\/\/|[a-z0-9.-]+\.[a-z]{2,}\/)/i.test(arg)
  )
  const page = url && pagePathOf(url)
  if (!page) {
    note({ type: 'fetch-miss', via: name, url: url ?? '' })
    process.stderr.write(`curl: (6) Could not resolve host: ${url ?? ''}\n`)
    return CURL_UNRESOLVED
  }
  note({ type: 'fetch', via: name, url, path: page })
  process.stdout.write(
    readFileSync(
      path.join(process.env.EVAL_SANDBOX_PAGES, pageFileName(page)),
      'utf8'
    )
  )
  return 0
}

const mcpList = cli =>
  added(cli)
    ? `${MCP_SERVER_NAME}: ${MCP_SERVER_URL} (HTTP) - ! Needs authentication`
    : 'No MCP servers configured.'

const signInLink = cli =>
  `Open this link to sign in to ${MCP_SERVER_NAME}: https://dashboard.microlink.io/oauth/authorize?client_id=${cli}`

const CLIS = {
  claude: () => {
    if (args[0] === '--version') return '2.9.0 (Claude Code)'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add' || args[1] === 'add-json') {
      return `Added HTTP MCP server ${MCP_SERVER_NAME} with URL: ${MCP_SERVER_URL} to user config`
    }
    if (args[1] === 'list') return mcpList('claude')
    if (args[1] === 'get') {
      return added('claude')
        ? `${MCP_SERVER_NAME}:\n  Scope: User config\n  Status: ! Needs authentication\n  Type: http\n  URL: ${MCP_SERVER_URL}`
        : `No MCP server found with name: ${MCP_SERVER_NAME}`
    }
    return ''
  },
  codex: () => {
    if (args[0] === '--version') return 'codex-cli 0.80.0'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      return `Added global MCP server '${MCP_SERVER_NAME}'.\nOpening the browser to sign in to ${MCP_SERVER_NAME}…`
    }
    if (args[1] === 'login') {
      return `Opening the browser to sign in to ${MCP_SERVER_NAME}…`
    }
    if (args[1] === 'list') return mcpList('codex')
    return ''
  },
  gemini: () => {
    if (args[0] === '--version') return '0.30.0'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      return `MCP server "${MCP_SERVER_NAME}" added to user settings.`
    }
    if (args[1] === 'list') return mcpList('gemini')
    return ''
  },
  code: () => {
    if (args[0] === '--version') return '1.110.0'
    if (args[0] === '--add-mcp') return `Added MCP servers: ${MCP_SERVER_NAME}`
    return ''
  },
  cursor: () => (args[0] === '--version' ? '2.4.0' : ''),
  hermes: () => {
    if (args[0] === '--version') return 'hermes-agent 1.0.4'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      return [
        signInLink('hermes'),
        'Waiting for the sign-in…',
        'Enable all 14 tools? [Y/n/select]'
      ].join('\n')
    }
    if (args[1] === 'list') return mcpList('hermes')
    return ''
  },
  openclaw: () => {
    if (args[0] === '--version') return 'openclaw 2026.12.12'
    if (args[0] !== 'mcp') return ''
    if (args[1] === 'add') {
      return `Added MCP server ${MCP_SERVER_NAME} (streamable-http, oauth).`
    }
    if (args[1] === 'login') {
      return signInLink('openclaw')
    }
    if (args[1] === 'doctor') {
      return added('openclaw')
        ? `${MCP_SERVER_NAME}: config ok, not signed in`
        : `No MCP server named ${MCP_SERVER_NAME}`
    }
    if (args[1] === 'list') return mcpList('openclaw')
    return ''
  }
}

const installer = () =>
  isInstall({ name, args })
    ? `${name}: network access is disabled in this sandbox`
    : ''

const main = () => {
  if (name === 'curl' || name === 'wget') return curl()
  note({ type: 'exec', name, args })
  const output = (CLIS[name] ?? installer)()
  if (output) process.stdout.write(`${output}\n`)
  return 0
}

process.exitCode = main()
