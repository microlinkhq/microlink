import { readFileSync } from 'node:fs'

import { parseRun } from '../../mcp/evals/score.js'

export const USE_CASES_URL =
  'https://raw.githubusercontent.com/microlinkhq/www/master/src/components/pages/integrations/use-cases-data.js'

const PROMPT_LINE = /^\s*(?:text:\s*)?(['"])((?:\\.|(?!\1)[^\\\n])*)\1,?$/gm

export const parseUseCases = source => {
  const prompts = Array.from(source.matchAll(PROMPT_LINE), ([, , text]) =>
    text.replace(/\\(.)/g, '$1')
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

export const scoreUseCase = stream => {
  const run = parseRun(stream)
  const calls = run.calls.map(({ tool, isError }) => ({ tool, isError }))
  const error = !run.finished ? 'ended without a result' : run.executionError
  return {
    pass: !error && calls.some(({ isError }) => !isError),
    error: error || undefined,
    calls,
    reply: run.finalText
  }
}
