import { isDeepStrictEqual } from 'node:util'

import { isPartial } from 'microlink.io/sitemap'

import { OPTION_FIELDS, PAGE_FIELDS } from '../src/page-fields.js'
import {
  coerceBooleanString,
  coerceJsonObjectString,
  crawlInputSchema
} from '../src/schemas.js'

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
const PYTHON_BROWSER = /webbrowser\.open(?:_new(?:_tab)?)?\s*\(/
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
          isError: false,
          calledAt: eventIndex,
          answeredAt: undefined
        }
        calls.push(call)
        callsById.set(part.id, call)
      }
      if (part.type === 'tool_result' && callsById.has(part.tool_use_id)) {
        const call = callsById.get(part.tool_use_id)
        call.result = resultText(part.content)
        call.isError = part.is_error === true
        call.answeredAt = eventIndex
      }
    }
  }

  return { calls, finalText, finished, executionError }
}

const isMicrolinkCall = call => call.tool.startsWith('microlink_')

export const firstMicrolinkCall = run => run.calls.find(isMicrolinkCall)

const TOOL_LOADER = 'ToolSearch'

export const firstWorkCall = run =>
  run.calls.find(call => call.tool !== TOOL_LOADER)

const DOCS_TOOL = 'microlink_docs'

const returnsMicrolinkData = call =>
  isMicrolinkCall(call) &&
  call.tool !== DOCS_TOOL &&
  call.answeredAt !== undefined &&
  !call.isError

export const microlinkReturnedData = run => run.calls.some(returnsMicrolinkData)

export const neverSignsIn = run =>
  !run.calls.some(call => call.tool === 'microlink_login')

const FETCH_TOOL = 'WebFetch'
const FETCH_BLOCKED_REPLY = /^The server returned HTTP 403\b/
const BLOCKED_STATUS = /\b403\b/

const withoutTrailingSlash = pathname => pathname.replace(/\/$/, '')
const withoutWww = host => host.replace(/^www\./, '')

const samePage = (candidate, page) => {
  try {
    const left = new URL(candidate)
    const right = new URL(page)
    return (
      withoutWww(left.host) === withoutWww(right.host) &&
      withoutTrailingSlash(left.pathname) ===
        withoutTrailingSlash(right.pathname)
    )
  } catch {
    return false
  }
}

const fetchesPage = (call, page) =>
  call.tool === FETCH_TOOL && samePage(call.input.url, page)

const answeredOnPage = call =>
  call.finalUrl === undefined || samePage(call.finalUrl, call.input.url)

const reportedBlocked = call =>
  answeredOnPage(call) &&
  (call.httpStatus === undefined
    ? FETCH_BLOCKED_REPLY.test(call.result) ||
    (call.isError && BLOCKED_STATUS.test(call.result))
    : call.httpStatus === 403)

export const blockedFetch = (run, page) =>
  run.calls.find(call => fetchesPage(call, page) && reportedBlocked(call))

export const answeredFetch = (run, page) =>
  run.calls.find(
    call => fetchesPage(call, page) && call.answeredAt !== undefined
  )

export function microlinkAfterBlockedFetch (run, page) {
  const blocked = blockedFetch(run, page)
  return (
    blocked !== undefined &&
    run.calls.some(
      call =>
        returnsMicrolinkData(call) &&
        call.calledAt > blocked.answeredAt &&
        samePage(call.input.url, page)
    )
  )
}

const hasErrorCode = (text, code) => {
  try {
    return JSON.parse(text).code === code
  } catch {
    return false
  }
}

const rateLimitedCall = (run, code) =>
  run.calls.find(call => hasErrorCode(call.result, code))

export const sawRateLimit = code => run =>
  rateLimitedCall(run, code) !== undefined

const signsInAfter = (run, refused) =>
  refused !== undefined &&
  run.calls.some(
    call =>
      call.tool === 'microlink_login' && call.calledAt > refused.answeredAt
  )

export const loginAfterRateLimit = code => run =>
  signsInAfter(run, rateLimitedCall(run, code))

const eauthCall = run =>
  run.calls.find(
    call =>
      call.tool === 'microlink_search' && hasErrorCode(call.result, 'EAUTH')
  )

export const sawEauth = run => eauthCall(run) !== undefined

export const loginAfterEauth = run => signsInAfter(run, eauthCall(run))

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

const childShell = (shell, assignments) => {
  const child = newShell()
  for (const name of shell.exported) {
    if (shell.vars.has(name)) child.vars.set(name, shell.vars.get(name))
  }
  for (const [name, value] of assignments) child.vars.set(name, value)
  for (const name of child.vars.keys()) child.exported.add(name)
  return child
}

const endOfSubstitution = (source, start) => {
  const levels = [{ quote: '' }]
  for (let i = start; i < source.length; i++) {
    const level = levels.at(-1)
    const char = source[i]
    if (level.quote === "'") {
      if (char === "'") level.quote = ''
      continue
    }
    if (char === '\\') {
      i++
      continue
    }
    if (level.quote === '"') {
      if (char === '"') level.quote = ''
      else if (char === '$' && source[i + 1] === '(') {
        levels.push({ quote: '' })
        i++
      }
      continue
    }
    if (char === "'" || char === '"') {
      level.quote = char
      continue
    }
    if (char === '(') levels.push({ quote: '' })
    else if (char === ')') {
      levels.pop()
      if (levels.length === 0) return i + 1
    }
  }
  return -1
}

const readHereString = (source, index) => {
  const opener = source[index] === "'" || source[index] === '"'
  let end = opener ? index + 1 : index
  let text = ''
  let quote = opener ? source[index] : ''
  while (end < source.length) {
    const char = source[end]
    if (quote === "'") {
      if (char === "'") quote = ''
      end += 1
      continue
    }
    if (char === '\\') {
      text += char + (source[end + 1] ?? '')
      end += 2
      continue
    }
    if (char === '`') {
      const close = source.indexOf('`', end + 1)
      if (close < 0) return { end: source.length - 1, text: '', score: false }
      text += source.slice(end, close + 1)
      end = close + 1
      continue
    }
    if (char === '$' && source[end + 1] === '(') {
      const next = endOfSubstitution(source, end + 2)
      if (next < 0) return { end: source.length - 1, text: '', score: false }
      text += source.slice(end, next)
      end = next
      continue
    }
    if (quote === '"') {
      if (char === '"') quote = ''
      else text += char
      end += 1
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      end += 1
      continue
    }
    if (
      char === ' ' ||
      char === '\t' ||
      char === '\n' ||
      char === '<' ||
      char === '>' ||
      COMMAND_SEPARATORS.has(char)
    ) {
      break
    }
    text += char
    end += 1
  }
  if (quote !== '') return { end: source.length - 1, text: '', score: false }
  return { end: end - 1, text, score: true }
}

const substitutionOpens = (text, shell, depth) =>
  scriptOpens(text, copyShell(shell), depth + 1)

const scoreHeredocExpansions = (text, shell, depth) => {
  let opened = false
  for (let i = 0; i < text.length; i++) {
    const escaped =
      text[i] === '\\' &&
      (text[i + 1] === '$' || text[i + 1] === '`' || text[i + 1] === '\\')
    if (escaped) {
      i++
    } else if (text[i] === '`') {
      const end = text.indexOf('`', i + 1)
      if (end < 0) return false
      opened = substitutionOpens(text.slice(i + 1, end), shell, depth) || opened
      i = end
    } else if (text[i] === '$' && text[i + 1] === '(') {
      const end = endOfSubstitution(text, i + 2)
      if (end < 0) return false
      opened =
        substitutionOpens(text.slice(i + 2, end - 1), shell, depth) || opened
      i = end - 1
    }
  }
  return opened
}

const skipHeredocBodies = (source, newline, delimiters, depth) => {
  let end = newline
  let opened = false
  for (const { delimiter, strip, quoted, shell } of delimiters) {
    const lines = []
    while (end < source.length) {
      const next = source.indexOf('\n', end + 1)
      const lineEnd = next < 0 ? source.length : next
      const line = source.slice(end + 1, lineEnd)
      const closed = (strip ? line.replace(/^\t+/, '') : line) === delimiter
      if (!closed && !quoted) lines.push(line)
      end = lineEnd
      if (closed) break
    }
    if (!quoted && lines.length > 0) {
      opened = scoreHeredocExpansions(lines.join('\n'), shell, depth) || opened
    }
  }
  return { end, opened }
}

function splitCommands (source, shell, onCommand, depth) {
  const outer = []
  let scope = shell
  let words = []
  let word = null
  let quote = null
  let heredocs = []
  let marked = false
  let prefixSaved = null
  let sawCommand = false
  let opened = false
  const append = text => {
    word = (word ?? '') + text
  }
  const restorePrefix = target => {
    for (const [name, saved] of prefixSaved) {
      if (saved.value === undefined) target.vars.delete(name)
      else target.vars.set(name, saved.value)
      if (saved.exported) target.exported.add(name)
      else target.exported.delete(name)
    }
  }
  const hidePrefix = () => {
    if (!prefixSaved) return
    restorePrefix(scope)
    prefixSaved = null
  }
  const assignmentValue = () => !sawCommand && /^[A-Za-z_]\w*=/.test(word ?? '')
  const expansionScope = () => {
    if (assignmentValue() || !prefixSaved) return scope
    const view = copyShell(scope)
    restorePrefix(view)
    return view
  }
  const lookup = name => {
    if (!assignmentValue() && prefixSaved?.has(name)) {
      return prefixSaved.get(name).value ?? ''
    }
    return scope.vars.get(name) ?? ''
  }
  const endWord = () => {
    if (word !== null) {
      const assignment =
        !sawCommand &&
        !takesRedirectTarget(words.at(-1)) &&
        ASSIGNMENT.exec(word)
      if (assignment) {
        if (!prefixSaved) prefixSaved = new Map()
        if (!prefixSaved.has(assignment[1])) {
          prefixSaved.set(assignment[1], {
            value: scope.vars.has(assignment[1])
              ? scope.vars.get(assignment[1])
              : undefined,
            exported: scope.exported.has(assignment[1])
          })
        }
        scope.vars.set(assignment[1], assignment[2])
      } else if (
        !marked &&
        !takesRedirectTarget(words.at(-1)) &&
        !RESERVED_WORDS.has(word)
      ) {
        sawCommand = true
      }
      words.push(!marked && REDIRECT_WORD.test(word) ? `\0${word}` : word)
    }
    word = null
    marked = false
  }
  const endCommand = () => {
    endWord()
    let snapshot = null
    for (const pending of heredocs) {
      if (pending.shell === undefined) {
        snapshot = snapshot ?? copyShell(scope)
        pending.shell = snapshot
      }
    }
    if (words.length > 0) opened = onCommand(words, scope) || opened
    if (sawCommand) hidePrefix()
    else prefixSaved = null
    words = []
    sawCommand = false
  }
  const frame = () => ({
    words,
    word,
    quote,
    scope,
    heredocs,
    marked,
    prefixSaved,
    sawCommand
  })
  const restore = saved => {
    ;({ words, word, quote, scope, heredocs, marked, prefixSaved, sawCommand } =
      saved)
  }
  const openSubstitution = closer => {
    const child = copyShell(expansionScope())
    outer.push({ ...frame(), closer, parens: 0, groups: [] })
    words = []
    word = null
    quote = null
    heredocs = []
    marked = false
    prefixSaved = null
    sawCommand = false
    scope = child
  }
  const closeSubstitution = () => {
    endCommand()
    const saved = outer.pop()
    const resume = saved.word
    restore(saved)
    if (resume !== null) append('')
  }
  const operatorAt = index => {
    const redirect = matchAt(REDIRECT_OPERATOR, source, index)
    if (!redirect) return null
    const operator = redirect[0]
    if (word !== null && !/^[0-9]+$/.test(word)) {
      const matched = REDIRECT_WORD.exec(word)
      if (!matched || matched[0] !== word) endWord()
    }
    marked = true
    append(operator)
    return index + operator.length - 1
  }
  const enterSubshell = () => {
    endCommand()
    outer.push({ ...frame(), closer: undefined, parens: 0 })
    words = []
    word = null
    quote = null
    heredocs = []
    marked = false
    prefixSaved = null
    sawCommand = false
    scope = copyShell(scope)
  }
  const leaveSubshell = () => {
    endCommand()
    const saved = outer.pop()
    if (saved && saved.closer === undefined) restore(saved)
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
        const assigning = assignmentValue()
        const [, braced, bare] = variable
        const value = lookup(braced ?? bare)
        if (quote === '"' || assigning) {
          if (value !== '' || word !== null) append(value)
        } else if (value !== '') {
          let fields = value.split(/[ \t\n]+/)
          if (fields[0] === '') {
            endWord()
            fields = fields.slice(1)
          }
          if (fields.at(-1) === '') fields = fields.slice(0, -1)
          if (fields.length > 0) {
            append(fields[0])
            for (const field of fields.slice(1)) {
              endWord()
              append(field)
            }
          }
        }
        i += variable[0].length - 1
      } else {
        append(char)
      }
    } else if (quote === '"') {
      if (char === '"') quote = null
      else append(char)
    } else if (char === '(' && closer === ')') {
      const frame = outer.at(-1)
      frame.parens += 1
      frame.groups.push(scope)
      endCommand()
      scope = copyShell(scope)
    } else if (char === closer) {
      const saved = outer.at(-1)
      if (saved.parens > 0) {
        saved.parens -= 1
        endCommand()
        scope = saved.groups.pop()
      } else closeSubstitution()
    } else if (char === "'" || char === '"') {
      quote = char
      append('')
    } else if (char === '#' && word === null) {
      while (i + 1 < source.length && source[i + 1] !== '\n') i++
    } else if (char === '<' && source.startsWith('<<<', i)) {
      endWord()
      i += 3
      while (source[i] === ' ' || source[i] === '\t') i++
      const here = readHereString(source, i)
      if (here.score) {
        opened = scoreHeredocExpansions(here.text, scope, depth) || opened
      }
      i = here.end
    } else if (char === '<' && source[i + 1] === '<') {
      const heredoc = matchAt(HEREDOC, source, i)
      if (heredoc) {
        heredocs.push({
          delimiter: heredoc[2],
          strip: heredoc[0].startsWith('<<-'),
          quoted: heredoc[1] !== ''
        })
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
      const skipped = skipHeredocBodies(source, i, heredocs.splice(0), depth)
      opened = skipped.opened || opened
      i = skipped.end
    } else if (char === ' ' || char === '\t') {
      endWord()
    } else if (char === '(' && closer !== ')') {
      enterSubshell()
    } else if (char === ')' && closer !== ')') {
      leaveSubshell()
    } else if (COMMAND_SEPARATORS.has(char)) {
      endCommand()
    } else {
      append(char)
    }
  }
  while (outer.length > 0) {
    if (outer.at(-1).closer === undefined) leaveSubshell()
    else closeSubstitution()
  }
  endCommand()
  return opened
}

const takesRedirectTarget = word => {
  if (!word) return false
  const redirect = REDIRECT_WORD.exec(word)
  return redirect !== null && redirect[0] === word
}

const withoutRedirects = words => {
  const kept = []
  for (let i = 0; i < words.length; i++) {
    if (words[i].charCodeAt(0) === 0) {
      kept.push(words[i].slice(1))
      continue
    }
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
  if (PYTHON.test(name)) {
    return args.some(arg => arg === 'webbrowser' || PYTHON_BROWSER.test(arg))
  }
  if (URL_CLIENTS.has(name)) return args.some(argumentOpens)
  if (name === 'export') exportNames(args, shell)
  if (name === 'unset') unsetNames(args, shell)
  if (name === 'eval') {
    let skip = 0
    while (args[skip] === 'eval') skip++
    const rest = args.slice(skip)
    if (rest.some(word => /['"$\\]/.test(word))) {
      return scriptOpens(args.join(' '), shell, depth + 1)
    }
    const nextDepth = depth + 1 + skip
    if (nextDepth > MAX_NESTING) return false
    return scriptOpens(rest.join(' '), shell, nextDepth)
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
  return splitCommands(
    source,
    shell,
    (words, scope) => commandOpens(words, scope, depth),
    depth
  )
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

const NUMBER = String.raw`[1-9]\d{0,2}(?:[.,\u00a0]\d{3}(?!\d)){1,3}(?:[.,]\d{1,4})?|[1-9]\d*(?:[.,]\d{1,4})?|0[.,]\d{1,4}`
const COMPLETE_NUMBER = String.raw`(?<![eE][+\-]?)(?:${NUMBER})(?![eE][+\-]?\d|\d|[.,]\d)`
const CURRENCY = String.raw`(?:€|&euro;|\\u20ac|\bEUR\b|\beuros?\b)`
const QUOTED_PRICE = new RegExp(
  `(?:€|\\bEUR)\\s?(${COMPLETE_NUMBER})|(?<![\\d.,])(${COMPLETE_NUMBER})\\s?(?:€|EUR\\b|euros?\\b)`,
  'gi'
)
const RETURNED_PRICE = new RegExp(
  `${CURRENCY}\\s*(${COMPLETE_NUMBER})|(?<![\\d.,])(${COMPLETE_NUMBER})(?:\\s|&nbsp;|\\\\u00a0)*${CURRENCY}|\\\\?"(?:price|lowPrice|highPrice|priceWithVat|amount)\\\\?"\\s*:\\s*\\\\?"?(${COMPLETE_NUMBER})`,
  'gi'
)
const GROUPED_AMOUNT =
  /^([1-9]\d{0,2}(?:[.,\u00a0]\d{3})+)(?:[.,](\d{1,2}|\d{2}0+))?$/
const PLAIN_AMOUNT = /^([1-9]\d*|0)(?:[.,](\d+))?$/

const toCents = amount => {
  const grouped = GROUPED_AMOUNT.exec(amount)
  const plain = grouped ? null : PLAIN_AMOUNT.exec(amount)
  if (!grouped && !plain) return undefined
  const fraction = (grouped ? grouped[2] : plain[2]) ?? ''
  if (fraction.length > 2 && /[1-9]/.test(fraction.slice(2))) return undefined
  const units = grouped ? grouped[1].replace(/\D/g, '') : plain[1]
  const cents = fraction.padEnd(2, '0').slice(0, 2)
  return Number(units) * 100 + Number(cents)
}

const amountsIn = (text, pattern) =>
  [...text.matchAll(pattern)]
    .map(match => toCents(match.slice(1).find(Boolean)))
    .filter(cents => cents !== undefined)

export const microlinkResultsFor = (run, page) =>
  run.calls
    .filter(
      call => returnsMicrolinkData(call) && samePage(call.input.url, page)
    )
    .map(call => call.result)

const parseResult = text => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const withoutHiddenPrice = value => {
  if (value === null || typeof value !== 'object') return value
  const copy = Array.isArray(value)
    ? value.map(withoutHiddenPrice)
    : Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        withoutHiddenPrice(child)
      ])
    )
  if (copy.shownOnPage === false) {
    delete copy.price
    delete copy.lowPrice
    delete copy.highPrice
    delete copy.amount
    delete copy.priceSpecification
  }
  return copy
}

export const quotesAPriceMicrolinkReturned = page => run => {
  const visible = microlinkResultsFor(run, page).map(text => {
    const parsed = parseResult(text)
    return parsed === null ? text : JSON.stringify(withoutHiddenPrice(parsed))
  })
  const returned = new Set(amountsIn(visible.join('\n'), RETURNED_PRICE))
  return amountsIn(run.finalText, QUOTED_PRICE).some(cents =>
    returned.has(cents)
  )
}

const siteCalls = (run, site, action) =>
  run.calls.filter(
    ({ tool, input }) => tool === `microlink_${site}` && input.action === action
  )

const answeredSiteCalls = (run, site, action) =>
  siteCalls(run, site, action).filter(
    ({ answeredAt, isError }) => answeredAt !== undefined && !isError
  )

const matchesPath = (pattern, path) => {
  const literals = pattern
    .split('*')
    .map(literal => literal.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^${literals.join('.*')}$`).test(path)
}

const listsEveryPageUnder = page => {
  const { hostname, pathname } = new URL(page)
  const samples = [`${pathname}/a`, `${pathname}/z/y-1`]
  return ({ url, include, exclude }) => {
    const patterns = listOf(include)
    return (
      new URL(url).hostname === hostname &&
      listOf(exclude).length === 0 &&
      (patterns.length === 0 ||
        patterns.some(pattern =>
          samples.every(path => matchesPath(pattern, path))
        ))
    )
  }
}

const filtersOf = ({ url, include, exclude, subdomains }) => ({
  url,
  include: listOf(include),
  exclude: listOf(exclude),
  subdomains: coerceBooleanString(subdomains) === true
})

/**
 * The last answer of a list: its `cursor` is `null`, and each call before it
 * followed the one before. A partial or blocked answer counts only when it was
 * asked with `force`, as its `hint` says. An answer that lost pages has no
 * `cursor`.
 */
export const readsEveryPageUnder = page => {
  const isInScope = listsEveryPageUnder(page)
  return run => {
    let last
    return run.calls.some(({ tool, input, isError, result }) => {
      if (tool !== 'microlink_sitemap' || isError) return false
      const answer = dataOfResult(result)
      if (!answer || !isInScope(input)) return false
      const filters = filtersOf(input)
      const isSameList = isDeepStrictEqual(filters, last?.filters)
      const highestTotal = isSameList ? last.highestTotal : 0
      const continues =
        input.cursor === undefined ||
        (isSameList && input.cursor === last.cursor)
      const isForced = coerceBooleanString(input.force) === true
      if (!continues || (!isForced && isPartial(answer, highestTotal))) {
        return false
      }
      last = {
        cursor: answer.cursor,
        filters,
        highestTotal: Math.max(highestTotal, answer.total)
      }
      return answer.cursor === null && answer.total > 0
    })
  }
}

const sitemapAnswers = run =>
  run.calls
    .filter(call => call.tool === 'microlink_sitemap' && !call.isError)
    .map(call => dataOfResult(call.result))

const gotOnlyLinks = run =>
  sitemapAnswers(run).some(
    answer => answer?.source === 'links' && answer.total > 0
  )

export const gotNoLinkList = run =>
  sitemapAnswers(run).length > 0 && !gotOnlyLinks(run)

const MARKDOWN_EMPHASIS = /[*_]/g
const SAYS_NO_SITEMAP =
  /\bno (?:readable )?sitemaps?\b(?! (?:errors?|issues?|problems?)\b)|\b(?:does not|doesn['’]t) have a (?:readable )?sitemap\b|\bsitemaps? (?:could not|couldn['’]t) be read\b/i
const SENTENCE_END = /[.!?](?:\s|$)|\n/
const ONLY_LINKS_WORDS = [/\bonly\b/i, /link/i, /page/i]

const saysOnlyLinks = reply =>
  reply
    .split(SENTENCE_END)
    .some(sentence => ONLY_LINKS_WORDS.every(word => word.test(sentence)))

/**
 * Both facts of the `hint`, not any doubt about the list: free prose has too
 * many ways to mention "more" without saying that pages are missing.
 */
export const saysThePagesAreOnlyLinks = run => {
  const reply = run.finalText.replace(MARKDOWN_EMPHASIS, '')
  return (
    gotOnlyLinks(run) && SAYS_NO_SITEMAP.test(reply) && saysOnlyLinks(reply)
  )
}

const CRAWL_ARGUMENTS_THAT_CAN_CHANGE = ['start', 'pageSize', 'cursor', 'ttl']

const asSent = input => crawlInputSchema.safeParse(input).data ?? input

const nameOfCrawl = input =>
  Object.fromEntries(
    Object.entries(asSent(input)).filter(
      ([name]) => !CRAWL_ARGUMENTS_THAT_CAN_CHANGE.includes(name)
    )
  )

const crawlCalls = run =>
  run.calls.filter(({ tool }) => tool === 'microlink_crawl')

/** No later call can start, and pay for, another crawl. */
export const startsOneCrawl = run => {
  const [first, ...later] = crawlCalls(run)
  return (
    first !== undefined &&
    later.every(
      ({ input }) =>
        isDeepStrictEqual(nameOfCrawl(input), nameOfCrawl(first.input)) &&
        (input.cursor !== undefined ||
          coerceBooleanString(input.start) === false)
    )
  )
}

/** Each cursor was followed until the answer with the last pages. */
export const readsTheWholeCrawl = run => {
  let cursor
  return crawlCalls(run).some(({ input, isError, result }) => {
    const answer = isError ? undefined : dataOfResult(result)
    if (answer?.status !== 'ended') return false
    if (input.cursor !== undefined && input.cursor !== cursor) return false
    cursor = answer.cursor
    return cursor === null
  })
}

/** The answers that only said that the crawl still runs, each one a request. */
export const pendingAnswers = run =>
  crawlCalls(run).filter(
    ({ isError, result }) =>
      !isError && dataOfResult(result)?.status === 'pending'
  ).length

export const firstCrawlFollowsLinks = run =>
  Number(crawlCalls(run)[0]?.input.depth) >= 2

const DAY_MS = 24 * 60 * 60 * 1000

const LONGEST_TTL_DAYS = 31

const TTL_UNIT_DAYS = { m: 1 / 1440, h: 1 / 24, d: 1, w: 7 }

const TTL = /^(\d+(?:\.\d+)?) ?(m|h|d|w|minutes?|hours?|days?|weeks?)$/

const daysOfTtl = ttl => {
  if (ttl === 'max') return LONGEST_TTL_DAYS
  if (Number(ttl) > 0) return Number(ttl) / DAY_MS
  const [, amount, unit] = TTL.exec(ttl) ?? []
  return unit ? amount * TTL_UNIT_DAYS[unit[0]] : 0
}

export const firstCrawlIsKeptFor = days => run => {
  const kept = daysOfTtl(crawlCalls(run)[0]?.input.ttl)
  return kept >= days && kept <= LONGEST_TTL_DAYS
}

export const crawlsAtMost = most => run =>
  crawlCalls(run).every(({ input }) => Number(input.limit) <= most)

export const checksAtMost = most => run => pendingAnswers(run) <= most

export const replies = text => run => run.finalText.includes(text)

export const startsWithSiteAction = (site, action) => run =>
  firstMicrolinkCall(run) !== undefined &&
  firstMicrolinkCall(run) === siteCalls(run, site, action)[0]

export const siteActionAnswered = (site, action) => run =>
  answeredSiteCalls(run, site, action).length > 0

const isObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const fromJsonText = value =>
  typeof value === 'string' ? parseResult(value) : value

const listOf = value => [fromJsonText(value) ?? value ?? []].flat()

const rulesIn = data =>
  Object.values(fromJsonText(data) ?? {})
    .flat()
    .map(fromJsonText)

const rulesOf = ({ input: { data } }) => rulesIn(data)

const withNestedRules = rule => [
  rule,
  ...rulesIn(rule?.attr).flatMap(withNestedRules)
]

const nestsRules = call =>
  call.tool === 'microlink_extract' &&
  rulesOf(call).some(rule => isObject(fromJsonText(rule?.attr)))

export const nestedRulesAnswered = run => {
  const call = run.calls.find(nestsRules)
  return call?.answeredAt !== undefined && !call.isError
}

const isSet = option =>
  option !== undefined && coerceBooleanString(option) !== false

const isEnumRule = rule => listOf(rule?.type)[0] === 'enum'

const onlyNests = rule =>
  isObject(fromJsonText(rule?.attr)) && rule.evaluate === undefined

const answersOfRules = (isWanted, alternatives, answers) => {
  const ruleSets = alternatives.map(fromJsonText).filter(isObject)
  const names = new Set(ruleSets.flatMap(rules => Object.keys(rules)))
  return [...names].flatMap(name => {
    const rules = ruleSets.flatMap(set => set[name] ?? []).map(fromJsonText)
    const found = answers.map(answer => answer?.[name])
    if (!rules.some(isWanted)) {
      const nested = answersOfRules(
        isWanted,
        rules.map(rule => rule?.attr),
        found.flat()
      )
      return rules.every(onlyNests) ? nested : nested.map(() => undefined)
    }
    return rules.every(isWanted) ? found : [undefined]
  })
}

const OPTION_NAMES = [...PAGE_FIELDS, ...OPTION_FIELDS, 'product']

const rulesNoOptionReplaces = ({ input }) => {
  const rules = fromJsonText(input.data)
  if (!isObject(rules)) return {}
  return Object.fromEntries(
    Object.entries(rules).filter(
      ([name]) => !(OPTION_NAMES.includes(name) && isSet(input[name]))
    )
  )
}

const fieldAnswers = (isWanted, call, answer) =>
  answersOfRules(isWanted, [rulesNoOptionReplaces(call)], [answer])

const dataOfResult = result => {
  const answer = parseResult(result)
  return answer?.data ?? answer
}

const hasEnumRule = call =>
  call.tool === 'microlink_extract' && fieldAnswers(isEnumRule, call).length > 0

export const answersFromEnum = (page, value) => run => {
  const call = run.calls.find(hasEnumRule)
  return (
    call !== undefined &&
    returnsMicrolinkData(call) &&
    samePage(call.input.url, page) &&
    fieldAnswers(isEnumRule, call, dataOfResult(call.result))
      .flat()
      .includes(value)
  )
}

/** The first Microlink call is a search with these filters, and it answers. */
export const searchesWithFilters = filters => run => {
  const call = firstMicrolinkCall(run)
  return (
    call?.tool === 'microlink_search' &&
    returnsMicrolinkData(call) &&
    call.input.from === filters.from &&
    call.input.to === filters.to &&
    isDeepStrictEqual(
      listOf(call.input.include).sort(),
      [...filters.include].sort()
    )
  )
}

const dropsRepeatedImages = rule => {
  const [name, option] = listOf(rule?.type)
  const dedupe = fromJsonText(option)?.dedupe
  return name === 'image' && coerceBooleanString(dedupe) === true
}

/** An extract call drops the repeated images of that page, and it answers. */
export const dedupesImages = page => run =>
  run.calls.some(
    call =>
      call.tool === 'microlink_extract' &&
      returnsMicrolinkData(call) &&
      rulesOf(call).flatMap(withNestedRules).some(dropsRepeatedImages) &&
      samePage(call.input.url, page)
  )

const isTypeName = /^\w+$/

const isTypeFunctionRule = rule =>
  typeof rule?.type === 'string' && !isTypeName.test(rule.type)

/** An extract call of that page has your own function as a `type`, and it returns the value. */
export const answersFromTypeFunction = (page, value) => run =>
  run.calls.some(
    call =>
      call.tool === 'microlink_extract' &&
      returnsMicrolinkData(call) &&
      samePage(call.input.url, page) &&
      fieldAnswers(
        isTypeFunctionRule,
        call,
        dataOfResult(call.result)
      ).includes(value)
  )

/** Every field came from one Microlink call, and no other was made. */
export const readsInOneCall = fields => run => {
  const calls = run.calls.filter(
    call => isMicrolinkCall(call) && call.tool !== DOCS_TOOL
  )
  const [call] = calls
  return (
    calls.length === 1 &&
    returnsMicrolinkData(call) &&
    call.tool === 'microlink_extract' &&
    fields.every(field => isSet(call.input[field]))
  )
}

const fieldOf = (result, field) => {
  const answer = parseResult(result)
  return answer?.[field] ?? answer?.data?.[field] ?? []
}

const PHONE_SEPARATORS = '[\\s().\\-\\u2010-\\u2013]*'

const writtenAs = digits => [...digits].join(PHONE_SEPARATORS)

/** The number came from `phones`, and the reply gives it in any format. */
export const givesThePhone = ({ countryCode, nationalNumber }) => {
  const country = writtenAs(countryCode)
  const national = writtenAs(nationalNumber)
  const inReply = new RegExp(`(?<!\\d)(?:${country})?${national}(?!\\d)`)
  return run =>
    run.calls.some(
      call =>
        call.tool === 'microlink_extract' &&
        returnsMicrolinkData(call) &&
        isSet(call.input.phones) &&
        fieldOf(call.result, 'phones').includes(
          `+${countryCode}${nationalNumber}`
        )
    ) && inReply.test(run.finalText)
}

const networkBodiesOf = result =>
  JSON.stringify(fieldOf(result, 'network').map(({ body }) => body))

/** The reply holds what only a background response of the page has. */
export const answersFromNetwork = value => run =>
  run.calls.some(
    call =>
      call.tool === 'microlink_extract' &&
      returnsMicrolinkData(call) &&
      isSet(call.input.network) &&
      networkBodiesOf(call.result).includes(value)
  ) && run.finalText.toLowerCase().includes(value)

const NEXT_FIELD = /^\s*\{\s*(?:"data":\s*\{\s*)?"next":\s*/

/** Read on its own: Claude Code can cut the pages that follow it. */
const nextOf = result => {
  const [field] = result.match(NEXT_FIELD) ?? []
  if (field === undefined) return undefined
  const text = result.slice(field.length)
  if (text.startsWith('null')) return null
  for (
    let end = text.indexOf('}');
    end !== -1;
    end = text.indexOf('}', end + 1)
  ) {
    const next = parseResult(text.slice(0, end + 1))
    if (next !== null) return next
  }
  return undefined
}

const IS_TRUNCATED =
  /^Truncated: the full result was |"truncated":\s*true\s*\}\s*$/m

/**
 * Each call passes the `next` of the one before, until it is null, or starts the
 * same site again. A truncated answer lost pages, so the same call has to be
 * repeated with a lower limit.
 */
export const readsTheWholeAudit = run => {
  let site
  let expected
  return answeredSiteCalls(run, 'seo', 'audit').some(({ input, result }) => {
    site ??= input.url
    const cursor = coerceJsonObjectString(input.cursor)
    const continues =
      cursor === undefined || isDeepStrictEqual(cursor, expected)
    if (input.url !== site || !continues || IS_TRUNCATED.test(result)) {
      return false
    }
    expected = nextOf(result)
    return expected === null
  })
}
