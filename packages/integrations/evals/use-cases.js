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
const STRING = /^(['"`])[\s\S]*\1$/
const TEXT_KEY = /^['"]?text['"]?$/
const INTERPOLATION = /(?<!\\)(?:\\\\)*\$\{/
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

const OPENING = ['(', '[', '{']
const CLOSING = [')', ']', '}']

const listElements = tokens => {
  const start = tokens.findIndex(
    (token, at) =>
      token === 'USE_CASES' && tokens[at + 1] === '=' && tokens[at + 2] === '['
  )
  if (start === -1) return []
  let index = start + 3

  const unreadable = () => {
    throw new Error(`the list takes plain strings only, got ${tokens[index]}`)
  }

  const readString = () => {
    const token = tokens[index]
    if (!STRING.test(token)) unreadable()
    if (token.startsWith('`') && INTERPOLATION.test(token)) unreadable()
    index++
    return token.slice(1, -1).replace(ESCAPE, decodeEscape)
  }

  const skipValue = () => {
    const valueStart = index
    let depth = 0
    while (index < tokens.length) {
      if (depth === 0 && [',', '}'].includes(tokens[index])) break
      if (OPENING.includes(tokens[index])) depth++
      if (CLOSING.includes(tokens[index])) depth--
      index++
    }
    if (index === valueStart) unreadable()
  }

  const readSeparator = closing => {
    if (tokens[index] === ',') index++
    else if (tokens[index] !== closing) unreadable()
  }

  const readObject = () => {
    let text
    index++
    while (tokens[index] !== '}') {
      const key = tokens[index]
      if (tokens[index + 1] !== ':') unreadable()
      index += 2
      if (TEXT_KEY.test(key)) text = readString()
      else skipValue()
      readSeparator('}')
    }
    if (text === undefined) unreadable()
    index++
    return text
  }

  const elements = []
  while (tokens[index] !== ']') {
    elements.push(tokens[index] === '{' ? readObject() : readString())
    readSeparator(']')
  }
  return elements
}

export const parseUseCases = source => {
  const tokens = (source.match(TOKEN) ?? []).filter(
    token => !COMMENT.test(token)
  )
  const prompts = listElements(tokens)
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

const lastResult = stream =>
  stream
    .split('\n')
    .map(parseEvent)
    .findLast(event => event?.type === 'result')

const successResult = stream => {
  const result = lastResult(stream)
  return result?.subtype === 'success' ? result : undefined
}

export const reportedSuccess = stream => {
  const result = successResult(stream)
  return result !== undefined && result.is_error !== true
}

export const scoreUseCase = stream => {
  const run = parseRun(stream)
  const calls = run.calls.map(({ tool, isError }) => ({ tool, isError }))
  const apiError =
    successResult(stream)?.is_error === true
      ? run.finalText
        ? `claude reported an error: ${run.finalText}`
        : 'claude reported an error'
      : undefined
  const error = !run.finished
    ? 'ended without a result'
    : run.executionError ?? apiError
  return {
    pass: !error && returnedData(run),
    error,
    calls,
    reply: run.finalText
  }
}
