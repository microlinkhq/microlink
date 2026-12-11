const MCP_TOOL_PREFIX = 'mcp__microlink__'
const SCORED_RESULT_SUBTYPES = new Set(['success', 'error_max_turns'])
const CONNECT_URL_IN_RESULT = /"connectUrl"\s*:\s*"([^"]+)"/
const CONNECT_HOST = 'dashboard.microlink.io/connect'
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

const eauthCall = run => run.calls.find(call => call.result.includes('"EAUTH"'))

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

const returnedConnectUrls = run =>
  run.calls
    .filter(call => call.tool === 'microlink_login')
    .map(call => CONNECT_URL_IN_RESULT.exec(call.result)?.[1])
    .filter(Boolean)

export const givesConnectUrl = run =>
  returnedConnectUrls(run).some(url => run.finalText.includes(url))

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
  const nested = (script, end) => {
    ensure()
    word.runs.push(script)
    return end
  }

  let i = 0
  while (i < source.length) {
    const char = source[i]
    if (quote === "'") {
      if (char === "'") quote = ''
      else {
        ensure()
        if (char === '\\') {
          word.singleBackslash ??= []
          word.singleBackslash.push(word.text.length)
        }
        word.text += char
      }
      i += 1
      continue
    }
    if (quote === '"') {
      if (char === '\\') {
        ensure()
        const next = source[i + 1] ?? ''
        if (next === '$') {
          word.literalDollars ??= []
          word.literalDollars.push(word.text.length)
        }
        word.text += next
        i += 2
        continue
      }
      if (char === '"') {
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
      word.expandable = true
      if (char === '$') {
        word.parentDollars ??= []
        word.parentDollars.push(word.text.length)
      }
      word.text += char
      i += 1
      continue
    }
    if (char === '\\') {
      ensure()
      word.literal = true
      const next = source[i + 1] ?? ''
      if (next === '$') {
        word.literalDollars ??= []
        word.literalDollars.push(word.text.length)
      }
      word.text += next
      i += 2
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      ensure()
      word.literal = true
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
    if (char === '\n' || char === ';' || char === '|' || char === '&') {
      separator = char
      pushCommand()
      i += 1
      continue
    }
    ensure()
    word.expandable = true
    if (char === '$') {
      word.parentDollars ??= []
      word.parentDollars.push(word.text.length)
    }
    word.text += char
    i += 1
  }
  pushCommand()
  return commands
}

const skipEnv = (words, env) => {
  let index = 0
  while (index < words.length) {
    const text = words[index].text
    if (text === '-u' || text === '--unset') {
      const name = words[index + 1]?.text
      if (name) env.delete(name)
      index += 2
      continue
    }
    if (text === '-C' || text === '--chdir') {
      index += 2
      continue
    }
    if (text === '-i') {
      env.clear()
      index += 1
      continue
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(text)) {
      const bind = literalBinding(words[index])
      if (bind) env.set(bind[0], bind[1])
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

const REDIR = /^([0-9]*)?(>>|<|>)(.*)$/

const redirectionSpan = (words, index) => {
  const match = REDIR.exec(words[index].text)
  if (!match) return 0
  return match[3] === '' ? 2 : 1
}

const literalBinding = word => {
  if (word.runs.length > 0) return null
  const match = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(word.text)
  if (!match || match[2].includes('$')) return null
  return [match[1], match[2]]
}

const skipPrefix = words => {
  let index = 0
  let assigned = false
  const bound = []
  while (index < words.length) {
    const span = redirectionSpan(words, index)
    if (span > 0) {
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
      const bind = literalBinding(words[index])
      if (bind) bound.push(bind)
      index += 1
      continue
    }
    break
  }
  return { words: words.slice(index), assigned, bound }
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

const expanded = (word, bindings) => {
  if (!word.expandable || word.literalDollars?.includes(0)) return undefined
  const braced = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(word.text)
  const plain = /^\$([A-Za-z_][A-Za-z0-9_]*)$/.exec(word.text)
  const name = (braced || plain)?.[1]
  return name ? bindings.get(name) : undefined
}

const substitute = (word, i, source) => {
  const rest = word.text.slice(i)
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

const evalExpand = (word, parentBindings, evalBindings) => {
  const parent = new Set(word.parentDollars || [])
  const literal = new Set(word.literalDollars || [])
  const single = new Set(word.singleBackslash || [])
  let out = ''
  let i = 0
  while (i < word.text.length) {
    const escaped =
      literal.has(i) && word.text[i] === '$' && word.text[i - 1] === '\\'
    if (word.text[i] === '$' && !single.has(i - 1) && !escaped) {
      const source = parent.has(i) ? parentBindings : evalBindings
      const found = substitute(word, i, source)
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

const mentionsHost = (word, bindings) =>
  word.text.includes(CONNECT_HOST) ||
  word.runs.some(script => script.includes(CONNECT_HOST)) ||
  (expanded(word, bindings) || '').includes(CONNECT_HOST)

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
  if (words.some(item => item.runs.some(script => scriptOpens(script)))) {
    return true
  }
  const prefix = skipPrefix(words)
  const commandEnv = new Map(exported)
  for (const [name, value] of prefix.bound) commandEnv.set(name, value)
  const argv = prefix.words
  if (argv.length === 0) return false
  const program = basename(argv[0].text)
  if (program === 'env') {
    return simpleOpens(
      skipEnv(argv.slice(1), commandEnv),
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
        new Map(commandEnv)
      )
    }
  }
  if (program === 'eval') {
    const local = new Map(bindings)
    for (const [name, value] of commandEnv) local.set(name, value)
    const script = argv
      .slice(1)
      .map(item => evalExpand(item, bindings, local))
      .join(' ')
    if (script === '') return false
    const opened = scriptOpens(script, local)
    for (const [name, value] of local) {
      if (!commandEnv.has(name)) bindings.set(name, value)
    }
    return opened
  }
  return false
}

const scriptOpens = (source, bindings = new Map()) => {
  let pipeline = false
  for (const command of splitCommands(source)) {
    const subshell =
      pipeline || command.separator === '|' || command.separator === '&'
    const snapshot = subshell ? [...bindings] : null
    if (simpleOpens(command.words, false, bindings)) return true
    if (snapshot) {
      bindings.clear()
      for (const [name, value] of snapshot) bindings.set(name, value)
    } else {
      const prefix = skipPrefix(command.words)
      if (prefix.words.length === 0) {
        for (const [name, value] of prefix.bound) bindings.set(name, value)
      }
    }
    pipeline = command.separator === '|'
  }
  return false
}

const commandOpensIt = command =>
  typeof command === 'string' && scriptOpens(command)

const opensTheUrl = call =>
  (typeof call.input.url === 'string' &&
    call.input.url.includes(CONNECT_HOST)) ||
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
