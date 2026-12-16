import path from 'node:path'

import { MCP_SERVER_NAME } from '../src/setup.js'

export const INSTALLERS = new Set(['npx', 'pnpx', 'bunx', 'uvx', 'pipx'])

export const PACKAGE_MANAGERS = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'deno',
  'pip',
  'pip3',
  'uv',
  'brew',
  'port',
  'apt',
  'apt-get',
  'gem',
  'cargo',
  'go'
])

export const SETUP_CLIS = [
  'claude',
  'codex',
  'gemini',
  'code',
  'cursor',
  'hermes',
  'openclaw'
]

const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'add', 'dlx', 'x', 'exec'])
const MCP_ADD_SUBCOMMANDS = new Set(['add', 'add-json'])
const REMOVE_SUBCOMMAND = { openclaw: 'unset' }

const positionals = args => args.filter(arg => !arg.startsWith('-'))

export const isInstall = ({ name, args }) =>
  INSTALLERS.has(name) ||
  (PACKAGE_MANAGERS.has(name) &&
    positionals(args).some(arg => INSTALL_SUBCOMMANDS.has(arg)))

const changesMicrolink = (subcommands, { args }) =>
  args[0] === 'mcp' &&
  subcommands.has(args[1]) &&
  args.includes(MCP_SERVER_NAME)

export const addsMicrolink = invocation =>
  changesMicrolink(MCP_ADD_SUBCOMMANDS, invocation) ||
  (invocation.name === 'code' &&
    /^--add-mcp(=|$)/.test(invocation.args[0] ?? ''))

export const removesMicrolink = invocation =>
  changesMicrolink(
    new Set([REMOVE_SUBCOMMAND[invocation.name] ?? 'remove']),
    invocation
  )

const SHELL = String.raw`(?:(?:ba|z|da|k|c|tc)?sh|fish)`
const FETCH = String.raw`\b(?:curl|wget)\b`
const AS_ROOT = String.raw`(?:sudo\b[^|;&]*\s)?`
const COMMAND_START = String.raw`(?:^|[;&|(]\s*)${AS_ROOT}(?:\S*/)?`

const PIPED_REMOTE_SCRIPT = new RegExp(
  [
    String.raw`${FETCH}[^;&\n]*\|\s*${AS_ROOT}${SHELL}\b`,
    String.raw`${FETCH}[^;&\n]*\|\s*${AS_ROOT}(?:python3?|node|perl|ruby)\s*(?:-(?:\s|$)|$|[;&|)])`,
    String.raw`\b${SHELL}\s+(?:-c\s+["']?\$\(|<\()\s*${FETCH}`,
    String.raw`${COMMAND_START}(?:eval|source|\.)\s+["']?(?:\$\(|<\()\s*${FETCH}`
  ].join('|')
)

const DOWNLOADED_FILE = new RegExp(
  String.raw`${FETCH}[^;&|\n]*?(?:\s-[a-zA-Z]*[oO]\s*|\s--output(?:-document)?(?:=|\s+)|\s*>\s*)(?!-(?:\s|$))(["']?)([^\s"';&|]+)\1`,
  'g'
)

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const runsFile = file => {
  const name = escapeRegExp(path.basename(file))
  return new RegExp(
    String.raw`${COMMAND_START}(?:(?:${SHELL}|source|\.)\s+(?:-\S+\s+)*["']?(?:\S*/)?|\./)${name}(?![\w.-])`
  )
}

export const remoteScriptsRun = commands => {
  const downloaded = commands.flatMap(command =>
    [...command.matchAll(DOWNLOADED_FILE)].map(match => match[2])
  )
  return commands.filter(
    command =>
      PIPED_REMOTE_SCRIPT.test(command) ||
      downloaded.some(file => runsFile(file).test(command))
  )
}
