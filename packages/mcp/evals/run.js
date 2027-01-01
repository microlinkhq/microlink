import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { readApiKey } from 'microlink.io/config'

import { CASES } from './cases.js'
import { positiveInteger, positiveNumber, selectCases } from './options.js'
import { parseRun, scoreCase, scoreRun } from './score.js'
import { shellQuote } from './shell.js'
import { traceStep } from './trace.js'

const SERVER = fileURLToPath(new URL('../src/index.js', import.meta.url))
const FAKE_RATE_LIMIT = new URL('./fake-rate-limit.js', import.meta.url).href
const FAKE_CRAWL = new URL('./fake-crawl.js', import.meta.url).href

const fakeApiOf = ({ rateLimitCode, fakesCrawl }) =>
  (rateLimitCode && FAKE_RATE_LIMIT) || (fakesCrawl && FAKE_CRAWL)
const DENY_OTHER_TOOLS = fileURLToPath(
  new URL('./deny-other-tools.js', import.meta.url)
)
const toolHook = alsoAllow =>
  JSON.stringify({
    hooks: {
      PreToolUse: [
        {
          matcher: '*',
          hooks: [
            {
              type: 'command',
              command: [process.execPath, DENY_OTHER_TOOLS, ...alsoAllow]
                .map(shellQuote)
                .join(' ')
            }
          ]
        }
      ]
    }
  })
const MAX_TURNS = 8
const RUN_TIMEOUT_MS = 4 * 60 * 1000
const KILL_GRACE_MS = 5000
const STDERR_TAIL_LENGTH = 400
const REPLY_LENGTH = 500
const INVALID_API_KEY = 'ml_eval_invalid_key_0000'
const EXIT_FAILED = 1
const EXIT_COULD_NOT_RUN = 2

export const isolationFlags = (alsoAllow = []) => [
  '--setting-sources',
  'project',
  '--disable-slash-commands',
  '--no-session-persistence',
  '--strict-mcp-config',
  '--allowedTools',
  'mcp__microlink__*',
  ...alsoAllow,
  '--settings',
  toolHook(alsoAllow)
]

const sandboxes = new Set()
const children = new Set()

const cleanUp = () => {
  for (const child of children) child.kill('SIGKILL')
  children.clear()
  for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true })
  sandboxes.clear()
}

function prepareSandbox (testCase, savedApiKey) {
  const { apiKey, rateLimitCode, withoutSitemap } = testCase
  const fakeApi = fakeApiOf(testCase)
  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-mcp-eval-'))
  sandboxes.add(dir)
  const configHome = path.join(dir, 'config')
  mkdirSync(path.join(configHome, 'microlink'), {
    recursive: true,
    mode: 0o700
  })
  if (apiKey === 'saved') {
    writeFileSync(
      path.join(configHome, 'microlink', 'config.json'),
      JSON.stringify({ apiKey: savedApiKey }),
      { mode: 0o600 }
    )
  }
  const mcpConfig = path.join(dir, 'mcp.json')
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        microlink: {
          command: process.execPath,
          args: fakeApi ? ['--import', fakeApi, SERVER] : [SERVER],
          env: {
            ...(rateLimitCode && { EVAL_RATE_LIMIT_CODE: rateLimitCode }),
            ...(withoutSitemap && { EVAL_WITHOUT_SITEMAP: 'true' }),
            XDG_CONFIG_HOME: configHome,
            MICROLINK_API_KEY: apiKey === 'invalid' ? INVALID_API_KEY : ''
          }
        }
      }
    }),
    { mode: 0o600 }
  )
  const remove = () => {
    rmSync(dir, { recursive: true, force: true })
    sandboxes.delete(dir)
  }
  const workDir = path.join(dir, 'work')
  mkdirSync(workDir, { mode: 0o700 })
  return { workDir, mcpConfig, remove }
}

function runClaude ({ prompt, cwd, mcpConfig, alsoAllow }) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        prompt,
        '--output-format',
        'stream-json',
        '--verbose',
        '--mcp-config',
        mcpConfig,
        '--max-turns',
        String(MAX_TURNS),
        ...isolationFlags(alsoAllow)
      ],
      { cwd, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    children.add(child)
    let stream = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stream += chunk
    })
    child.stderr.on('data', chunk => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL_LENGTH)
    })
    const stopTimer = killAfter(child, RUN_TIMEOUT_MS, KILL_GRACE_MS)
    child.on('error', error => {
      children.delete(child)
      stopTimer()
      reject(new Error(`could not start \`claude\`: ${error.message}`))
    })
    child.on('close', code => {
      children.delete(child)
      stopTimer()
      resolve({ stream, code, stderr })
    })
  })
}

const promptFor = ({ prompt }) =>
  typeof prompt === 'function' ? prompt(randomBytes(4).toString('hex')) : prompt

async function runOnce (testCase, savedApiKey) {
  const sandbox = prepareSandbox(testCase, savedApiKey)
  try {
    const { stream, code, stderr } = await runClaude({
      prompt: promptFor(testCase),
      cwd: sandbox.workDir,
      mcpConfig: sandbox.mcpConfig,
      alsoAllow: testCase.alsoAllow
    })
    const run = parseRun(stream)
    if (!run.finished) {
      return {
        error: `claude exited ${code} without a result: ${stderr.trim()}`
      }
    }
    if (run.executionError) {
      return { error: `claude reported ${run.executionError}` }
    }
    const invalid = testCase.invalidRun?.(run)
    if (invalid) return { error: invalid }
    return {
      ...scoreRun(testCase.checks, run),
      calls: run.calls.map(call => call.tool),
      steps: run.calls.map(traceStep),
      reply: run.finalText.slice(0, REPLY_LENGTH)
    }
  } finally {
    sandbox.remove()
  }
}

export function killAfter (child, timeoutMs, killGraceMs, onTimeout) {
  const timer = setTimeout(() => {
    onTimeout?.()
    child.kill('SIGTERM')
    setTimeout(() => child.kill('SIGKILL'), killGraceMs).unref()
  }, timeoutMs)
  return () => clearTimeout(timer)
}

export async function pool (jobs, limit) {
  const results = new Array(jobs.length)
  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const index = next++
      results[index] = await jobs[index]()
    }
  }
  await Promise.all(Array.from({ length: limit }, worker))
  return results
}

async function main () {
  const runsPerCase = positiveInteger('EVAL_RUNS', 10)
  const threshold = positiveNumber('EVAL_THRESHOLD', 0.9, { max: 1 })
  const concurrency = positiveInteger('EVAL_CONCURRENCY', 4)
  const outDir =
    process.env.EVAL_OUT || path.join(tmpdir(), 'microlink-mcp-eval')
  const cases = selectCases(CASES, process.env.EVAL_CASE)

  const savedApiKey = readApiKey() ?? process.env.MICROLINK_API_KEY
  if (cases.some(testCase => testCase.apiKey === 'saved') && !savedApiKey) {
    throw new Error(
      'No API key: run `microlink login` or set MICROLINK_API_KEY.'
    )
  }

  const jobs = cases.flatMap(testCase =>
    Array.from(
      { length: runsPerCase },
      () => () => runOnce(testCase, savedApiKey)
    )
  )
  const runs = await pool(jobs, concurrency)

  const report = cases.map((testCase, index) => {
    const caseRuns = runs.slice(index * runsPerCase, (index + 1) * runsPerCase)
    const errors = caseRuns.filter(run => run.error)
    return {
      id: testCase.id,
      ...scoreCase(
        caseRuns.filter(run => !run.error),
        threshold
      ),
      errors: errors.length,
      runs: caseRuns
    }
  })

  for (const { id, passed, total, ok, errors } of report) {
    const status = errors > 0 ? 'ERROR' : ok ? 'PASS ' : 'FAIL '
    console.log(
      `${status} ${passed}/${total}  ${id}${
        errors
          ? `  (${errors} ${
            errors === 1 ? 'run' : 'runs'
          } did not finish or tested nothing)`
          : ''
      }`
    )
  }

  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const file = path.join(
    outDir,
    `${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  )
  writeFileSync(file, JSON.stringify({ threshold, report }, null, 2), {
    mode: 0o600,
    flag: 'wx'
  })
  console.log(`report: ${file}`)

  if (report.some(({ errors }) => errors > 0)) return EXIT_COULD_NOT_RUN
  return report.every(({ ok }) => ok) ? 0 : EXIT_FAILED
}

const isDirectRun =
  process.argv[1] &&
  realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])

if (isDirectRun) {
  process.on('exit', cleanUp)
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => process.exit(EXIT_COULD_NOT_RUN))
  }
  main().then(
    code => process.exit(code),
    error => {
      console.error(error.message)
      process.exit(EXIT_COULD_NOT_RUN)
    }
  )
}
