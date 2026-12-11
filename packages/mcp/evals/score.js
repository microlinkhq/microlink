const MCP_TOOL_PREFIX = 'mcp__microlink__'
const SCORED_RESULT_SUBTYPES = new Set(['success', 'error_max_turns'])
const CONNECT_URL_IN_RESULT = /"connectUrl"\s*:\s*"([^"]+)"/
const CONNECT_HOST = 'dashboard.microlink.io/connect'
const BROWSER_LAUNCHERS = /\b(open|start|osascript|webbrowser)\b/i
const URL_CLIENTS = /\b(curl|wget|firefox)\b/i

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

const PRINTERS = new Set(['echo', 'printf'])
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish'])

const unquoted = command => {
  let text = ''
  let quote = ''
  for (let i = 0; i < command.length; i++) {
    const char = command[i]
    if (quote) {
      if (quote === '"' && char === '\\') {
        i += 1
        continue
      }
      if (char === quote) quote = ''
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      continue
    }
    text += char
  }
  return text
}

const shellFlag = word => /^-[A-Za-z]*c[A-Za-z]*$/.test(word)

const shellRunsIt = words => SHELLS.has(words[0]) && words.some(shellFlag)

const textOpensIt = (text, command) =>
  BROWSER_LAUNCHERS.test(text) ||
  (URL_CLIENTS.test(text) && command.includes(CONNECT_HOST))

const segmentOpensIt = (segment, command) => {
  const words = segment.trim().split(/\s+/).filter(Boolean)
  const program = words[0]
  if (!program || PRINTERS.has(program)) return false
  return (
    textOpensIt(segment, command) ||
    (shellRunsIt(words) && textOpensIt(command, command))
  )
}

const commandOpensIt = command =>
  typeof command === 'string' &&
  unquoted(command)
    .split(/&&|\|\||[;|\n]/)
    .some(segment => segmentOpensIt(segment, command))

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
