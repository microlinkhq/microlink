import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { isolationFlags, killAfter, pool } from '../../mcp/evals/run.js'
import { loadUseCases, scoreUseCase } from './use-cases.js'

const SERVER = fileURLToPath(new URL('../../mcp/src/index.js', import.meta.url))
const DEFAULT_MODEL = 'claude-sonnet-5-5'
const DEFAULT_CONCURRENCY = 4
const MAX_TURNS = 20
const RUN_TIMEOUT_MS = 4 * 60 * 1000
const KILL_GRACE_MS = 5000
const ACCOUNT_TOOLS = [
  'create_checkout_session',
  'get_checkout_session',
  'login',
  'register'
].map(name => `mcp__microlink__microlink_${name}`)

const runClaude = ({ prompt, model, mcpConfig, cwd }) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        prompt,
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
        ACCOUNT_TOOLS.join(','),
        ...isolationFlags()
      ],
      { cwd, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    const stopTimer = killAfter(child, RUN_TIMEOUT_MS, KILL_GRACE_MS)
    let stream = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stream += chunk
    })
    child.on('error', reject)
    child.on('close', () => {
      stopTimer()
      resolve(stream)
    })
  })

const main = async () => {
  const apiKey = process.env.MICROLINK_API_KEY
  const model = process.env.EVAL_MODEL || DEFAULT_MODEL
  const outDir =
    process.env.EVAL_OUT ||
    path.join(tmpdir(), 'microlink-integrations-eval', 'use-cases')
  const only = process.env.EVAL_CASE?.split(',').map(Number)
  const useCases = (
    await loadUseCases({ file: process.env.USE_CASES_FILE })
  ).filter(({ number }) => !only || only.includes(number))

  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-use-cases-'))
  const cwd = path.join(dir, 'work')
  mkdirSync(cwd)
  const mcpConfig = path.join(dir, 'mcp.json')
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        microlink: {
          command: process.execPath,
          args: [SERVER],
          env: apiKey ? { MICROLINK_API_KEY: apiKey } : {}
        }
      }
    }),
    { mode: 0o600 }
  )

  try {
    const results = await pool(
      useCases.map(useCase => async () => {
        const result = {
          ...useCase,
          ...scoreUseCase(
            await runClaude({ ...useCase, model, mcpConfig, cwd })
          )
        }
        console.log(`${result.pass ? 'PASS' : 'FAIL'} ${useCase.number}`)
        return result
      }),
      Number(process.env.EVAL_CONCURRENCY) || DEFAULT_CONCURRENCY
    )
    const failed = results.filter(({ pass }) => !pass)
    mkdirSync(outDir, { recursive: true })
    const report = path.join(outDir, `${Date.now()}.json`)
    writeFileSync(report, JSON.stringify({ model, results }, null, 2), {
      mode: 0o600
    })
    console.log(
      `${results.length - failed.length}/${
        results.length
      } passed, report: ${report}`
    )
    process.exitCode = failed.length ? 1 : 0
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 2
})
