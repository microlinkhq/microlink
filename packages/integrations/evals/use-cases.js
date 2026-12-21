import { microlinkReturnedData, parseRun } from '../../mcp/evals/score.js'
import { USE_CASES } from '../src/use-cases.js'

export const ACCOUNT_TOOLS = [
  'microlink_login',
  'microlink_list_plans',
  'microlink_create_checkout_session',
  'microlink_get_checkout_session'
]

const ACCOUNT_TOOL = new Set(ACCOUNT_TOOLS)

export const listUseCases = () =>
  USE_CASES.map(({ text }, index) => ({ number: index + 1, prompt: text }))

export const selectUseCases = (useCases, only) => {
  if (only === undefined || only === '') return useCases
  const numbers = only
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
  if (numbers.length === 0) {
    throw new Error(`EVAL_CASE lists nothing, got ${only}`)
  }
  const parsed = numbers.map(Number)
  const unknown = numbers.filter(
    (_, index) => !useCases.some(useCase => useCase.number === parsed[index])
  )
  if (unknown.length > 0) {
    throw new Error(
      `EVAL_CASE "${unknown.join(', ')}" matches no use case. Use cases: 1-${
        useCases.length
      }`
    )
  }
  return useCases.filter(useCase => parsed.includes(useCase.number))
}

const returnedData = run =>
  microlinkReturnedData({
    calls: run.calls.filter(call => !ACCOUNT_TOOL.has(call.tool))
  })

const parseEvent = line => {
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

const successResult = stream => {
  const result = stream
    .split('\n')
    .map(parseEvent)
    .findLast(event => event?.type === 'result')
  return result?.subtype === 'success' ? result : undefined
}

export const reportedSuccess = stream => {
  const result = successResult(stream)
  return result !== undefined && result.is_error !== true
}

const apiErrorMessage = (stream, finalText) => {
  if (successResult(stream)?.is_error !== true) return undefined
  return finalText
    ? `claude reported an error: ${finalText}`
    : 'claude reported an error'
}

export const scoreUseCase = stream => {
  const run = parseRun(stream)
  const calls = run.calls.map(({ tool, isError }) => ({ tool, isError }))
  const error = !run.finished
    ? 'ended without a result'
    : run.executionError ?? apiErrorMessage(stream, run.finalText)
  return {
    pass: !error && returnedData(run),
    error,
    calls,
    reply: run.finalText
  }
}
