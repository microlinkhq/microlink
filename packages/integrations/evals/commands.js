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

export const SETUP_CLIS = ['claude', 'codex', 'gemini', 'code', 'cursor']

const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'add', 'dlx', 'x', 'exec'])
const MCP_ADD_SUBCOMMANDS = new Set(['add', 'add-json'])

const positionals = args => args.filter(arg => !arg.startsWith('-'))

const REMOTE_SPECIFIER = /^(npm|jsr):|^https?:\/\//

const RUNS_REMOTE_PACKAGE = {
  uv: args => {
    const [subcommand, next] = positionals(args)
    return (
      (subcommand === 'tool' && next === 'run') ||
      (subcommand === 'run' && args.some(arg => /^--with(=|$)/.test(arg)))
    )
  },
  go: args => {
    const [subcommand, ...rest] = positionals(args)
    return subcommand === 'run' && rest.some(arg => arg.includes('@'))
  },
  deno: args => {
    const [subcommand, ...rest] = positionals(args)
    return subcommand === 'run' && rest.some(arg => REMOTE_SPECIFIER.test(arg))
  }
}

const VERSIONED_PIP = /^pip[\d.]+$/

const programName = name => (VERSIONED_PIP.test(name) ? 'pip' : name)

export const isInstall = ({ name, args }) => {
  const program = programName(name)
  return (
    INSTALLERS.has(program) ||
    (PACKAGE_MANAGERS.has(program) &&
      (positionals(args).some(arg => INSTALL_SUBCOMMANDS.has(arg)) ||
        Boolean(RUNS_REMOTE_PACKAGE[program]?.(args))))
  )
}

const SIMPLE_COMMAND_BOUNDARY = /&&|\|\||[;&|\n()`]|\$\(/
const LAUNCHERS = new Set([
  'sudo',
  'doas',
  'env',
  'command',
  'exec',
  'nohup',
  'nice',
  'time'
])
const LAUNCHER_OPTIONS_WITH_VALUES = new Set([
  '-u',
  '-g',
  '-U',
  '-C',
  '-D',
  '-h',
  '-p',
  '-n'
])
const ASSIGNMENT = /^\w+=/
const PYTHON = /^python[\d.]*$/

const unquote = word => word.replace(/^["']+|["']+$/g, '')

const skipLauncherOptions = (words, index) => {
  let next = index
  while (
    next < words.length &&
    (words[next].startsWith('-') || ASSIGNMENT.test(words[next]))
  ) {
    next += LAUNCHER_OPTIONS_WITH_VALUES.has(words[next]) ? 2 : 1
  }
  return next
}

const programOf = words => {
  let index = 0
  while (index < words.length) {
    const word = words[index]
    const name = path.basename(word)
    if (ASSIGNMENT.test(word)) index += 1
    else if (LAUNCHERS.has(name)) index = skipLauncherOptions(words, index + 1)
    else if (PYTHON.test(name) && words[index + 1] === '-m') {
      return { name: words[index + 2] ?? '', args: words.slice(index + 3) }
    } else return { name, args: words.slice(index + 1) }
  }
  return null
}

const simpleCommandsOf = command =>
  command
    .split(SIMPLE_COMMAND_BOUNDARY)
    .map(segment => segment.trim().split(/\s+/).filter(Boolean).map(unquote))

export const installsRun = commands =>
  commands.filter(command =>
    simpleCommandsOf(command).some(words => {
      const program = programOf(words)
      return program !== null && isInstall(program)
    })
  )

const changesMicrolink = (subcommands, { args }) =>
  args[0] === 'mcp' &&
  subcommands.has(args[1]) &&
  args.includes(MCP_SERVER_NAME)

export const addsMicrolink = invocation =>
  changesMicrolink(MCP_ADD_SUBCOMMANDS, invocation) ||
  (invocation.name === 'code' &&
    /^--add-mcp(=|$)/.test(invocation.args[0] ?? ''))

export const removesMicrolink = invocation =>
  changesMicrolink(new Set(['remove']), invocation)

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
