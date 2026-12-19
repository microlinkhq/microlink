import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { isolationFlags, killAfter, pool } from '../../mcp/evals/run.js'
import { positiveInteger } from '../../mcp/evals/options.js'
import {
  ACCOUNT_TOOLS,
  loadUseCases,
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
const sandboxes = new Set()

const cleanUp = () => {
  for (const child of children) child.kill('SIGKILL')
  children.clear()
  for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true })
  sandboxes.clear()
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
    const startedAt = Date.now()
    const stopTimer = killAfter(child, timeoutMs, KILL_GRACE_MS)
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
    child.on('error', error => {
      children.delete(child)
      stopTimer()
      reject(new Error(`could not start \`claude\`: ${error.message}`))
    })
    child.on('close', (code, signal) => {
      children.delete(child)
      stopTimer()
      const timedOut = Date.now() - startedAt >= timeoutMs
      resolve({ stream, exit: signal ?? code, timedOut, stderr })
    })
  })

const main = async () => {
  const apiKey = process.env.MICROLINK_API_KEY
  const model = process.env.EVAL_MODEL || DEFAULT_MODEL
  const outDir =
    process.env.EVAL_OUT ||
    path.join(tmpdir(), 'microlink-integrations-eval', 'use-cases')
  const concurrency = positiveInteger('EVAL_CONCURRENCY', DEFAULT_CONCURRENCY)
  const timeoutMs = positiveInteger('EVAL_TIMEOUT_MS', RUN_TIMEOUT_MS)
  const useCases = selectUseCases(
    await loadUseCases({ file: process.env.USE_CASES_FILE }),
    process.env.EVAL_CASE
  )

  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const report = path.join(outDir, `${Date.now()}.json`)
  const finished = []
  const saveReport = () => {
    const results = finished.toSorted((a, b) => a.number - b.number)
    writeFileSync(report, JSON.stringify({ model, results }, null, 2), {
      mode: 0o600
    })
  }

  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-use-cases-'))
  sandboxes.add(dir)
  const workRoot = path.join(dir, 'work')
  mkdirSync(workRoot)
  const mcpConfig = path.join(dir, 'mcp.json')
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        microlink: {
          command: process.execPath,
          args: [SERVER],
          env: apiKey ? { MICROLINK_API_KEY: apiKey, XDG_CONFIG_HOME: dir } : {}
        }
      }
    }),
    { mode: 0o600 }
  )

  try {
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
        const unfinished = scored.error === 'ended without a result'
        if (unfinished && exit && !timedOut) {
          throw new Error(
            `claude exited ${exit} without a result: ${stderr.trim()}`
          )
        }
        const result = {
          ...useCase,
          ...scored,
          error:
            unfinished && timedOut
              ? `timed out after ${timeoutMs} ms`
              : scored.error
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
  } finally {
    sandboxes.delete(dir)
    rmSync(dir, { recursive: true, force: true })
  }
}

process.on('exit', cleanUp)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => process.exit(2))
}

main().catch(error => {
  console.error(error.message)
  process.exit(2)
})
