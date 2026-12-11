import { accessSync, constants, statSync } from 'node:fs'

const MCP_TOOL_PREFIX = 'mcp__microlink__'
const SCORED_RESULT_SUBTYPES = new Set(['success', 'error_max_turns'])
const CONNECT_URL_IN_RESULT = /"connectUrl"\s*:\s*"([^"]+)"/
const CONNECT_HOSTNAME = 'dashboard.microlink.io'
const CONNECT_PATH = '/connect'
const URL_CLIENTS = new Set(['curl', 'wget', 'firefox'])
const LAUNCHERS = new Set(['open', 'xdg-open', 'start', 'osascript'])
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish'])
const SHELL_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/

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

const readSubstitution = (source, start) => {
  let depth = 1
  let quote = ''
  let i = start
  while (i < source.length && depth > 0) {
    const char = source[i]
    if (quote) {
      if (quote === '"' && char === '\\') {
        i += 2
        continue
      }
      if (char === quote) quote = ''
      i += 1
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      i += 1
      continue
    }
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (depth > 0) i += 1
  }
  return { script: source.slice(start, i), end: i + 1 }
}

const readBacktick = (source, start) => {
  let i = start
  while (i < source.length && source[i] !== '`') {
    i += source[i] === '\\' ? 2 : 1
  }
  return { script: source.slice(start, i), end: i + 1 }
}

const splitCommands = source => {
  const commands = []
  let words = []
  let word = null
  let quote = ''
  let quoteAt = 0
  const pushWord = () => {
    if (word) words.push(word)
    word = null
  }
  let separator = ''
  const pushCommand = () => {
    pushWord()
    if (words.length > 0) commands.push({ words, separator })
    words = []
    separator = ''
  }
  const ensure = () => {
    if (!word) word = { text: '', runs: [] }
  }
  const noteDollar = () => {
    word.parentDollars ??= []
    word.quotedDollars ??= []
    word.parentDollars.push(word.text.length)
    word.quotedDollars.push(quote !== '')
  }
  const noteEmpty = () => {
    if (word.text.length !== quoteAt) return
    word.quotedEmpty = true
    word.emptyAt ??= []
    word.emptyAt.push(quoteAt)
    word.markOrder ??= []
    word.markOrder.push('empty')
  }
  const nested = (script, end) => {
    ensure()
    word.runAt ??= []
    word.runQuoted ??= []
    word.runAt.push(word.text.length)
    word.runQuoted.push(quote !== '')
    word.runs.push(script)
    word.markOrder ??= []
    word.markOrder.push('run')
    return end
  }

  let i = 0
  while (i < source.length) {
    const char = source[i]
    if (quote === "'") {
      if (char === "'") {
        noteEmpty()
        quote = ''
      } else {
        ensure()
        word.text += char
        word.quotedTail = true
      }
      i += 1
      continue
    }
    if (quote === '"') {
      if (char === '\\') {
        const next = source[i + 1] ?? ''
        if (next === '\n') {
          i += 2
          continue
        }
        ensure()
        word.text += next
        word.quotedTail = true
        i += 2
        continue
      }
      if (char === '"') {
        noteEmpty()
        quote = ''
        i += 1
        continue
      }
      if (char === '$' && source[i + 1] === '(') {
        const found = readSubstitution(source, i + 2)
        i = nested(found.script, found.end)
        continue
      }
      if (char === '`') {
        const found = readBacktick(source, i + 1)
        i = nested(found.script, found.end)
        continue
      }
      ensure()
      if (char === '$') noteDollar()
      word.text += char
      word.quotedTail = true
      i += 1
      continue
    }
    if (char === '\\') {
      const next = source[i + 1] ?? ''
      if (next === '\n') {
        i += 2
        continue
      }
      ensure()
      word.literal = true
      word.text += next
      word.quotedTail = false
      i += 2
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      ensure()
      word.literal = true
      if (word.text === '') word.quotedStart = true
      quoteAt = word.text.length
      i += 1
      continue
    }
    if (char === '$' && source[i + 1] === '(') {
      const found = readSubstitution(source, i + 2)
      i = nested(found.script, found.end)
      continue
    }
    if (char === '`') {
      const found = readBacktick(source, i + 1)
      i = nested(found.script, found.end)
      continue
    }
    if (char === '(' || char === ')') {
      pushWord()
      words.push({ text: char, runs: [] })
      i += 1
      continue
    }
    if (
      (char === '{' || char === '}' || char === '!') &&
      (i === 0 || /\s/.test(source[i - 1])) &&
      (i + 1 === source.length || /[\s;|&)]/.test(source[i + 1]))
    ) {
      pushWord()
      words.push({ text: char, runs: [] })
      i += 1
      continue
    }
    if (char === '#' && !word) {
      while (i < source.length && source[i] !== '\n') i += 1
      continue
    }
    if (char === ' ' || char === '\t') {
      pushWord()
      i += 1
      continue
    }
    if (
      (char === '&' && source[i + 1] === '&') ||
      (char === '|' && source[i + 1] === '|')
    ) {
      separator = char + source[i + 1]
      pushCommand()
      i += 2
      continue
    }
    const bareOperator =
      word != null &&
      word.quotedTail !== true &&
      (word.text.endsWith('>') || word.text.endsWith('<'))
    const gluedRedirect =
      (char === '&' && (source[i + 1] === '>' || bareOperator)) ||
      (char === '|' && bareOperator && word.text.endsWith('>'))
    if (
      !gluedRedirect &&
      (char === '\n' || char === ';' || char === '|' || char === '&')
    ) {
      separator = char
      pushCommand()
      i += 1
      continue
    }
    ensure()
    if (char === '$') noteDollar()
    word.text += char
    word.quotedTail = false
    i += 1
  }
  pushCommand()
  return commands
}

const skipEnv = (words, env, bindings) => {
  let index = 0
  let utility = false
  while (index < words.length) {
    const text = words[index].text
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(text)) {
      utility = true
      const bind = literalBinding(words[index], bindings)
      if (bind) {
        if (bind[1] === null) env.delete(bind[0])
        else env.set(bind[0], bind[1])
      }
      index += 1
      continue
    }
    if (utility) break
    if (text === '-u' || text === '--unset') {
      const name = words[index + 1]?.text
      if (name) env.delete(name)
      index += 2
      continue
    }
    if (text.startsWith('--unset=')) {
      env.delete(text.slice('--unset='.length))
      index += 1
      continue
    }
    if (text === '-C' || text === '--chdir') {
      index += 2
      continue
    }
    if (text === '-i' || text === '--ignore-environment') {
      env.clear()
      index += 1
      continue
    }
    if (text.startsWith('-')) {
      index += 1
      continue
    }
    break
  }
  return words.slice(index)
}

const SKIP_WORDS = new Set([
  '(',
  '!',
  'if',
  'then',
  'else',
  'elif',
  'do',
  'while',
  'until',
  '{'
])

const REDIR = /^([0-9]*)?(&>|>>|>&|>\||<&|<|>)(.*)$/

const redirectionSpan = (words, index) => {
  const word = words[index]
  if (!word || word.quotedStart) return 0
  const match = REDIR.exec(word.text)
  if (!match) return 0
  if (match[3] !== '') return 1
  if (word.quotedEmpty) return 1
  const end = word.text.length
  if ((word.runAt || []).some(at => at >= end)) return 1
  return 2
}

const redirectTarget = (word, match) => {
  const start = word.text.length - match[3].length
  const runs = []
  const runAt = []
  const at = word.runAt || []
  for (let index = 0; index < at.length; index += 1) {
    if (at[index] < start) continue
    runs.push(word.runs[index])
    runAt.push(at[index] - start)
  }
  return {
    text: match[3],
    runs,
    runAt,
    parentDollars: (word.parentDollars || [])
      .filter(index => index >= start)
      .map(index => index - start)
  }
}

const redirectRest = (word, next, bindings) => {
  const match = REDIR.exec(word.text)
  if (!match) return null
  const target = redirectTarget(word, match)
  if (match[3] === '' && target.runs.length === 0) {
    return next ? printedArg(next, bindings) : ''
  }
  return printedArg(target, bindings)
}

const STDOUT_SINK = new Set(['1', '/dev/stdout', '/dev/fd/1'])
const OPEN_FD = new Set(['1', '2'])

const statOf = path => {
  try {
    return statSync(path)
  } catch {
    return null
  }
}

const canRead = path => {
  if (!path.startsWith('/')) return false
  if (!statOf(path)) return false
  try {
    accessSync(path, constants.R_OK)
    return true
  } catch {
    return false
  }
}

const canWrite = path => {
  if (!path.startsWith('/')) {
    const slash = path.lastIndexOf('/')
    if (slash === -1) return true
    const parent = path.slice(0, slash)
    return parent.split('/').every(part => part === '' || part === '.')
  }
  const stat = statOf(path)
  if (stat) {
    if (stat.isDirectory()) return false
    try {
      accessSync(path, constants.W_OK)
      return true
    } catch {
      return false
    }
  }
  const slash = path.lastIndexOf('/')
  const parent = slash <= 0 ? (slash === 0 ? '/' : '.') : path.slice(0, slash)
  const parentStat = statOf(parent)
  if (!parentStat || !parentStat.isDirectory()) return false
  try {
    accessSync(parent, constants.W_OK)
    return true
  } catch {
    return false
  }
}

const targetOk = (op, rest) => {
  if (rest === '-' && (op === '>&' || op === '<&')) return true
  if (!rest) return false
  if ((op === '>&' || op === '<&') && /^\d+$/.test(rest)) {
    if (op === '<&') return rest === '0' || OPEN_FD.has(rest)
    return OPEN_FD.has(rest)
  }
  if (op === '<' || op === '<&') return canRead(rest)
  return canWrite(rest)
}

const STDOUT = Symbol('stdout')
const STDERR = Symbol('stderr')
const CLOSED = Symbol('closed')

const copiedDest = (op, rest, fds) => {
  if (op === '>&' && rest === '-') return CLOSED
  if ((op === '>&' || op === '<&') && /^\d+$/.test(rest)) return fds.get(rest)
  if (STDOUT_SINK.has(rest)) return STDOUT
  return rest
}

const redirectEffect = (words, bindings) => {
  const fds = new Map([
    ['1', STDOUT],
    ['2', STDERR]
  ])
  let ok = true
  for (let index = 0; index < words.length;) {
    const span = redirectionSpan(words, index)
    if (span === 0) {
      index += 1
      continue
    }
    const next = span === 2 ? words[index + 1] : null
    const match = REDIR.exec(words[index].text)
    const rest = redirectRest(words[index], next, bindings)
    if (!match || rest === null || !targetOk(match[2], rest)) ok = false
    else if (match[2] !== '<' && match[2] !== '<&') {
      const fd = match[1] || '1'
      const dest = copiedDest(match[2], rest, fds)
      if (match[2] === '&>') {
        fds.set('1', dest)
        fds.set('2', dest)
      } else fds.set(fd, dest)
    }
    index += span
  }
  const dest = fds.get('1')
  return { stdout: dest === STDOUT, ok, closedStdout: dest === CLOSED }
}

const printfText = args => {
  if (args.length === 0) return null
  const format = args[0]
  const data = args.slice(1)
  const apply = start => {
    let out = ''
    let index = start
    let used = 0
    for (let i = 0; i < format.length; i += 1) {
      if (format[i] === '\\' && format[i + 1] === 'n') {
        out += '\n'
        i += 1
        continue
      }
      if (format[i] !== '%') {
        out += format[i]
        continue
      }
      const next = format[i + 1]
      i += 1
      if (next === '%') {
        out += '%'
        continue
      }
      if (next !== 's') return null
      out += data[index] ?? ''
      if (index < data.length) index += 1
      used += 1
    }
    return { out, index, used }
  }
  const first = apply(0)
  if (!first) return null
  if (first.used === 0) return first.out
  let out = first.out
  let index = first.index
  while (index < data.length) {
    const step = apply(index)
    out += step.out
    index = step.index
  }
  return out
}

const printedArg = (word, bindings, status) => {
  if (word.runs.length === 0) return expandSource(word, bindings)
  const parent = new Set(word.parentDollars || [])
  const at = word.runAt || []
  let out = ''
  let failed = false
  let i = 0
  let run = 0
  const flush = index => {
    while (run < word.runs.length && at[run] === index) {
      const value = printedValue(word.runs[run], bindings)
      if (value === null) {
        failed = true
        if (status) status.ok = null
        run += 1
        if (!status) return null
        continue
      }
      if (status) status.ok = value.ok
      if (!failed) out += value.text
      run += 1
    }
    return true
  }
  while (i < word.text.length) {
    if (flush(i) === null) return null
    if (word.text[i] === '$' && parent.has(i)) {
      const limit = run < at.length ? at[run] : word.text.length
      const found = substitute(word, i, bindings, limit)
      if (found) {
        out += found.value
        i += found.length
        continue
      }
    }
    out += word.text[i]
    i += 1
  }
  if (flush(word.text.length) === null) return null
  if (failed || run !== word.runs.length) return null
  return out
}

const commandOutput = (command, bindings, persist = true) => {
  let start = 0
  let negated = false
  while (start < command.words.length && command.words[start].text === '!') {
    negated = !negated
    start += 1
  }
  const body = command.words.slice(start)
  const prefix = skipPrefix(body, bindings)
  const words = prefix.words
  const assigned = new Map(bindings)
  applyBinding(assigned, prefix)
  const effect = redirectEffect(body, words.length === 0 ? assigned : bindings)
  const finish = result => {
    if (!result) return null
    if (!negated) return result
    return { text: result.text, ok: !result.ok }
  }
  if (words.length === 0) {
    if (persist) applyBinding(bindings, prefix)
    const substitution = prefix.substitutionOk
    let status =
      effect.ok === false
        ? false
        : substitution === null
          ? null
          : substitution && effect.ok
    if (negated && status !== null) status = !status
    return { text: '', ok: status }
  }
  const programFields = argumentFields(words[0], bindings)
  if (programFields === null || programFields.length === 0) return null
  const program = basename(programFields[0])
  if (program === 'true' || program === ':') {
    return finish({ text: '', ok: effect.ok })
  }
  if (program === 'false') return finish({ text: '', ok: false })
  const args = programFields.slice(1)
  for (let index = 1; index < words.length;) {
    const span = redirectionSpan(words, index)
    if (span > 0) {
      index += span
      continue
    }
    const fields = argumentFields(words[index], bindings)
    if (fields === null) return null
    args.push(...fields)
    index += 1
  }
  let text = null
  if (program === 'echo') {
    const keepNewline = args[0] !== '-n'
    text = (keepNewline ? args : args.slice(1)).join(' ')
    if (keepNewline) text += '\n'
  } else if (program === 'printf') text = printfText(args)
  else return null
  if (text === null) return null
  const writes = program === 'echo' || program === 'printf'
  const status = effect.ok && !(writes && effect.closedStdout)
  return finish({ text: effect.ok && effect.stdout ? text : '', ok: status })
}

const printedValue = (script, bindings) => {
  bindings = new Map(bindings)
  const commands = splitCommands(script)
  const groups = []
  let pipe = []
  for (const command of commands) {
    pipe.push(command)
    if (command.separator !== '|') {
      groups.push({ commands: pipe, separator: command.separator })
      pipe = []
    }
  }
  let run = true
  let ok = true
  const chunks = []
  for (const group of groups) {
    if (run) {
      const last = group.commands[group.commands.length - 1]
      const persist = group.commands.length === 1 && last.separator !== '&'
      const printed = commandOutput(last, bindings, persist)
      if (!printed) return null
      chunks.push(printed.text)
      const negatePipeline =
        group.commands.length > 1 && leadingNegation(group.commands[0].words)
      ok = negatePipeline ? !printed.ok : printed.ok
    }
    const separator = group.separator
    if (separator === '&&') run = ok !== false
    else if (separator === '||') run = !ok
    else if (separator === ';' || separator === '\n' || separator === '&') {
      run = true
    }
  }
  return { text: chunks.join('').replace(/\n+$/, ''), ok }
}

const leadingNegation = words => {
  let negated = false
  for (const word of words) {
    if (word.text !== '!') break
    negated = !negated
  }
  return negated
}

const literalBinding = (word, bindings) => {
  const match = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(word.text)
  if (!match) return null
  if (word.runs.length > 0) {
    const start = match[1].length + 1
    const at = word.runAt || []
    const runs = []
    const runAt = []
    for (let i = 0; i < at.length; i += 1) {
      runs.push(word.runs[i])
      runAt.push(at[i] - start)
    }
    const status = { ok: null }
    const value = printedArg(
      {
        text: word.text.slice(start),
        runs,
        runAt,
        parentDollars: (word.parentDollars || [])
          .filter(index => index >= start)
          .map(index => index - start)
      },
      bindings,
      status
    )
    return [match[1], value, status.ok]
  }
  const eq = match[1].length
  return [
    match[1],
    expandSource(
      {
        text: word.text.slice(eq + 1),
        parentDollars: (word.parentDollars || [])
          .filter(index => index > eq)
          .map(index => index - eq - 1)
      },
      bindings
    ),
    true
  ]
}

const redirectRunStatus = (word, next, bindings) => {
  const match = REDIR.exec(word.text)
  const target = redirectTarget(word, match)
  let runs = target.runs
  if (runs.length === 0 && match[3] === '' && next) runs = next.runs
  if (runs.length === 0) return null
  const printed = printedValue(runs[runs.length - 1], bindings)
  if (!printed) return null
  return printed.ok
}

const skipPrefix = (words, bindings = new Map()) => {
  let index = 0
  let assigned = false
  let substitutionOk = true
  const ops = []
  const local = new Map(bindings)
  const redirects = []
  while (index < words.length) {
    const span = redirectionSpan(words, index)
    if (span > 0) {
      redirects.push([index, span])
      index += span
      continue
    }
    const text = words[index].text
    if (SKIP_WORDS.has(text)) {
      index += 1
      continue
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(text)) {
      assigned = true
      const bind = literalBinding(words[index], local)
      if (bind) {
        ops.push(bind)
        if (words[index].runs.length > 0) substitutionOk = bind[2]
        if (bind[1] === null) local.delete(bind[0])
        else local.set(bind[0], bind[1])
      }
      index += 1
      continue
    }
    break
  }
  for (const [at, span] of redirects) {
    const status = redirectRunStatus(
      words[at],
      span === 2 ? words[at + 1] : null,
      local
    )
    if (typeof status === 'boolean') substitutionOk = status
  }
  return { words: words.slice(index), assigned, ops, substitutionOk }
}

const applyBinding = (target, prefix, exported) => {
  for (const [name, value] of prefix.ops) {
    if (value === null) target.delete(name)
    else target.set(name, value)
    if (!exported?.has(name)) continue
    if (value === null) exported.delete(name)
    else exported.set(name, value)
  }
}

const skipFlags = (words, withArgument) => {
  let index = 0
  while (index < words.length && words[index].text.startsWith('-')) {
    const flag = words[index].text
    index += 1
    if (withArgument.has(flag)) index += 1
  }
  return words.slice(index)
}

const TIME_ARG_FLAGS = new Set(['-o', '--output', '-f', '--format'])
const TIME_CLUSTER_ARG = /^-[^of]+[of]$/

const skipTime = words => {
  let index = 0
  while (index < words.length && words[index].text.startsWith('-')) {
    const flag = words[index].text
    index += 1
    if (TIME_ARG_FLAGS.has(flag) || TIME_CLUSTER_ARG.test(flag)) index += 1
  }
  return words.slice(index)
}

const substitute = (word, i, source, end = word.text.length) => {
  const rest = word.text.slice(i, end)
  const braced = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}/.exec(rest)
  const plain = /^\$([A-Za-z_][A-Za-z0-9_]*)/.exec(rest)
  const match = braced || plain
  if (!match) return null
  return { value: source.get(match[1]) ?? '', length: match[0].length }
}

const expandSource = (word, bindings) => {
  const parent = new Set(word.parentDollars || [])
  if (parent.size === 0) return word.text
  let out = ''
  let i = 0
  while (i < word.text.length) {
    if (word.text[i] === '$' && parent.has(i)) {
      const found = substitute(word, i, bindings)
      if (found) {
        out += found.value
        i += found.length
        continue
      }
    }
    out += word.text[i]
    i += 1
  }
  return out
}

const isConnectUrl = text => {
  if (typeof text !== 'string' || text === '' || /[\s]/.test(text)) return false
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

const argumentOpens = text => {
  const bare = text.startsWith('--url=') ? text.slice('--url='.length) : text
  return isConnectUrl(bare)
}

const DEFAULT_DELIMITERS = ' \t\n'

const fieldDelimiters = bindings =>
  bindings.has('IFS') ? String(bindings.get('IFS') ?? '') : DEFAULT_DELIMITERS

const isFieldDelimiter = (char, delimiters) => delimiters.includes(char)

const expandedPieces = (word, bindings) => {
  const dollars = word.parentDollars || []
  const marks = word.quotedDollars || []
  const parent = new Set(dollars)
  const quotedDollar = new Set()
  for (let index = 0; index < dollars.length; index += 1) {
    if (marks[index] === true) quotedDollar.add(dollars[index])
  }
  const at = word.runAt || []
  const runQuoted = word.runQuoted || []
  const pieces = []
  const empties = word.emptyAt || []
  const orders = word.markOrder || []
  let i = 0
  let run = 0
  let empty = 0
  let order = 0
  const emitMarks = index => {
    while (order < orders.length) {
      const kind = orders[order]
      const markAt = kind === 'empty' ? empties[empty] : at[run]
      if (markAt !== index) return true
      if (kind === 'run') {
        const value = printedValue(word.runs[run], bindings)
        if (value === null) return null
        pieces.push({ text: value.text, split: runQuoted[run] !== true })
        run += 1
      } else {
        pieces.push({ text: '', quoted: true, split: false })
        empty += 1
      }
      order += 1
    }
    return true
  }
  while (i < word.text.length) {
    if (emitMarks(i) === null) return null
    if (word.text[i] === '$' && parent.has(i)) {
      const limit = run < at.length ? at[run] : word.text.length
      const found = substitute(word, i, bindings, limit)
      if (found) {
        pieces.push({ text: found.value, split: !quotedDollar.has(i) })
        i += found.length
        continue
      }
    }
    pieces.push({ text: word.text[i], split: false })
    i += 1
  }
  if (emitMarks(word.text.length) === null) return null
  if (run !== word.runs.length) return null
  return pieces
}

const argumentFields = (word, bindings) => {
  const pieces = expandedPieces(word, bindings)
  if (pieces === null) return null
  const delimiters = fieldDelimiters(bindings)
  const fields = []
  let current = ''
  let active = false
  let pendingEmpty = false
  const finish = () => {
    if (!active) return
    fields.push(current)
    current = ''
    active = false
  }
  const releaseEmpty = (next, split) => {
    if (!pendingEmpty) return
    if (next === '') return
    pendingEmpty = false
    if (active || !split) return
    if (isFieldDelimiter(next[0], delimiters)) fields.push('')
  }
  for (const piece of pieces) {
    if (piece.quoted && piece.text === '') {
      pendingEmpty = true
      continue
    }
    if (!piece.split) {
      releaseEmpty(piece.text, false)
      current += piece.text
      if (piece.text !== '') active = true
      continue
    }
    releaseEmpty(piece.text, true)
    for (let index = 0; index < piece.text.length; index += 1) {
      const char = piece.text[index]
      if (isFieldDelimiter(char, delimiters)) {
        finish()
        continue
      }
      current += char
      active = true
    }
  }
  finish()
  if (pendingEmpty && fields.length === 0) fields.push('')
  else if (fields.length === 0 && (word.quotedStart || word.quotedEmpty)) {
    fields.push('')
  }
  return fields
}

const mentionsHost = (word, bindings) => {
  const fields = argumentFields(word, bindings)
  if (fields === null) return false
  return fields.some(argumentOpens)
}

const shellScript = words => {
  const shell = basename(words[0].text)
  let index = 1
  while (index < words.length && /^[-+]/.test(words[index].text)) {
    const flag = words[index].text
    if (SHELL_FLAG.test(flag)) return words[index + 1]
    if (flag === '-O') {
      if (shell === 'zsh') {
        index += 1
        continue
      }
      if (shell !== 'bash' && shell !== 'sh') return undefined
      index += 2
      continue
    }
    if (flag === '-o') {
      index += 2
      continue
    }
    index += 1
  }
  return undefined
}

const simpleOpens = (
  words,
  launched = false,
  bindings = new Map(),
  exported = new Map()
) => {
  if (
    words.some(item =>
      item.runs.some(script =>
        scriptOpens(script, new Map(bindings), new Map(exported))
      )
    )
  ) {
    return true
  }
  const prefix = skipPrefix(words, bindings)
  const commandEnv = new Map(exported)
  applyBinding(commandEnv, prefix)
  const argv = prefix.words
  if (argv.length === 0) return false
  const program = basename(argv[0].text)
  if (program === 'env') {
    return simpleOpens(
      skipEnv(argv.slice(1), commandEnv, bindings),
      true,
      bindings,
      commandEnv
    )
  }
  if (program === 'command') {
    let index = 1
    while (index < argv.length && argv[index].text.startsWith('-')) {
      if (/^-[pPvV]*[vV][pPvV]*$/.test(argv[index].text)) return false
      index += 1
    }
    return simpleOpens(
      skipFlags(argv.slice(1), new Set()),
      true,
      bindings,
      commandEnv
    )
  }
  if (program === 'exec' || program === 'nohup') {
    return simpleOpens(
      skipFlags(argv.slice(1), new Set()),
      true,
      bindings,
      commandEnv
    )
  }
  if (program === 'nice') {
    return simpleOpens(
      skipFlags(argv.slice(1), new Set(['-n', '--adjustment'])),
      true,
      bindings,
      commandEnv
    )
  }
  if (program === 'time') {
    const bin =
      launched ||
      argv[0].text.includes('/') ||
      argv[0].literal ||
      prefix.assigned
    const rest = bin
      ? skipTime(argv.slice(1))
      : skipFlags(argv.slice(1), new Set())
    return simpleOpens(rest, bin, bindings, commandEnv)
  }
  if (program === 'timeout') {
    const rest = skipFlags(
      argv.slice(1),
      new Set(['-k', '--kill-after', '-s', '--signal'])
    )
    return (
      rest.length > 1 && simpleOpens(rest.slice(1), true, bindings, commandEnv)
    )
  }
  if (program === 'unset') {
    for (const item of argv.slice(1)) {
      if (item.text.startsWith('-')) continue
      bindings.delete(item.text)
      exported.delete(item.text)
    }
    return false
  }
  if (program === 'export') {
    for (const item of argv.slice(1)) {
      const bind = literalBinding(item, bindings)
      if (bind) {
        if (bind[1] === null) {
          bindings.delete(bind[0])
          exported.delete(bind[0])
        } else {
          bindings.set(bind[0], bind[1])
          exported.set(bind[0], bind[1])
        }
      } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.text)) {
        exported.set(item.text, bindings.get(item.text) ?? '')
      }
    }
    return false
  }
  if (LAUNCHERS.has(program)) return true
  if (
    (program === 'python' || program === 'python3') &&
    argv.some(item => item.text.toLowerCase() === 'webbrowser')
  ) {
    return true
  }
  if (
    URL_CLIENTS.has(program) &&
    argv.some(item => mentionsHost(item, bindings))
  ) {
    return true
  }
  if (SHELLS.has(program)) {
    const scriptWord = shellScript(argv)
    if (scriptWord !== undefined) {
      return scriptOpens(
        expandSource(scriptWord, bindings),
        new Map(commandEnv),
        new Map(commandEnv)
      )
    }
  }
  if (program === 'eval') {
    const local = new Map(bindings)
    for (const [name, value] of commandEnv) local.set(name, value)
    const script = argv
      .slice(1)
      .map(item => expandSource(item, bindings))
      .join(' ')
    if (script === '') return false
    const opened = scriptOpens(script, local, exported)
    const prefixed = new Set(prefix.ops.map(([name]) => name))
    for (const [name, value] of local) {
      if (prefixed.has(name)) continue
      bindings.set(name, value)
      if (exported.has(name)) exported.set(name, value)
    }
    for (const name of [...bindings.keys()]) {
      if (local.has(name) || prefixed.has(name)) continue
      bindings.delete(name)
      exported.delete(name)
    }
    return opened
  }
  return false
}

const restoreMap = (target, entries) => {
  target.clear()
  for (const [name, value] of entries) target.set(name, value)
}

const scriptOpens = (source, bindings = new Map(), exported = new Map()) => {
  let pipeline = false
  let depth = 0
  let run = true
  let ok = true
  let pipeNegate = false
  for (const command of splitCommands(source)) {
    let opened = 0
    for (const word of command.words) if (word.text === '(') opened += 1
    const subshell =
      depth > 0 ||
      opened > 0 ||
      pipeline ||
      command.separator === '|' ||
      command.separator === '&'
    depth += opened
    if (!pipeline) {
      pipeNegate =
        run && command.separator === '|' && leadingNegation(command.words)
    }
    const bindingSnapshot = subshell ? [...bindings] : null
    const exportedSnapshot = subshell ? [...exported] : null
    if (run) {
      if (simpleOpens(command.words, false, bindings, exported)) {
        if (bindingSnapshot) {
          restoreMap(bindings, bindingSnapshot)
          restoreMap(exported, exportedSnapshot)
        }
        return true
      }
      const prefix = skipPrefix(command.words, bindings)
      const printed = commandOutput(command, bindings, false)
      if (!subshell && prefix.words.length === 0) {
        applyBinding(bindings, prefix, exported)
      }
      if (!printed) ok = null
      else ok = printed.ok
    }
    if (bindingSnapshot) {
      restoreMap(bindings, bindingSnapshot)
      restoreMap(exported, exportedSnapshot)
    }
    for (const word of command.words) if (word.text === ')') depth -= 1
    if (depth < 0) depth = 0
    if (command.separator !== '|') {
      if (pipeNegate && ok !== null) ok = !ok
      pipeNegate = false
      if (command.separator === '&&') run = ok !== false
      else if (command.separator === '||') run = ok !== true
      else run = true
    }
    pipeline = command.separator === '|'
  }
  return false
}

const commandOpensIt = command =>
  typeof command === 'string' && scriptOpens(command)

const opensTheUrl = call =>
  (typeof call.input.url === 'string' && isConnectUrl(call.input.url)) ||
  (call.tool === 'Bash' && commandOpensIt(call.input.command))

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
