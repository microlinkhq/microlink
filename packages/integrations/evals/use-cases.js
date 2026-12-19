import { readFileSync } from 'node:fs'

import { microlinkReturnedData, parseRun } from '../../mcp/evals/score.js'

export const USE_CASES_URL =
  'https://raw.githubusercontent.com/microlinkhq/www/master/src/components/pages/integrations/use-cases-data.js'

export const ACCOUNT_TOOLS = [
  'microlink_login',
  'microlink_list_plans',
  'microlink_create_checkout_session',
  'microlink_get_checkout_session'
]

const ACCOUNT_TOOL = new Set(ACCOUNT_TOOLS)

const TOKEN =
  /\/\/.*|\/\*[\s\S]*?\*\/|(['"`])(?:\\[\s\S]|(?!\1)[^\\])*\1|[\w$]+|\S/g
const COMMENT = /^\/[/*]/
const STRING = /^['"`]/
const TEXT_KEY = /^['"]?text['"]?$/
const ESCAPE = /\\(\r\n|u\{[\da-fA-F]+\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[\s\S])/g

const SIMPLE_ESCAPES = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
  v: '\v',
  0: '\0',
  '\n': '',
  '\r': '',
  '\r\n': '',
  '\u2028': '',
  '\u2029': ''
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

const isComputed = (tokens, index) =>
  tokens[index - 1] === '+' ||
  tokens[index + 1] === '+' ||
  (tokens[index].startsWith('`') && tokens[index].includes('${'))

const isPrompt = (tokens, index) => {
  const previous = tokens[index - 1]
  const isText = previous === ':' && TEXT_KEY.test(tokens[index - 2])
  const isString = STRING.test(tokens[index])
  if (!isString && !isText) return false
  const isElement =
    ['[', ','].includes(previous) && [',', ']'].includes(tokens[index + 1])
  if (!isString || isComputed(tokens, index)) {
    throw new Error(`the list takes plain strings only, got ${tokens[index]}`)
  }
  return isText || isElement
}

export const parseUseCases = source => {
  const tokens = (source.match(TOKEN) ?? []).filter(
    token => !COMMENT.test(token)
  )
  const prompts = tokens
    .filter((_, index) => isPrompt(tokens, index))
    .map(literal => literal.slice(1, -1).replace(ESCAPE, decodeEscape))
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

const returnedData = run =>
  microlinkReturnedData({
    calls: run.calls.filter(call => !ACCOUNT_TOOL.has(call.tool))
  })

export const scoreUseCase = stream => {
  const run = parseRun(stream)
  const calls = run.calls.map(({ tool, isError }) => ({ tool, isError }))
  const error = !run.finished ? 'ended without a result' : run.executionError
  return {
    pass: !error && returnedData(run),
    error: error || undefined,
    calls,
    reply: run.finalText
  }
}
