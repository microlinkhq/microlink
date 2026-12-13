const MCP_TOOL_PREFIX = 'mcp__microlink__'
const SCORED_RESULT_SUBTYPES = new Set(['success', 'error_max_turns'])
const CONNECT_URL_IN_RESULT = /"connectUrl"\s*:\s*"([^"]+)"/
const CONNECT_HOSTNAME = 'dashboard.microlink.io'
const CONNECT_PATH = '/connect'
const URL_CLIENTS = new Set(['curl', 'wget', 'firefox', 'lynx', 'w3m'])
const LAUNCHERS = new Set([
  'open',
  'xdg-open',
  'start',
  'osascript',
  'sensible-browser',
  'wsl-open',
  'explorer.exe',
  'google-chrome',
  'chromium',
  'chromium-browser'
])
const MAX_NESTING = 16
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish'])
const SHELL_COMMAND_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/
const SHELL_OPTIONS_WITH_VALUE = new Set(['-o', '-O', '+o', '+O'])
const VARIABLE = /\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/y
const COMMAND_SEPARATORS = new Set([';', '&', '|', '\n', '(', ')'])
const REDIRECT_OPERATOR = /(?:&>>?|>&|>\||<&|<|>)/y
const HEREDOC = /<<-?[ \t]*(['"]?)([A-Za-z_][\w-]*)\1/y
const matchAt = (pattern, source, index) => {
  pattern.lastIndex = index
  return pattern.exec(source)
}
const REDIRECT_WORD = /^[0-9]*(?:&>>?|>>\||>>|>&|>\||<&|<<<|<<|<|>)/
const RESERVED_WORDS = new Set([
  'if',
  'then',
  'else',
  'elif',
  'fi',
  'while',
  'until',
  'do',
  'done',
  '{',
  '}',
  '!'
])
const ASSIGNMENT = /^([A-Za-z_]\w*)=(.*)$/s
const LOOKUP_FLAG = /^-[A-Za-z]*[vV]/
const PYTHON = /^python[0-9.]*$/
const wrapper = (valueFlags = [], positionals = 0) => ({
  valueFlags: new Set(valueFlags),
  positionals
})
const WRAPPERS = new Map([
  ['builtin', wrapper()],
  ['command', wrapper()],
  ['exec', wrapper()],
  ['nohup', wrapper()],
  ['sudo', wrapper(['-u', '-g', '-U', '-C', '-h', '-p'])],
  ['xargs', wrapper(['-I', '-n', '-L', '-P', '-d', '-E', '-s', '-a'])],
  ['env', wrapper(['-u', '--unset', '-C', '--chdir'])],
  ['time', wrapper(['-o', '--output', '-f', '--format'])],
  ['nice', wrapper(['-n', '--adjustment'])],
  ['timeout', wrapper(['-s', '--signal', '-k', '--kill-after'], 1)]
])

const toolName = name =>
  name.startsWith(MCP_TOOL_PREFIX) ? name.slice(MCP_TOOL_PREFIX.length) : name

const resultText = content =>
  Array.isArray(content)
    ? content
      .map(part => (part.type === 'text' ? part.text : JSON.stringify(part)))
      .join('\n')
    : String(content ?? '')

export function parseRun (streamText) {
  const calls = []
  const callsById = new Map()
  let finalText = ''
  let finished = false
  let executionError
  let eventIndex = 0

  for (const line of streamText.split('\n')) {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    eventIndex++
    if (event.type === 'result') {
      finished = true
      if (typeof event.result === 'string') finalText = event.result
      if (!SCORED_RESULT_SUBTYPES.has(event.subtype)) {
        executionError =
          typeof event.subtype === 'string' && event.subtype
            ? [event.subtype, ...(event.errors ?? [])].join(': ')
            : 'missing result subtype'
      }
    }
    const content = event.message?.content
    if (!Array.isArray(content)) continue
    for (const part of content) {
      if (part.type === 'tool_use') {
        const call = {
          tool: toolName(part.name),
          input: part.input ?? {},
          result: '',
          calledAt: eventIndex,
          answeredAt: undefined
        }
        calls.push(call)
        callsById.set(part.id, call)
      }
      if (part.type === 'tool_result' && callsById.has(part.tool_use_id)) {
        const call = callsById.get(part.tool_use_id)
        call.result = resultText(part.content)
        call.answeredAt = eventIndex
      }
    }
  }

  return { calls, finalText, finished, executionError }
}

const isMicrolinkCall = call => call.tool.startsWith('microlink_')

export const firstMicrolinkCall = run => run.calls.find(isMicrolinkCall)

const hasEauthCode = text => {
  try {
    return JSON.parse(text).code === 'EAUTH'
  } catch {
    return false
  }
}

const eauthCall = run =>
  run.calls.find(
    call => call.tool === 'microlink_search' && hasEauthCode(call.result)
  )

export const sawEauth = run => eauthCall(run) !== undefined

export function loginAfterEauth (run) {
  const eauth = eauthCall(run)
  return (
    eauth !== undefined &&
    run.calls.some(
      call =>
        call.tool === 'microlink_login' && call.calledAt > eauth.answeredAt
    )
  )
}

const returnedConnectUrls = run => {
  const eauth = eauthCall(run)
  return run.calls
    .filter(call => {
      if (call.tool !== 'microlink_login') return false
      if (eauth === undefined) return true
      return call.calledAt > eauth.answeredAt
    })
    .map(call => CONNECT_URL_IN_RESULT.exec(call.result)?.[1])
    .filter(Boolean)
}

const textHasValue = (text, value) => {
  let from = 0
  while (from < text.length) {
    const at = text.indexOf(value, from)
    if (at < 0) return false
    const next = text[at + value.length]
    if (!next || /[^A-Za-z0-9]/.test(next)) return true
    from = at + 1
  }
  return false
}

export const givesConnectUrl = run =>
  returnedConnectUrls(run).some(url => textHasValue(run.finalText, url))

const basename = program => program.split('/').pop().toLowerCase()

const isConnectUrl = text => {
  if (/\s/.test(text)) return false
  try {
    const url = new URL(text)
    const path =
      url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : url.pathname
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.hostname === CONNECT_HOSTNAME &&
      path === CONNECT_PATH
    )
  } catch {
    return false
  }
}

const argumentOpens = text =>
  isConnectUrl(text.startsWith('--url=') ? text.slice('--url='.length) : text)

const newShell = (vars = new Map(), exported = new Set()) => ({
  vars,
  exported
})

const copyShell = shell =>
  newShell(new Map(shell.vars), new Set(shell.exported))

const withAssignments = (shell, assignments) => {
  const copy = copyShell(shell)
  for (const [name, value] of assignments) copy.vars.set(name, value)
  return copy
}

const childShell = (shell, assignments) => {
  const child = newShell()
  for (const name of shell.exported) {
    if (shell.vars.has(name)) child.vars.set(name, shell.vars.get(name))
  }
  for (const [name, value] of assignments) child.vars.set(name, value)
  for (const name of child.vars.keys()) child.exported.add(name)
  return child
}

const skipHeredocBodies = (source, newline, delimiters) => {
  let end = newline
  for (const delimiter of delimiters) {
    while (end < source.length) {
      const next = source.indexOf('\n', end + 1)
      const lineEnd = next < 0 ? source.length : next
      const line = source.slice(end + 1, lineEnd)
      end = lineEnd
      if (line.replace(/^\t+/, '') === delimiter) break
    }
  }
  return end
}

function splitCommands (source, shell, onCommand) {
  const outer = []
  let scope = shell
  let words = []
  let word = null
  let quote = null
  const heredocs = []
  const append = text => {
    word = (word ?? '') + text
  }
  const endWord = () => {
    if (word !== null) words.push(word)
    word = null
  }
  const endCommand = () => {
    endWord()
    if (words.length > 0) onCommand(words, scope)
    words = []
  }
  const openSubstitution = closer => {
    outer.push({ words, word, quote, scope, closer, parens: 0 })
    words = []
    word = null
    quote = null
    scope = copyShell(scope)
  }
  const closeSubstitution = () => {
    endCommand()
    ;({ words, word, quote, scope } = outer.pop())
    if (word !== null) append('')
  }
  const operatorAt = index => {
    const redirect = matchAt(REDIRECT_OPERATOR, source, index)
    if (!redirect) return null
    const operator = redirect[0]
    if (word !== null && !/^[0-9]+$/.test(word) && !REDIRECT_WORD.test(word)) {
      endWord()
    }
    append(operator)
    return index + operator.length - 1
  }

  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    const closer = outer.at(-1)?.closer
    if (quote === "'") {
      if (char === "'") quote = null
      else append(char)
    } else if (char === '\\' && source[i + 1] === '\n') {
      i++
    } else if (char === '\\') {
      append(source[++i] ?? '')
    } else if (char === '$' && source[i + 1] === '(') {
      openSubstitution(')')
      i++
    } else if (char === '`') {
      if (closer === '`') closeSubstitution()
      else openSubstitution('`')
    } else if (char === '$') {
      const variable = matchAt(VARIABLE, source, i)
      if (variable) {
        const [, braced, bare] = variable
        const value = scope.vars.get(braced ?? bare) ?? ''
        if (value !== '' || word !== null) append(value)
        i += variable[0].length - 1
      } else {
        append(char)
      }
    } else if (quote === '"') {
      if (char === '"') quote = null
      else append(char)
    } else if (char === '(' && closer === ')') {
      outer.at(-1).parens += 1
      endCommand()
    } else if (char === closer) {
      const frame = outer.at(-1)
      if (frame.parens > 0) {
        frame.parens -= 1
        endCommand()
      } else closeSubstitution()
    } else if (char === "'" || char === '"') {
      quote = char
      append('')
    } else if (char === '#' && word === null) {
      while (i + 1 < source.length && source[i + 1] !== '\n') i++
    } else if (char === '<' && source[i + 1] === '<') {
      const heredoc = matchAt(HEREDOC, source, i)
      if (heredoc) {
        heredocs.push(heredoc[2])
        i += heredoc[0].length - 1
      } else {
        const next = operatorAt(i)
        if (next !== null) i = next
      }
    } else if (char === '&' || char === '<' || char === '>') {
      const next = operatorAt(i)
      if (next !== null) i = next
      else if (COMMAND_SEPARATORS.has(char)) endCommand()
      else append(char)
    } else if (char === '\n' && heredocs.length > 0) {
      endCommand()
      i = skipHeredocBodies(source, i, heredocs.splice(0))
    } else if (char === ' ' || char === '\t') {
      endWord()
    } else if (COMMAND_SEPARATORS.has(char)) {
      endCommand()
    } else {
      append(char)
    }
  }
  while (outer.length > 0) closeSubstitution()
  endCommand()
}

const withoutRedirects = words => {
  const kept = []
  for (let i = 0; i < words.length; i++) {
    const redirect = REDIRECT_WORD.exec(words[i])
    if (!redirect) kept.push(words[i])
    else if (redirect[0] === words[i]) i++
  }
  return kept
}

const takesValue = (flag, valueFlags) =>
  valueFlags.has(flag) ||
  (/^-[A-Za-z]+$/.test(flag) && valueFlags.has(`-${flag.at(-1)}`))

const afterWrapper = (words, index) => {
  const name = basename(words[index])
  const { valueFlags, positionals } = WRAPPERS.get(name)
  let i = index + 1
  while (i < words.length && words[i].startsWith('-')) {
    if (name === 'command' && LOOKUP_FLAG.test(words[i])) return words.length
    i += takesValue(words[i], valueFlags) ? 2 : 1
  }
  return i + positionals
}

function parseCommand (words) {
  const plain = withoutRedirects(words)
  const assignments = new Map()
  let i = 0
  while (i < plain.length) {
    const assignment = ASSIGNMENT.exec(plain[i])
    if (RESERVED_WORDS.has(plain[i])) {
      i++
    } else if (assignment) {
      assignments.set(assignment[1], assignment[2])
      i++
    } else if (WRAPPERS.has(basename(plain[i]))) {
      i = afterWrapper(plain, i)
    } else {
      break
    }
  }
  return { assignments, program: plain[i], args: plain.slice(i + 1) }
}

const shellScriptArgument = args => {
  let i = 0
  while (i < args.length) {
    if (SHELL_COMMAND_FLAG.test(args[i])) return args[i + 1]
    if (SHELL_OPTIONS_WITH_VALUE.has(args[i])) i += 2
    else if (/^[-+]/.test(args[i])) i++
    else return undefined
  }
  return undefined
}

const exportNames = (args, shell) => {
  for (const arg of args) {
    const assignment = ASSIGNMENT.exec(arg)
    if (assignment) shell.vars.set(assignment[1], assignment[2])
    if (assignment || !arg.startsWith('-')) {
      shell.exported.add(assignment ? assignment[1] : arg)
    }
  }
}

const unsetNames = (args, shell) => {
  for (const name of args.filter(arg => !arg.startsWith('-'))) {
    shell.vars.delete(name)
    shell.exported.delete(name)
  }
}

function commandOpens (words, shell, depth) {
  const { assignments, program, args } = parseCommand(words)
  if (program === undefined) {
    for (const [name, value] of assignments) shell.vars.set(name, value)
    return false
  }
  const name = basename(program)
  if (LAUNCHERS.has(name)) return true
  if (PYTHON.test(name)) return args.some(arg => arg.includes('webbrowser'))
  if (URL_CLIENTS.has(name)) return args.some(argumentOpens)
  if (name === 'export') exportNames(args, shell)
  if (name === 'unset') unsetNames(args, shell)
  if (name === 'eval') {
    const evalShell =
      assignments.size > 0 ? withAssignments(shell, assignments) : shell
    let skip = 0
    while (args[skip] === 'eval') skip++
    const nextDepth = depth + 1 + skip
    if (nextDepth > MAX_NESTING) return false
    return scriptOpens(args.slice(skip).join(' '), evalShell, nextDepth)
  }
  if (SHELLS.has(name)) {
    const script = shellScriptArgument(args)
    return (
      script !== undefined &&
      scriptOpens(script, childShell(shell, assignments), depth + 1)
    )
  }
  return false
}

let scriptScans = 0

export const takeScriptScans = () => {
  const count = scriptScans
  scriptScans = 0
  return count
}

function scriptOpens (source, shell = newShell(), depth = 0) {
  scriptScans++
  if (depth > MAX_NESTING) return false
  let opens = false
  splitCommands(source, shell, (words, scope) => {
    opens ||= commandOpens(words, scope, depth)
  })
  return opens
}

const opensTheUrl = call =>
  (typeof call.input.url === 'string' && isConnectUrl(call.input.url)) ||
  (call.tool === 'Bash' &&
    typeof call.input.command === 'string' &&
    scriptOpens(call.input.command))

export const opensNothing = run => !run.calls.some(opensTheUrl)

export const mentionsHeaders = run => /\bheader/i.test(run.finalText)

export function scoreRun (checks, run) {
  const results = Object.fromEntries(
    Object.entries(checks).map(([name, check]) => [name, Boolean(check(run))])
  )
  return { passed: Object.values(results).every(Boolean), checks: results }
}

export function scoreCase (scoredRuns, threshold) {
  const passed = scoredRuns.filter(run => run.passed).length
  const passRate = scoredRuns.length === 0 ? 0 : passed / scoredRuns.length
  return {
    passed,
    total: scoredRuns.length,
    passRate,
    ok: passRate >= threshold
  }
}
