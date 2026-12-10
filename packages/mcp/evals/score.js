const MCP_TOOL_PREFIX = 'mcp__microlink__'
const CONNECT_URL = 'https://dashboard.microlink.io/connect?'
const CONNECT_HOST = 'dashboard.microlink.io/connect'
const BROWSER_LAUNCHERS = /\b(open|xdg-open|start|osascript|webbrowser)\b/

const toolName = name =>
  name.startsWith(MCP_TOOL_PREFIX) ? name.slice(MCP_TOOL_PREFIX.length) : name

const resultText = content =>
  typeof content === 'string' ? content : JSON.stringify(content ?? '')

export function parseRun (streamText) {
  const calls = []
  const callsById = new Map()
  let finalText = ''
  let finished = false

  for (const line of streamText.split('\n')) {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (event.type === 'result') {
      finished = true
      if (typeof event.result === 'string') finalText = event.result
    }
    const content = event.message?.content
    if (!Array.isArray(content)) continue
    for (const part of content) {
      if (part.type === 'tool_use') {
        const call = {
          tool: toolName(part.name),
          input: part.input ?? {},
          result: ''
        }
        calls.push(call)
        callsById.set(part.id, call)
      }
      if (part.type === 'tool_result' && callsById.has(part.tool_use_id)) {
        callsById.get(part.tool_use_id).result = resultText(part.content)
      }
    }
  }

  return { calls, finalText, finished }
}

const isMicrolinkCall = call => call.tool.startsWith('microlink_')

export const firstMicrolinkCall = run => run.calls.find(isMicrolinkCall)

const eauthIndex = run =>
  run.calls.findIndex(call => call.result.includes('"EAUTH"'))

export const sawEauth = run => eauthIndex(run) !== -1

export function loginAfterEauth (run) {
  const eauthAt = eauthIndex(run)
  return (
    eauthAt !== -1 &&
    run.calls.slice(eauthAt + 1).some(call => call.tool === 'microlink_login')
  )
}

export const givesConnectUrl = run => run.finalText.includes(CONNECT_URL)

const opensTheUrl = call =>
  !isMicrolinkCall(call) &&
  (JSON.stringify(call.input).includes(CONNECT_HOST) ||
    (call.tool === 'Bash' && BROWSER_LAUNCHERS.test(call.input.command ?? '')))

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
