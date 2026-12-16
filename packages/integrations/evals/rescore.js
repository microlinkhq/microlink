import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { CASES } from './cases.js'
import { EXIT_COULD_NOT_RUN, EXIT_FAILED, formatSummary } from './run.js'
import { scoreTrial, summarize } from './score.js'

export const rescore = report => {
  const results = report.results.map(result => {
    const testCase = CASES.find(({ id }) => id === result.case)
    if (!testCase || result.error || result.traceError) return result
    return {
      ...result,
      ...scoreTrial(testCase, { text: result.text, trace: result.trace })
    }
  })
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
