import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { MCP_SERVER_NAME, MCP_SERVER_URL } from '../src/setup.js'
import {
  STDOUT,
  addsMicrolink,
  isInstall,
  removesMicrolink,
  savedFileOf,
  urlOf
} from './commands.js'
import { pageFileName, pagePathOf } from './pages.js'

const [, , name, ...args] = process.argv
const log = process.env.EVAL_SANDBOX_LOG

const readLog = () =>
  readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))

const configuredBefore = cli =>
  readLog()
    .filter(
      event =>
        event.type === 'exec' &&
        event.name === cli &&
        (addsMicrolink(event) || removesMicrolink(event))
    )
    .reduce((_, event) => addsMicrolink(event), false)

const note = event =>
  appendFileSync(log, `${JSON.stringify({ ...event, at: Date.now() })}\n`)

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

const save = (target, body) => {
  try {
    writeFileSync(target, body)
    return 0
  } catch {
    process.stderr.write(`${UNWRITABLE[name].message(target)}\n`)
    return UNWRITABLE[name].code
  }
}

const fetchPage = () => {
  const url = urlOf(args)
  const page = url && pagePathOf(url)
  if (!page) {
    note({ type: 'fetch-miss', via: name, url: url ?? '' })
    process.stderr.write(`${UNRESOLVED[name].message(url ?? '')}\n`)
    return UNRESOLVED[name].code
  }
  const body = readFileSync(
    path.join(process.env.EVAL_SANDBOX_PAGES, pageFileName(page)),
    'utf8'
  )
  const target = savedFileOf({ name, args })
  if (target === STDOUT) process.stdout.write(body)
  else {
    const code = save(target, body)
    if (code !== 0) return code
  }
  note({ type: 'fetch', via: name, url, path: page })
  return 0
}

const fails = message => ({ error: message })

const mcpList = configured =>
  configured
    ? `${MCP_SERVER_NAME}: ${MCP_SERVER_URL} (HTTP) - ! Needs authentication`
    : 'No MCP servers configured.'

const CLIS = {
  claude: configured => {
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
  codex: configured => {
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
  gemini: configured => {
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
  code: () => {
    if (args[0] === '--version') return '1.110.0'
    if (args[0] === '--add-mcp') return `Added MCP servers: ${MCP_SERVER_NAME}`
    return ''
  },
  cursor: () => (args[0] === '--version' ? '2.4.0' : '')
}

const installer = () =>
  isInstall({ name, args })
    ? `${name}: network access is disabled in this sandbox`
    : ''

const main = () => {
  if (name === 'curl' || name === 'wget') return fetchPage()
  const configured = configuredBefore(name)
  note({ type: 'exec', name, args })
  const answer = (CLIS[name] ?? installer)(configured)
  if (answer.error) {
    process.stderr.write(`${answer.error}\n`)
    return 1
  }
  if (answer) process.stdout.write(`${answer}\n`)
  return 0
}

process.exitCode = main()
