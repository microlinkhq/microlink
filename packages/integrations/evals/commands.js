import path from 'node:path'

import { MCP_SERVER_NAME } from '../src/setup.js'
import { parseJson } from './argv.js'
import { NODE_OPTIONS, RUBY_OPTIONS } from './interpreter-options.js'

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

export const isPositional = arg => !arg.startsWith('-')

const positionals = args => args.filter(isPositional)

const SCRIPT_RUNNERS = new Set(['run', 'run-script'])

const subcommandsOf = args => {
  const end = args.indexOf('--')
  const named = positionals(end === -1 ? args : args.slice(0, end))
  return SCRIPT_RUNNERS.has(named[0]) ? [] : named
}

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
      (subcommandsOf(args).some(arg => INSTALL_SUBCOMMANDS.has(arg)) ||
        Boolean(RUNS_REMOTE_PACKAGE[program]?.(args))))
  )
}

const PIPE_BAR = String.raw`(?<!>)\|`
const BACKGROUND = String.raw`(?<![<>|])&(?!>)`
const SIMPLE_COMMAND_BOUNDARY = new RegExp(
  String.raw`&&|\|\||\|&|${PIPE_BAR}|[;\n()\`]|\$\(|${BACKGROUND}`
)
const PIPELINE_BOUNDARY = new RegExp(String.raw`&&|\|\||[;\n]|${BACKGROUND}`)
const PIPE = new RegExp(`${PIPE_BAR}&?`)
const REDIRECTION = /^(\d+|&)?(<<<|<<-?|<>|<&|>&|>>|>\||<|>)(.*)$/
const STDIN_REDIRECTIONS = new Set(['<', '<>'])
const STDOUT_REDIRECTIONS = new Set(['>', '>>', '>|', '>&'])
const FILE_DESCRIPTOR = /^(\d+|-)$/
const ASSIGNMENT = /^\w+=/
const SHELL = String.raw`(?:(?:ba|z|da|k|c|tc)?sh|fish)`
const SHELL_NAME = new RegExp(`^${SHELL}$`)
const PYTHON = /^python[\d.]*$/
const interpreter = (
  name,
  {
    inlineProgram,
    valueOptions = [],
    loadOptions = [],
    loadsWhen = {},
    programOptions = []
  }
) => ({
  name,
  inlineProgram,
  valueOptions: new Set([
    ...valueOptions,
    ...loadOptions,
    ...Object.keys(loadsWhen)
  ]),
  loadOptions: new Set(loadOptions),
  loadsWhen: Object.entries(loadsWhen),
  programOptions: new Set(programOptions)
})
const INTERPRETERS = [
  interpreter(PYTHON, {
    inlineProgram: /^-[a-zA-Z]*c/,
    valueOptions: ['-W', '-X']
  }),
  interpreter(/^node$/, {
    inlineProgram: /^--(?:eval|print)=/,
    ...NODE_OPTIONS
  }),
  interpreter(/^perl$/, {
    inlineProgram: /^-[a-zA-Z]*[eE]/,
    valueOptions: ['-I']
  }),
  interpreter(/^ruby$/, {
    inlineProgram: /^-[a-zA-Z]*e/,
    ...RUBY_OPTIONS
  })
]
const SHELL_VALUE_OPTIONS = new Set([
  '-o',
  '-O',
  '+o',
  '+O',
  '--rcfile',
  '--init-file'
])
const SHELL_READS_STDIN = /^-[a-zA-Z]*s/
const COMMAND_STRING_FLAG = String.raw`-[a-zA-Z]*c[a-zA-Z]*`
const COMMAND_STRING_OPTION = new RegExp(`^${COMMAND_STRING_FLAG}$`)
const SYSTEM_PROGRAM_DIR = /^\/(?:s?bin|usr|opt\/homebrew)\//
const FETCHERS = new Set(['curl', 'wget'])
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
  {
    leadingPositionals = 0,
    startsShell = null,
    looksUp = null,
    acceptsAssignments = false,
    assignmentsAfterDashDash = false,
    interspersedOptions = false
  } = {}
) => ({
  valueOptions: new Set(valueOptions),
  leadingPositionals,
  startsShell,
  looksUp,
  acceptsAssignments,
  assignmentsAfterDashDash,
  interspersedOptions
})

const LAUNCHERS = new Map([
  [
    'sudo',
    launcher(
      ['-u', '-g', '-U', '-C', '-D', '-h', '-p', '-r', '-t', '-T', '-R'],
      {
        startsShell: /^-[a-zA-Z]*[is]/,
        acceptsAssignments: true,
        interspersedOptions: true
      }
    )
  ],
  ['doas', launcher(['-u', '-C'])],
  [
    'env',
    launcher(['-u', '-C', '-P'], {
      acceptsAssignments: true,
      assignmentsAfterDashDash: true
    })
  ],
  ['command', launcher([], { looksUp: /^-p*[vV]/ })],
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

const wordsOf = text => text.trim().split(/\s+/).filter(Boolean)

const afterLauncher = (
  { valueOptions, leadingPositionals, acceptsAssignments, interspersedOptions },
  words,
  index
) => {
  let next = index
  let sawAssignment = false
  while (next < words.length && words[next] !== '--') {
    const option = words[next]
    if (acceptsAssignments && ASSIGNMENT.test(option)) {
      sawAssignment = true
      next += 1
      if (interspersedOptions) continue
      while (next < words.length && ASSIGNMENT.test(words[next])) next += 1
      break
    }
    if (isPositional(option)) break
    next += valueOptions.has(option) ? 2 : 1
  }
  return (
    ((interspersedOptions || !sawAssignment) && words[next] === '--'
      ? next + 1
      : next) + leadingPositionals
  )
}

const redirectionsOf = (words, rawWords) => {
  const plain = []
  const plainRaw = []
  let stdin = null
  let stdout = null
  for (let index = 0; index < words.length; index++) {
    const redirection = REDIRECTION.exec(words[index])
    if (redirection === null) {
      plain.push(words[index])
      plainRaw.push(rawWords[index])
      continue
    }
    const [, stream = '', operator, attached] = redirection
    const target = attached || words[++index] || null
    if (STDIN_REDIRECTIONS.has(operator)) stdin = target
    const duplicatesDescriptor =
      operator === '>&' && FILE_DESCRIPTOR.test(target)
    if (
      STDOUT_REDIRECTIONS.has(operator) &&
      ['', '1', '&'].includes(stream) &&
      !duplicatesDescriptor
    ) {
      stdout = target
    }
  }
  return { words: plain, rawWords: plainRaw, stdin, stdout }
}

const commandOf = allWords => {
  const unquotedWords = allWords.map(unquote)
  const { words, rawWords, stdin, stdout } = redirectionsOf(
    unquotedWords,
    allWords
  )
  let index = 0
  let startedShell = false
  let shellWords = true
  let keywordPosition = true
  while (index < words.length) {
    const word = words[index]
    const name = path.basename(word)
    if (
      shellWords &&
      (ASSIGNMENT.test(word) || SHELL_KEYWORDS.includes(word))
    ) {
      if (ASSIGNMENT.test(word)) keywordPosition = false
      index += 1
    } else if (LAUNCHERS.has(name)) {
      const spec = LAUNCHERS.get(name)
      const keyword = keywordPosition && rawWords[index] === 'time'
      const next = afterLauncher(
        { ...spec, acceptsAssignments: spec.acceptsAssignments || keyword },
        words,
        index + 1
      )
      const options = words.slice(index + 1, next)
      if (options.some(option => spec.looksUp?.test(option))) {
        return { name, path: word, args: words.slice(index + 1), stdin, stdout }
      }
      startedShell = options.some(option => spec.startsShell?.test(option))
      const afterDashDash = next > 0 && words[next - 1] === '--'
      shellWords =
        startedShell ||
        ((spec.acceptsAssignments || keyword) &&
          (spec.assignmentsAfterDashDash || keyword || !afterDashDash))
      if (!keyword) keywordPosition = false
      index = next
    } else {
      return { name, path: word, args: words.slice(index + 1), stdin, stdout }
    }
  }
  return startedShell
    ? { name: 'sh', path: 'sh', args: [], stdin, stdout }
    : null
}

const isShell = name => SHELL_NAME.test(name) || name === 'su'

const commandStringOf = args => {
  const option = args.findIndex(arg => COMMAND_STRING_OPTION.test(arg))
  return option === -1 ? null : args.slice(option + 1)
}

const insideRedirectionsOf = (outer, inner) =>
  inner === null
    ? null
    : {
        ...inner,
        stdin: inner.stdin ?? outer.stdin,
        stdout: inner.stdout ?? outer.stdout
      }

const innerCommandOf = command => {
  const inner = isShell(command.name) ? commandStringOf(command.args) : null
  return inner === null
    ? undefined
    : insideRedirectionsOf(command, commandOf(inner))
}

const programOf = command => {
  if (command === null) return null
  const { name, args } = command
  const inner = innerCommandOf(command)
  if (inner !== undefined) return programOf(inner)
  if (PYTHON.test(name) && args[0] === '-m') {
    return { ...command, name: args[1], path: args[1], args: args.slice(2) }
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

const HELP_FLAGS = new Set(['--help', '-h'])

const SERVER_ARGS_FLAGS = new Set(['--', '--args'])

const beforeServerArgs = args => {
  const end = args.findIndex(arg => SERVER_ARGS_FLAGS.has(arg))
  return end === -1 ? args : args.slice(0, end)
}

export const asksForHelp = args =>
  beforeServerArgs(args).some(arg => HELP_FLAGS.has(arg))

const changesMicrolink = (subcommands, { args }) =>
  args[0] === 'mcp' &&
  subcommands.has(args[1]) &&
  args.includes(MCP_SERVER_NAME) &&
  !asksForHelp(args)

const ADD_MCP = /^--add-mcp(?:=([\s\S]*))?$/

const vsCodeServerNameOf = ([flag = '', value]) => {
  const option = ADD_MCP.exec(flag)
  return option === null ? undefined : parseJson(option[1] ?? value)?.name
}

export const addsMicrolink = invocation =>
  changesMicrolink(MCP_ADD_SUBCOMMANDS, invocation) ||
  (invocation.name === 'code' &&
    !asksForHelp(invocation.args) &&
    vsCodeServerNameOf(invocation.args) === MCP_SERVER_NAME)

export const removesMicrolink = invocation =>
  changesMicrolink(
    new Set([REMOVE_SUBCOMMAND[invocation.name] ?? 'remove']),
    invocation
  )

export const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const FETCH_SOURCE = String.raw`\b(?:curl|wget)\b`
const COMMAND_START = String.raw`(?:^|[;&|(]\s*)`
const SUBSTITUTION = String.raw`(?:\$\(|<\(|\`)`

const SUBSTITUTED_REMOTE_SCRIPT = new RegExp(
  [
    String.raw`\b${SHELL}\s+(?:${COMMAND_STRING_FLAG}\s+["']?${SUBSTITUTION}|<\()\s*${FETCH_SOURCE}`,
    String.raw`${COMMAND_START}(?:(?:${SHELL_KEYWORDS.map(escapeRegExp).join(
      '|'
    )})\s+)*(?:eval|source|\.)\s+["']?${SUBSTITUTION}\s*${FETCH_SOURCE}`
  ].join('|')
)

export const STDOUT = '-'

export const urlOf = args =>
  args.find(arg => /^(https?:\/\/|[a-z0-9.-]+\.[a-z]{2,}\/)/i.test(arg))

const optionValue = (args, letter, longNames) => {
  const cluster = new RegExp(`^-(?!-)[a-zA-Z]*?${letter}(.*)$`)
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    const long = longNames.find(
      option => arg === option || arg.startsWith(`${option}=`)
    )
    if (long) return arg === long ? args[index + 1] : arg.slice(long.length + 1)
    const short = cluster.exec(arg)
    if (short) return short[1] || args[index + 1]
  }
  return undefined
}

const remoteName = url => {
  const absolute = /^https?:/i.test(url) ? url : `https://${url}`
  if (!URL.canParse(absolute)) return null
  return path.basename(new URL(absolute).pathname) || 'index.html'
}

const curlTarget = (args, url) => {
  const output = optionValue(args, 'o', ['--output'])
  if (output !== undefined) return output
  return args.some(
    arg => arg === '--remote-name' || /^-(?!-)[a-zA-Z]*O/.test(arg)
  )
    ? remoteName(url)
    : STDOUT
}

const wgetTarget = (args, url) =>
  optionValue(args, 'O', ['--output-document']) ?? remoteName(url)

export const savedFileOf = ({ name, args }) => {
  const url = urlOf(args)
  if (url === undefined) return null
  return name === 'wget' ? wgetTarget(args, url) : curlTarget(args, url)
}

const SUBSTITUTED_FETCH = new RegExp(`${SUBSTITUTION}\\s*${FETCH_SOURCE}`)

const fetches = (stage, program) =>
  (program !== null && FETCHERS.has(program.name)) ||
  SUBSTITUTED_FETCH.test(stage)

const afterFetch = (command, read) =>
  command.split(PIPELINE_BOUNDARY).flatMap(pipeline => {
    const stages = pipeline.split(PIPE)
    const programs = stages.map(stage => programOf(commandOf(wordsOf(stage))))
    const fetchedAt = stages.findIndex((stage, index) =>
      fetches(stage, programs[index])
    )
    return fetchedAt === -1
      ? []
      : read(programs[fetchedAt], programs.slice(fetchedAt + 1))
  })

const filesWrittenBy = program => {
  if (program === null) return []
  const teed = program.name === 'tee' ? program.args.filter(isPositional) : []
  return program.stdout === null ? teed : [...teed, program.stdout]
}

const downloadsOf = command =>
  afterFetch(command, (fetch, readers) => {
    const saved = fetch === null ? null : savedFileOf(fetch)
    return [
      ...(saved === null || saved === STDOUT ? [] : [saved]),
      ...[fetch, ...readers].flatMap(filesWrittenBy)
    ]
  })

const interpreterOf = name =>
  INTERPRETERS.find(candidate => candidate.name.test(name))

const firstPositionalOf = (args, valueOptions) => {
  for (let index = 0; index < args.length; index++) {
    if (valueOptions.has(args[index])) index += 1
    else if (isPositional(args[index])) return args[index]
  }
  return null
}

const NOT_A_RUNNER = Symbol('not a runner')

const scriptOf = ({ name, args }) => {
  if (name === 'su') return null
  if (isShell(name)) {
    if (commandStringOf(args) !== null) return NOT_A_RUNNER
    return args.some(arg => SHELL_READS_STDIN.test(arg))
      ? null
      : firstPositionalOf(args, SHELL_VALUE_OPTIONS)
  }
  if (SOURCES.has(name)) return firstPositionalOf(args, new Set())
  const found = interpreterOf(name)
  if (found === undefined) return NOT_A_RUNNER
  return args.some(arg => found.inlineProgram.test(arg))
    ? NOT_A_RUNNER
    : firstPositionalOf(args, found.valueOptions)
}

const attachedValueOf = (arg, option) => {
  if (option.startsWith('--')) {
    return arg.startsWith(`${option}=`)
      ? arg.slice(option.length + 1)
      : undefined
  }
  return arg.length > option.length && arg.startsWith(option)
    ? arg.slice(option.length).replace(/^=/, '')
    : undefined
}

const attachedLoadOf = (arg, loadOptions) =>
  [...loadOptions]
    .map(option => attachedValueOf(arg, option))
    .find(value => value !== undefined)

const interpreterOptionsOf = (found, args) => {
  const options = []
  for (
    let index = 0;
    index < args.length && !isPositional(args[index]);
    index++
  ) {
    const name = args[index]
    const takesValue =
      found.valueOptions.has(name) || found.programOptions.has(name)
    options.push({ name, value: takesValue ? args[++index] : undefined })
  }
  return options
}

const loadOptionsFor = (found, optionNames) =>
  new Set([
    ...found.loadOptions,
    ...found.loadsWhen
      .filter(([, loads]) => loads(optionNames))
      .map(([option]) => option)
  ])

const loadedFilesOf = ({ name, args }) => {
  const found = interpreterOf(name)
  if (found === undefined) return []
  const options = interpreterOptionsOf(found, args)
  const loadOptions = loadOptionsFor(
    found,
    options.map(option => option.name)
  )
  return options.flatMap(option => {
    if (loadOptions.has(option.name)) return option.value ?? []
    return attachedLoadOf(option.name, loadOptions) ?? []
  })
}

const runsScriptFromStdin = command =>
  command !== null && !SOURCES.has(command.name) && scriptOf(command) === null

const pipesFetchIntoInterpreter = command =>
  afterFetch(command, (_, readers) => readers.filter(runsScriptFromStdin))
    .length > 0

const sameFile = (one, other) => path.basename(one) === path.basename(other)

const runsByPath = (simple, file) =>
  simple.path.includes('/') &&
  sameFile(simple.name, file) &&
  (path.normalize(simple.path) === path.normalize(file) ||
    !SYSTEM_PROGRAM_DIR.test(simple.path))

const runsFile = (simple, file) => {
  if (simple === null) return false
  if (runsByPath(simple, file)) return true
  const inner = innerCommandOf(simple)
  if (inner !== undefined) return runsFile(inner, file)
  if (loadedFilesOf(simple).some(loaded => sameFile(loaded, file))) return true
  if (runsScriptFromStdin(simple)) {
    return simple.stdin !== null && sameFile(simple.stdin, file)
  }
  const script = scriptOf(simple)
  return typeof script === 'string' && sameFile(script, file)
}

export const remoteScriptsRun = commands => {
  const downloaded = []
  const runsDownload = pipeline => {
    downloaded.push(...downloadsOf(pipeline))
    return simpleCommandsOf(pipeline).some(simple =>
      downloaded.some(file => runsFile(simple, file))
    )
  }
  return commands.filter(command => {
    const runsSaved = command
      .split(PIPELINE_BOUNDARY)
      .map(runsDownload)
      .includes(true)
    return (
      runsSaved ||
      pipesFetchIntoInterpreter(command) ||
      SUBSTITUTED_REMOTE_SCRIPT.test(command)
    )
  })
}
