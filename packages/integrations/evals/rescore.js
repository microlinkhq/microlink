import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { CASES } from './cases.js'
import { EXIT_COULD_NOT_RUN, EXIT_FAILED, formatSummary } from './run.js'
import { scoreTrial, summarize } from './score.js'

const CASES_BY_ID = new Map(CASES.map(testCase => [testCase.id, testCase]))

export const rescore = report => {
  if (report.tracesOmitted) {
    throw new Error('the report was saved without its traces')
  }
  const unknown = [
    ...new Set(report.results.map(result => result.case))
  ].filter(id => !CASES_BY_ID.has(id))
  if (unknown.length) {
    throw new Error(
      `the report has cases this checkout does not run: ${unknown.join(', ')}`
    )
  }
  const rescoreResult = result => {
    if (result.error || result.traceError) return result
    const { text, trace } = result
    return {
      ...result,
      ...scoreTrial(CASES_BY_ID.get(result.case), { text, trace })
    }
  }
  const results = report.results.map(rescoreResult)
  return { results, summary: summarize(results, report.options.threshold) }
}

export const main = (argv = process.argv) => {
  const [file] = argv.slice(2)
  if (!file) {
    console.error('Usage: pnpm eval:rescore <report.json>')
    return EXIT_COULD_NOT_RUN
  }
  let report
  try {
    report = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    console.error(`could not read the report ${file}: ${error.message}`)
    return EXIT_COULD_NOT_RUN
  }
  if (report.crashed) {
    console.error(
      `the run crashed, so its report holds only the trials that finished:\n${report.crashed}`
    )
    return EXIT_COULD_NOT_RUN
  }
  let summary
  try {
    summary = rescore(report).summary
  } catch (error) {
    console.error(error.stack)
    return EXIT_COULD_NOT_RUN
  }
  console.log(formatSummary(summary, report.options.threshold))
  if (summary.couldNotRun) return EXIT_COULD_NOT_RUN
  return summary.pass ? 0 : EXIT_FAILED
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main()
}
