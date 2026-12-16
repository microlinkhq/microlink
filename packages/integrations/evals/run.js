import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { livePages, localPages } from './pages.js'
import { UNAVAILABLE_PROVIDERS } from './models.js'
import { planTrials, readOptions } from './options.js'
import { summarize } from './score.js'
import { runTrial } from './trial.js'

export const EXIT_FAILED = 1
export const EXIT_COULD_NOT_RUN = 2
const GATEWAY_MODELS_URL = 'https://ai-gateway.vercel.sh/v1/models'

export class PoolCrash extends Error {
  constructor (cause, finished) {
    super(cause?.message ?? String(cause), { cause })
    this.finished = finished
  }
}

export const runPool = async (items, concurrency, worker) => {
  const results = new Array(items.length)
  let next = 0
  let crash = null
  const lane = async () => {
    while (crash === null && next < items.length) {
      const index = next++
      try {
        results[index] = await worker(items[index], index)
      } catch (error) {
        crash ??= { error }
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, lane)
  )
  if (crash !== null) {
    throw new PoolCrash(
      crash.error,
      results.filter(result => result !== undefined)
    )
  }
  return results
}

export const missingModels = async (models, fetchModels = fetch) => {
  const response = await fetchModels(GATEWAY_MODELS_URL)
  if (!response.ok) {
    throw new Error(`could not list gateway models: HTTP ${response.status}`)
  }
  const known = new Set((await response.json()).data.map(({ id }) => id))
  return [...new Set(models)].filter(model => !known.has(model))
}

const percent = rate => `${Math.round(rate * 100)}%`

const verdictOf = row => {
  if (row.pass) return 'PASS'
  return row.errored === row.trials ? 'ERROR' : 'FAIL'
}

const rowLine = row => {
  const verdict = verdictOf(row)
  const errored = row.errored ? `, ${row.errored} errored` : ''
  const failures = row.failures.length
    ? `\n      ${[...new Set(row.failures)].join('\n      ')}`
    : ''
  return `${verdict.padEnd(5)} ${row.case.padEnd(28)} ${row.model.padEnd(28)} ${
    row.passed
  }/${row.trials - row.errored} (${percent(row.rate)}${errored})${failures}`
}

export const formatSummary = ({ rows, pass }, threshold) =>
  [
    ...rows.map(rowLine),
    '',
    `${pass ? 'PASS' : 'FAIL'}: every case at or above ${percent(threshold)}`,
    ...Object.entries(UNAVAILABLE_PROVIDERS).map(
      ([provider, reason]) => `note: ${provider}: ${reason}`
    )
  ].join('\n')

const markOf = result => {
  if (result.error) return '!'
  return result.pass ? '✓' : '✗'
}

const trialLine = (testCase, model, result) => {
  const error = result.error ? ` · ${result.error}` : ''
  return `${markOf(result)} ${testCase.id} · ${model} · ${result.ms}ms${error}`
}

const reportPath = out =>
  path.join(
    out ?? path.join(tmpdir(), 'microlink-integrations-eval'),
    `${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  )

export const prepare = async ({
  env = process.env,
  fetchModels = fetch,
  fetchPage = fetch
} = {}) => {
  const options = readOptions(env)
  if (!env.AI_GATEWAY_API_KEY && !env.VERCEL_OIDC_TOKEN) {
    throw new Error(
      'Set AI_GATEWAY_API_KEY (Vercel AI Gateway) to run the evals.'
    )
  }
  const plan = planTrials(options)
  const missing = await missingModels(
    plan.map(({ model }) => model),
    fetchModels
  )
  if (missing.length) {
    throw new Error(`AI Gateway has no model ${missing.join(', ')}`)
  }
  const pages = options.live ? await livePages(fetchPage) : localPages()
  return { options, plan, pages }
}

export const main = async ({
  env = process.env,
  fetchModels = fetch,
  fetchPage = fetch,
  trial = runTrial,
  log = console.log,
  logError = console.error
} = {}) => {
  let prepared
  try {
    prepared = await prepare({ env, fetchModels, fetchPage })
  } catch (error) {
    logError(error.message)
    return EXIT_COULD_NOT_RUN
  }
  const { options, plan, pages } = prepared
  log(
    `running ${plan.length} trials on ${
      options.live ? 'the published microlink.io pages' : "this checkout's copy"
    }`
  )
  const file = reportPath(options.out)
  const writeReport = report => {
    try {
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`)
      return true
    } catch (error) {
      logError(`could not write the report to ${file}: ${error.message}`)
      return false
    }
  }
  const reportedOptions = {
    ...options,
    cases: options.cases.map(({ id }) => id)
  }
  let results
  try {
    results = await runPool(
      plan,
      options.concurrency,
      async ({ testCase, model }) => {
        const result = await trial({ testCase, model, pages })
        log(trialLine(testCase, model, result))
        return result
      }
    )
  } catch (error) {
    const stack = String(error.cause?.stack ?? error.cause ?? error.stack)
    logError(stack)
    if (
      writeReport({
        options: reportedOptions,
        crashed: stack,
        results: error.finished ?? []
      })
    ) {
      log(`report of the trials that finished: ${file}`)
    }
    return EXIT_COULD_NOT_RUN
  }
  const summary = summarize(results, options.threshold)
  if (!writeReport({ options: reportedOptions, summary, results })) {
    return EXIT_COULD_NOT_RUN
  }
  log(`\n${formatSummary(summary, options.threshold)}\nreport: ${file}`)
  if (summary.couldNotRun) return EXIT_COULD_NOT_RUN
  return summary.pass ? 0 : EXIT_FAILED
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
