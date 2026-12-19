import { spawn } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { isolationFlags, killAfter, pool } from '../../mcp/evals/run.js'
import { positiveInteger } from '../../mcp/evals/options.js'
import {
  ACCOUNT_TOOLS,
  loadUseCases,
  reportedSuccess,
  scoreUseCase,
  selectUseCases
} from './use-cases.js'

const SERVER = fileURLToPath(new URL('../../mcp/src/index.js', import.meta.url))
const DEFAULT_MODEL = 'claude-sonnet-5-5'
const DEFAULT_CONCURRENCY = 4
const MAX_TURNS = 20
const RUN_TIMEOUT_MS = 4 * 60 * 1000
const KILL_GRACE_MS = 5000
const STDERR_TAIL_LENGTH = 400
const DISALLOWED_TOOLS = ACCOUNT_TOOLS.map(
  name => `mcp__microlink__${name}`
).join(',')

const children = new Set()
let sandbox

const cleanUp = () => {
  for (const child of children) child.kill('SIGKILL')
  if (sandbox) rmSync(sandbox, { recursive: true, force: true })
}

const runClaude = ({ prompt, model, mcpConfig, cwd, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        '--model',
        model,
        '--output-format',
        'stream-json',
        '--verbose',
        '--mcp-config',
        mcpConfig,
        '--max-turns',
        String(MAX_TURNS),
        '--disallowedTools',
        DISALLOWED_TOOLS,
        ...isolationFlags(),
        '--',
        prompt
      ],
      { cwd, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    children.add(child)
    let timedOut = false
    const stopTimer = killAfter(child, timeoutMs, KILL_GRACE_MS, () => {
      timedOut = true
    })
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
    let releasePipes
    child.on('error', error => {
      children.delete(child)
      stopTimer()
      reject(new Error(`could not start \`claude\`: ${error.message}`))
    })
    child.on('exit', () => {
      stopTimer()
      releasePipes = setTimeout(() => {
        child.stdout.destroy()
        child.stderr.destroy()
      }, KILL_GRACE_MS)
      releasePipes.unref()
    })
    child.on('close', (code, signal) => {
      clearTimeout(releasePipes)
      children.delete(child)
      resolve({ stream, exit: signal ?? code, timedOut, stderr })
    })
  })

const main = async () => {
  const apiKey = process.env.MICROLINK_API_KEY
  const model = process.env.EVAL_MODEL || DEFAULT_MODEL
  const concurrency = positiveInteger('EVAL_CONCURRENCY', DEFAULT_CONCURRENCY)
  const timeoutMs = positiveInteger('EVAL_TIMEOUT_MS', RUN_TIMEOUT_MS)
  const useCases = selectUseCases(
    await loadUseCases({ file: process.env.USE_CASES_FILE }),
    process.env.EVAL_CASE
  )

  const outDir =
    process.env.EVAL_OUT ||
    mkdtempSync(path.join(tmpdir(), 'microlink-use-cases-report-'))
  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const report = path.join(outDir, `${Date.now()}-${process.pid}.json`)
  const finished = []
  const saveReport = () => {
    const results = finished.toSorted((a, b) => a.number - b.number)
    const draft = `${report}.tmp`
    writeFileSync(draft, JSON.stringify({ model, results }, null, 2), {
      mode: 0o600
    })
    renameSync(draft, report)
  }

  sandbox = mkdtempSync(path.join(tmpdir(), 'microlink-use-cases-'))
  const workRoot = path.join(sandbox, 'work')
  mkdirSync(workRoot)
  const mcpConfig = path.join(sandbox, 'mcp.json')
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        microlink: {
          command: process.execPath,
          args: [SERVER],
          env: apiKey
            ? { MICROLINK_API_KEY: apiKey, XDG_CONFIG_HOME: sandbox }
            : {}
        }
      }
    }),
    { mode: 0o600 }
  )

  console.log(`saving each result to ${report}`)
  const results = await pool(
    useCases.map(useCase => async () => {
      const cwd = path.join(workRoot, String(useCase.number))
      mkdirSync(cwd)
      const { stream, exit, timedOut, stderr } = await runClaude({
        ...useCase,
        model,
        mcpConfig,
        cwd,
        timeoutMs
      })
      const scored = scoreUseCase(stream)
      const crashed =
        exit &&
        !timedOut &&
        (typeof exit === 'string' ||
          scored.error === 'ended without a result' ||
          reportedSuccess(stream))
      if (crashed) {
        throw new Error(`claude exited ${exit}: ${stderr.trim()}`)
      }
      const result = {
        ...useCase,
        ...scored,
        ...(timedOut && {
          pass: false,
          error: `timed out after ${timeoutMs} ms`
        })
      }
      finished.push(result)
      saveReport()
      console.log(`${result.pass ? 'PASS' : 'FAIL'} ${useCase.number}`)
      return result
    }),
    concurrency
  )
  const failed = results.filter(({ pass }) => !pass)
  console.log(
    `${results.length - failed.length}/${
      results.length
    } passed, report: ${report}`
  )
  process.exitCode = failed.length ? 1 : 0
}

process.on('exit', cleanUp)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => process.exit(2))
}

main().catch(error => {
  console.error(error.message)
  process.exit(2)
})
