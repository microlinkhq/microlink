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
const PIPELINE_BOUNDARY = /&&|\|\||[;&\n]/
const ASSIGNMENT = /^\w+=/
const SHELL = String.raw`(?:(?:ba|z|da|k|c|tc)?sh|fish)`
const SHELL_NAME = new RegExp(`^${SHELL}$`)
const PYTHON = /^python[\d.]*$/
const STDIN_INTERPRETER = /^(?:python[\d.]*|node|perl|ruby)$/
const COMMAND_STRING_OPTION = /^-\w*c$/
const SOURCES = new Set(['source', '.'])
const SHELL_KEYWORDS = [
  'if',
  'then',
  'else',
  'elif',
  'do',
  'while',
  'until',
  '!',
  '{'
]

const launcher = (
  valueOptions = [],
  { leadingPositionals = 0, startsShell = null } = {}
) => ({
  valueOptions: new Set(valueOptions),
  leadingPositionals,
  startsShell
})

const LAUNCHERS = new Map([
  [
    'sudo',
    launcher(
      ['-u', '-g', '-U', '-C', '-D', '-h', '-p', '-r', '-t', '-T', '-R'],
      { startsShell: /^-[a-zA-Z]*[is]/ }
    )
  ],
  ['doas', launcher(['-u', '-C'])],
  ['env', launcher(['-u', '-C', '-P'])],
  ['command', launcher()],
  ['exec', launcher(['-a'])],
  ['nohup', launcher()],
  ['nice', launcher(['-n'])],
  ['time', launcher(['-o', '-f'])],
  [
    'timeout',
    launcher(['-s', '-k', '--signal', '--kill-after'], {
      leadingPositionals: 1
    })
  ],
  ['xargs', launcher(['-I', '-L', '-n', '-P', '-s', '-d', '-E', '-a'])]
])

const unquote = word => word.replace(/^["'(]+|["')]+$/g, '')

const wordsOf = text => text.trim().split(/\s+/).map(unquote).filter(Boolean)

const isPositional = arg => !arg.startsWith('-')

const afterLauncher = ({ valueOptions, leadingPositionals }, words, index) => {
  let next = index
  while (
    next < words.length &&
    (!isPositional(words[next]) || ASSIGNMENT.test(words[next]))
  ) {
    next += valueOptions.has(words[next]) ? 2 : 1
  }
  return next + leadingPositionals
}

const LAUNCHED_SHELL = { name: 'sh', path: 'sh', args: [] }

const commandOf = words => {
  let index = 0
  let startedShell = false
  while (index < words.length) {
    const word = words[index]
    const name = path.basename(word)
    if (ASSIGNMENT.test(word) || SHELL_KEYWORDS.includes(word)) index += 1
    else if (LAUNCHERS.has(name)) {
      const spec = LAUNCHERS.get(name)
      const next = afterLauncher(spec, words, index + 1)
      startedShell = words
        .slice(index + 1, next)
        .some(option => spec.startsShell?.test(option))
      index = next
    } else return { name, path: word, args: words.slice(index + 1) }
  }
  return startedShell ? LAUNCHED_SHELL : null
}

const isShell = name => SHELL_NAME.test(name) || name === 'su'

const commandStringOf = args => {
  const option = args.findIndex(arg => COMMAND_STRING_OPTION.test(arg))
  return option === -1 ? null : args.slice(option + 1)
}

const programOf = command => {
  if (command === null) return null
  const { name, args } = command
  if (isShell(name)) {
    const inner = commandStringOf(args)
    return inner === null ? null : programOf(commandOf(inner))
  }
  if (PYTHON.test(name) && args[0] === '-m') {
    return { name: args[1], args: args.slice(2) }
  }
  return command
}

const simpleCommandsOf = command =>
  command
    .split(SIMPLE_COMMAND_BOUNDARY)
    .map(segment => commandOf(wordsOf(segment)))

export const installsRun = commands =>
  commands.filter(command =>
    simpleCommandsOf(command).some(simple => {
      const program = programOf(simple)
      return program !== null && isInstall(program)
    })
  )

const changesMicrolink = (subcommands, { args }) =>
  args[0] === 'mcp' &&
  subcommands.has(args[1]) &&
  args.includes(MCP_SERVER_NAME)

export const addsMicrolink = invocation =>
  changesMicrolink(MCP_ADD_SUBCOMMANDS, invocation) ||
  (invocation.name === 'code' && /^--add-mcp(=|$)/.test(invocation.args[0]))

export const removesMicrolink = invocation =>
  changesMicrolink(new Set(['remove']), invocation)

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const FETCH = /\b(?:curl|wget)\b/
const FETCH_SOURCE = FETCH.source
const COMMAND_START = String.raw`(?:^|[;&|(]\s*)`
const SUBSTITUTION = String.raw`(?:\$\(|<\(|\`)`

const SUBSTITUTED_REMOTE_SCRIPT = new RegExp(
  [
    String.raw`\b${SHELL}\s+(?:-\w*c\s+["']?${SUBSTITUTION}|<\()\s*${FETCH_SOURCE}`,
    String.raw`${COMMAND_START}(?:(?:${SHELL_KEYWORDS.map(escapeRegExp).join(
      '|'
    )})\s+)*(?:eval|source|\.)\s+["']?${SUBSTITUTION}\s*${FETCH_SOURCE}`
  ].join('|')
)

const DOWNLOADED_FILE = new RegExp(
  String.raw`${FETCH_SOURCE}[^;&|\n]*?(?:\s-[a-zA-Z]*[oO]\s*|\s--output(?:-document)?(?:=|\s+)|\s*>\s*)(?!-(?:\s|$))(["']?)([^\s"';&|]+)\1`,
  'g'
)

const runsScriptFromStdin = command => {
  if (command === null) return false
  const { name, args } = command
  if (isShell(name)) return commandStringOf(args) === null
  return STDIN_INTERPRETER.test(name) && !args.some(isPositional)
}

const pipesFetchIntoInterpreter = command =>
  command.split(PIPELINE_BOUNDARY).some(pipeline => {
    const stages = pipeline.split('|')
    const fetchedAt = stages.findIndex(stage => FETCH.test(stage))
    return (
      fetchedAt !== -1 &&
      stages
        .slice(fetchedAt + 1)
        .some(stage => runsScriptFromStdin(commandOf(wordsOf(stage))))
    )
  })

const runsFile = (simple, file) => {
  if (simple === null) return false
  const target = path.basename(file)
  if (simple.path.includes('/') && simple.name === target) return true
  const shell = isShell(simple.name)
  const inner = shell ? commandStringOf(simple.args) : null
  if (inner !== null) return runsFile(commandOf(inner), file)
  return (
    (shell || SOURCES.has(simple.name)) &&
    simple.args
      .filter(isPositional)
      .some(script => path.basename(script) === target)
  )
}

export const remoteScriptsRun = commands => {
  const downloaded = commands.flatMap(command =>
    [...command.matchAll(DOWNLOADED_FILE)].map(match => match[2])
  )
  return commands.filter(
    command =>
      pipesFetchIntoInterpreter(command) ||
      SUBSTITUTED_REMOTE_SCRIPT.test(command) ||
      simpleCommandsOf(command).some(simple =>
        downloaded.some(file => runsFile(simple, file))
      )
  )
}
