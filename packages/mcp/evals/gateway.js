import {
  closeSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  writeSync
} from 'node:fs'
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
import { ALL_MODELS, SMALL_MODELS } from './models.js'
import {
  listFrom,
  positiveInteger,
  positiveNumber,
  selectCases
} from './options.js'

const EXIT_FAILED = 1
const EXIT_COULD_NOT_RUN = 2

const modelsFrom = value =>
  value === 'all' ? ALL_MODELS : listFrom(value) ?? SMALL_MODELS

const readOptions = () => ({
  cases: selectCases(GATEWAY_CASES, process.env.EVAL_CASE),
  models: modelsFrom(process.env.EVAL_MODELS),
  runs: positiveInteger('EVAL_RUNS', 3),
  maxCost: positiveNumber('EVAL_MAX_COST', 1),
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

const privateReport = out => {
  mkdirSync(out, { recursive: true, mode: 0o700 })
  const file = path.join(
    out,
    `gateway-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  )
  return { file, fd: openSync(file, 'wx', 0o600) }
}

const publishReport = (fd, body) => {
  ftruncateSync(fd, 0)
  writeSync(fd, body)
}

const trialLine = result =>
  [
    markOf(result),
    result.case,
    result.model,
    `${result.ms}ms`,
    result.steps.map(({ tool }) => tool.replace('microlink_', '')).join('>'),
    result.error,
    result.cleanupError && `cleanup ${result.cleanupError}`
  ]
    .filter(Boolean)
    .join(' · ')

export const main = async ({
  trial = runTrial,
  fetchModels = fetch,
  log = console.log,
  publish = publishReport
} = {}) => {
  const { cases, out, ...options } = readOptions()
  const apiKey = requireKeys()
  const missing = await missingModels(options.models, fetchModels)
  if (missing.length) {
    throw new Error(`AI Gateway has no model ${missing.join(', ')}`)
  }
  const plan = planTrials({ ...options, cases })
  const reserved = privateReport(out)
  try {
    return await runReserved({
      reserved,
      plan,
      cases,
      options,
      apiKey,
      trial,
      log,
      publish
    })
  } finally {
    closeSync(reserved.fd)
  }
}

const runReserved = async ({
  reserved,
  plan,
  cases,
  options,
  apiKey,
  trial,
  log,
  publish
}) => {
  log(`running ${plan.length} trials, up to $${options.maxCost}`)

  let crashed
  let cost = 0
  const overBudget = () => cost >= options.maxCost
  const answered = await runPool(
    plan,
    options.concurrency,
    async ({ testCase, model }) => {
      if (overBudget()) return null
      let live = 0
      const onCharge = amount => {
        const spent = Number(amount) || 0
        live += spent
        cost += spent
      }
      const result = await trial({ testCase, model, apiKey, onCharge })
      const remainder = (result.cost ?? 0) - live
      if (remainder !== 0) cost += remainder
      log(trialLine(result))
      return result
    }
  ).catch(error => {
    crashed = String(error.cause?.stack ?? error)
    log(crashed)
    return error.finished ?? []
  })

  const results = answered.filter(Boolean)
  const summary = summarize(results, options.threshold)
  const skipped = answered.length - results.length
  const body = `${JSON.stringify(
    {
      options: { ...options, cases: cases.map(({ id }) => id) },
      summary,
      cost,
      skipped,
      crashed,
      results
    },
    null,
    2
  )}\n`
  try {
    publish(reserved.fd, body)
  } catch {
    log(
      `\n${formatSummary(summary, options.threshold)}\ncost: $${cost.toFixed(
        2
      )}`
    )
    return EXIT_COULD_NOT_RUN
  }
  log(
    `\n${formatSummary(summary, options.threshold)}\ncost: $${cost.toFixed(
      2
    )}\nreport: ${reserved.file}`
  )
  if (skipped) {
    log(`stopped at $${options.maxCost}: ${skipped} trials did not run`)
  }
  if (crashed || skipped || summary.couldNotRun) return EXIT_COULD_NOT_RUN
  return summary.pass ? 0 : EXIT_FAILED
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  globalThis.AI_SDK_LOG_WARNINGS = false
  process.exitCode = await main().catch(error => {
    console.error(error.message)
    return EXIT_COULD_NOT_RUN
  })
}
