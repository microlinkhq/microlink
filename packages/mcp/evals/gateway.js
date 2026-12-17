import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { readApiKey } from 'microlink.io/config'

import { planTrials } from '../../integrations/evals/options.js'
import {
  formatSummary,
  missingModels,
  runPool
} from '../../integrations/evals/run.js'
import { summarize } from '../../integrations/evals/score.js'
import { GATEWAY_CASES } from './gateway-cases.js'
import { runTrial } from './gateway-trial.js'
import { GATEWAY_MODELS } from './models.js'
import {
  listFrom,
  positiveInteger,
  positiveNumber,
  selectCases
} from './options.js'

const EXIT_FAILED = 1
const EXIT_COULD_NOT_RUN = 2

const readOptions = () => ({
  cases: selectCases(GATEWAY_CASES, process.env.EVAL_CASE),
  models: listFrom(process.env.EVAL_MODELS) ?? GATEWAY_MODELS,
  runs: positiveInteger('EVAL_RUNS', 10),
  threshold: positiveNumber('EVAL_THRESHOLD', 0.9, { max: 1 }),
  concurrency: positiveInteger('EVAL_CONCURRENCY', 6),
  out: process.env.EVAL_OUT || path.join(tmpdir(), 'microlink-mcp-eval')
})

const requireKeys = () => {
  if (!process.env.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN) {
    throw new Error(
      'Set AI_GATEWAY_API_KEY (Vercel AI Gateway) to run the evals.'
    )
  }
  const apiKey = readApiKey() ?? process.env.MICROLINK_API_KEY
  if (!apiKey) {
    throw new Error(
      'No API key: run `microlink login` or set MICROLINK_API_KEY.'
    )
  }
  return apiKey
}

const markOf = ({ error, pass }) => (error ? '!' : pass ? '✓' : '✗')

const trialLine = result =>
  [
    markOf(result),
    result.case,
    result.model,
    `${result.ms}ms`,
    result.steps.map(({ tool }) => tool.replace('microlink_', '')).join('>'),
    result.error
  ]
    .filter(Boolean)
    .join(' · ')

export const main = async ({
  trial = runTrial,
  fetchModels = fetch,
  log = console.log
} = {}) => {
  const { cases, out, ...options } = readOptions()
  const apiKey = requireKeys()
  const missing = await missingModels(options.models, fetchModels)
  if (missing.length) {
    throw new Error(`AI Gateway has no model ${missing.join(', ')}`)
  }
  const plan = planTrials({ ...options, cases })
  log(`running ${plan.length} trials`)

  let crashed
  const results = await runPool(
    plan,
    options.concurrency,
    async ({ testCase, model }) => {
      const result = await trial({ testCase, model, apiKey })
      log(trialLine(result))
      return result
    }
  ).catch(error => {
    crashed = String(error.cause?.stack ?? error)
    log(crashed)
    return error.finished ?? []
  })

  const summary = summarize(results, options.threshold)
  const cost = results.reduce((total, result) => total + (result.cost ?? 0), 0)
  mkdirSync(out, { recursive: true })
  const file = path.join(
    out,
    `gateway-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  )
  writeFileSync(
    file,
    `${JSON.stringify(
      {
        options: { ...options, cases: cases.map(({ id }) => id) },
        summary,
        cost,
        crashed,
        results
      },
      null,
      2
    )}\n`
  )
  log(
    `\n${formatSummary(summary, options.threshold)}\ncost: $${cost.toFixed(
      2
    )}\nreport: ${file}`
  )
  if (crashed || summary.couldNotRun) return EXIT_COULD_NOT_RUN
  return summary.pass ? 0 : EXIT_FAILED
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  globalThis.AI_SDK_LOG_WARNINGS = false
  process.exitCode = await main().catch(error => {
    console.error(error.message)
    return EXIT_COULD_NOT_RUN
  })
}
