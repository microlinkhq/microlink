import { readFileSync } from 'node:fs'

import { parseRun } from '../../mcp/evals/score.js'

export const USE_CASES_URL =
  'https://raw.githubusercontent.com/microlinkhq/www/master/src/components/pages/integrations/use-cases-data.js'

export const ACCOUNT_TOOLS = [
  'microlink_login',
  'microlink_list_plans',
  'microlink_create_checkout_session',
  'microlink_get_checkout_session'
]

const ACCOUNT_TOOL = new Set(ACCOUNT_TOOLS)

const PROMPT_LINE = /^\s*(?:text:\s*)?(['"])((?:\\.|(?!\1)[^\\\n])*)\1,?$/gm

const SIMPLE_ESCAPES = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
  v: '\v',
  0: '\0'
}

const decodeEscape = (_, esc) => {
  if (esc.startsWith('u{')) {
    return String.fromCodePoint(Number.parseInt(esc.slice(2, -1), 16))
  }
  if (esc.length === 5 && esc[0] === 'u') {
    return String.fromCharCode(Number.parseInt(esc.slice(1), 16))
  }
  if (esc.length === 3 && esc[0] === 'x') {
    return String.fromCharCode(Number.parseInt(esc.slice(1), 16))
  }
  return SIMPLE_ESCAPES[esc] ?? esc
}

export const parseUseCases = source => {
  const prompts = Array.from(source.matchAll(PROMPT_LINE), ([, , text]) =>
    text.replace(
      /\\(u\{[\da-fA-F]+\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[\s\S])/g,
      decodeEscape
    )
  )
  if (prompts.length === 0) throw new Error('no use case found in the source')
  return prompts.map((prompt, index) => ({ number: index + 1, prompt }))
}

export const loadUseCases = async ({ file, fetchSource = fetch } = {}) => {
  if (file) return parseUseCases(readFileSync(file, 'utf8'))
  const response = await fetchSource(USE_CASES_URL)
  if (!response.ok) {
    throw new Error(`${USE_CASES_URL}: HTTP ${response.status}`)
  }
  return parseUseCases(await response.text())
}

export const selectUseCases = (useCases, only) => {
  if (only === undefined || only === '') return useCases
  const numbers = only
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
  if (numbers.length === 0) {
    throw new Error(`EVAL_CASE lists nothing, got ${only}`)
  }
  const parsed = numbers.map(item => {
    const number = Number(item)
    if (!Number.isInteger(number)) {
      throw new Error(
        `EVAL_CASE "${item}" matches no use case. Use cases: 1-${useCases.length}`
      )
    }
    return number
  })
  const unknown = parsed.filter(
    number => !useCases.some(useCase => useCase.number === number)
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

const returnedData = call =>
  call.tool.startsWith('microlink_') &&
  !ACCOUNT_TOOL.has(call.tool) &&
  call.answeredAt !== undefined &&
  !call.isError

export const scoreUseCase = stream => {
  const run = parseRun(stream)
  const calls = run.calls.map(({ tool, isError }) => ({ tool, isError }))
  const error = !run.finished ? 'ended without a result' : run.executionError
  return {
    pass: !error && run.calls.some(returnedData),
    error: error || undefined,
    calls,
    reply: run.finalText
  }
}
