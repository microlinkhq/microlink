import { spawn, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  existsSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  ACCOUNT_TOOLS,
  listUseCases,
  scoreUseCase,
  selectUseCases
} from '../evals/use-cases.js'
import { isolationFlags } from '../../mcp/evals/run.js'
import { USE_CASES } from '../src/use-cases.js'

const TOOLS_DIR = fileURLToPath(new URL('../../mcp/src/tools', import.meta.url))
const RUN = fileURLToPath(new URL('../evals/use-cases-run.js', import.meta.url))

const registeredTools = () =>
  readdirSync(TOOLS_DIR)
    .filter(
      file =>
        file.endsWith('.js') && file !== 'index.js' && file !== 'register.js'
    )
    .map(file => {
      const source = readFileSync(path.join(TOOLS_DIR, file), 'utf8')
      return source.match(/name: '(microlink_[^']+)'/)?.[1]
    })
    .filter(Boolean)

test('the eval runs the package list, numbered from 1 in order', () => {
  const listed = listUseCases()
  assert.equal(listed.length, USE_CASES.length)
  assert.deepEqual(listed[0], { number: 1, prompt: USE_CASES[0].text })
  assert.deepEqual(listed.at(-1), {
    number: USE_CASES.length,
    prompt: USE_CASES.at(-1).text
  })
})

test('a mistyped EVAL_CASE is an error, never an empty run that passes', () => {
  const useCases = [
    { number: 1, prompt: 'one' },
    { number: 2, prompt: 'two' }
  ]
  assert.deepEqual(selectUseCases(useCases), useCases)
  assert.deepEqual(selectUseCases(useCases, ''), useCases)
  assert.deepEqual(selectUseCases(useCases, '2'), [
    { number: 2, prompt: 'two' }
  ])
  assert.deepEqual(selectUseCases(useCases, '2, 1'), [
    { number: 1, prompt: 'one' },
    { number: 2, prompt: 'two' }
  ])
  assert.throws(() => selectUseCases(useCases, 'typo'), /matches no use case/)
  assert.throws(() => selectUseCases(useCases, '0'), /matches no use case/)
  assert.throws(() => selectUseCases(useCases, '3'), /matches no use case/)
  assert.throws(() => selectUseCases(useCases, ','), /lists nothing/)
})

const stream = (...events) => events.map(JSON.stringify).join('\n')

const call = (
  id,
  isError,
  name = 'mcp__microlink__microlink_pdf',
  answered = true
) => {
  const events = [
    {
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', id, name }]
      }
    }
  ]
  if (answered) {
    events.push({
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            is_error: isError,
            content: ''
          }
        ]
      }
    })
  }
  return events
}

const done = { type: 'result', subtype: 'success', result: 'done' }

test('a run passes only when it finished and a Microlink call worked', () => {
  assert.equal(
    scoreUseCase(stream(...call('1', true), ...call('2', false), done)).pass,
    true
  )
  assert.equal(scoreUseCase(stream(...call('1', true), done)).pass, false)
  assert.equal(scoreUseCase(stream(done)).pass, false)
  assert.equal(scoreUseCase(stream(...call('1', false))).pass, false)
  assert.equal(
    scoreUseCase(stream(...call('1', false, 'ToolSearch'), done)).pass,
    false
  )
  assert.equal(
    scoreUseCase(
      stream(...call('1', false, 'mcp__microlink__microlink_pdf', false), done)
    ).pass,
    false
  )
  assert.equal(
    scoreUseCase(
      stream(...call('1', false, 'mcp__microlink__microlink_login'), done)
    ).pass,
    false
  )
  assert.equal(
    scoreUseCase(
      stream(...call('1', false, 'mcp__microlink__microlink_list_plans'), done)
    ).pass,
    false
  )
  assert.equal(
    scoreUseCase(
      stream(
        ...call(
          '1',
          false,
          'mcp__microlink__microlink_create_checkout_session'
        ),
        done
      )
    ).pass,
    false
  )
  assert.equal(
    scoreUseCase(
      stream(
        ...call('1', false, 'mcp__microlink__microlink_get_checkout_session'),
        done
      )
    ).pass,
    false
  )
  const dataTools = registeredTools().filter(
    name => name !== 'microlink_docs' && !ACCOUNT_TOOLS.includes(name)
  )
  assert.equal(
    scoreUseCase(
      stream(...call('1', false, 'mcp__microlink__microlink_docs'), done)
    ).pass,
    false
  )
  for (const name of dataTools) {
    assert.equal(
      scoreUseCase(stream(...call('1', false, `mcp__microlink__${name}`), done))
        .pass,
      true,
      name
    )
  }
  assert.equal(
    scoreUseCase(
      stream(...call('1', false), {
        type: 'result',
        subtype: 'error_during_execution',
        result: 'x',
        errors: ['boom']
      })
    ).pass,
    false
  )
  assert.equal(
    scoreUseCase(
      stream(...call('1', false), {
        type: 'result',
        subtype: 'success',
        is_error: true
      })
    ).error,
    'claude reported an error'
  )
  assert.equal(
    scoreUseCase(
      stream(
        ...call('1', false),
        { type: 'result', subtype: 'success', result: 'ok', is_error: false },
        { type: 'result', subtype: 'success', result: 'boom', is_error: true },
        { type: 'system', subtype: 'done' }
      )
    ).error,
    'claude reported an error: boom'
  )
})

test('account tools lists every login, plans, and checkout tool the server registers', () => {
  const names = registeredTools()
    .filter(name =>
      /login|checkout|list_plans|register|account|logout/.test(name)
    )
    .sort()
  assert.deepEqual([...ACCOUNT_TOOLS].sort(), names)
})

const [FIRST_PROMPT, SECOND_PROMPT] = USE_CASES.map(({ text }) => text)

const STUB = `#!/usr/bin/env node
import { spawn } from 'node:child_process'
import {
  appendFileSync,
  existsSync,
  linkSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'

const prompt = process.argv.at(-1)
const mcpPath = process.argv[process.argv.indexOf('--mcp-config') + 1]
appendFileSync(
  process.env.CLAUDE_STUB_LOG,
  JSON.stringify({
    argv: process.argv,
    cwd: process.cwd(),
    mcp: JSON.parse(readFileSync(mcpPath, 'utf8')),
    mcpMode: statSync(mcpPath).mode & 0o777
  }) + '\\n'
)
let mode = process.env.CLAUDE_STUB_MODE
if (mode === 'abort') {
  if (prompt === ${JSON.stringify(FIRST_PROMPT)}) mode = 'sleep'
  else {
    const pidFile = process.env.CLAUDE_STUB_PID
    while (!existsSync(pidFile) || !statSync(pidFile).size) {
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    writeFileSync(path.join(process.cwd(), '..', '3'), '')
  }
}
if (mode === 'keep-first' && prompt === ${JSON.stringify(SECOND_PROMPT)}) {
  const out = process.env.EVAL_OUT
  const report = readdirSync(out).find(file => file.endsWith('.json'))
  linkSync(path.join(out, report), path.join(out, 'first.bak'))
}
if (mode === 'slow-first' && prompt === ${JSON.stringify(FIRST_PROMPT)}) {
  await new Promise(resolve => setTimeout(resolve, 500))
}
if (mode === 'crash-second') mode = prompt === ${JSON.stringify(
  SECOND_PROMPT
)} ? 'crash' : ''

if (mode === 'crash') {
  process.stderr.write('HEADMARKER' + 'x'.repeat(500) + 'stub claude crashed')
  process.exit(1)
} else if (mode === 'killed') {
  process.kill(process.pid, 'SIGKILL')
} else if (mode === 'sleep') {
  process.on('SIGTERM', () => {
    if (process.env.CLAUDE_STUB_EXITS_ON_TERM) process.exit(143)
  })
  process.on('SIGINT', () => {})
  process.on('SIGHUP', () => {})
  writeFileSync(process.env.CLAUDE_STUB_PID, String(process.pid))
  setInterval(() => {}, 1000)
} else {
  const failed = mode === 'fail'
  console.log(JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', id: '1', name: 'mcp__microlink__microlink_pdf' }] }
  }))
  console.log(JSON.stringify({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: '1', is_error: failed, content: '' }] }
  }))
  const subtype =
    mode === 'turn-limit' || mode === 'turn-limit-killed'
      ? 'error_max_turns'
      : 'success'
  const isError =
    mode === 'api-error' ||
    mode === 'turn-limit' ||
    mode === 'turn-limit-killed'
  console.log(JSON.stringify({ type: 'result', subtype, result: 'done', is_error: isError }))
  if (mode === 'result-then-hang') setInterval(() => {}, 1000)
  if (mode === 'result-then-crash') process.exitCode = 1
  if (mode === 'turn-limit') process.exitCode = 1
  if (mode === 'turn-limit-killed') process.kill(process.pid, 'SIGKILL')
  if (mode === 'api-error') process.exitCode = 1
  if (mode === 'orphan') {
    const orphan = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
      stdio: 'inherit',
      detached: true
    })
    orphan.unref()
    writeFileSync(process.env.CLAUDE_STUB_PID, String(orphan.pid))
  }
}
`

const fixture = t => {
  const root = mkdtempSync(path.join(tmpdir(), 'use-cases-run-'))
  const bin = path.join(root, 'bin')
  const log = path.join(root, 'claude.log')
  const out = path.join(root, 'out')
  mkdirSync(bin)
  writeFileSync(path.join(bin, 'claude'), STUB, { mode: 0o755 })
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith('EVAL_') || key.startsWith('CLAUDE_STUB_')) {
      delete env[key]
    }
  }
  return {
    log,
    out,
    env: {
      ...env,
      PATH: `${bin}${path.delimiter}${env.PATH}`,
      EVAL_CASE: '1,2',
      EVAL_OUT: out,
      EVAL_CONCURRENCY: '1',
      CLAUDE_STUB_LOG: log,
      CLAUDE_STUB_PID: path.join(root, 'claude.pid')
    }
  }
}

const isAlive = pid => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

const waitFor = async (condition, message) => {
  const deadline = Date.now() + 5000
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(message)
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

const exitStatus = (child, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`runner did not exit after ${signal}`))
    }, 5000)
    child.on('close', code => {
      clearTimeout(timer)
      resolve(code)
    })
    child.kill(signal)
  })

const sessions = log =>
  existsSync(log)
    ? readFileSync(log, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
    : []

const assertGone = pid =>
  waitFor(() => !isAlive(pid), `process ${pid} is still running`)

const reportPath = ({ stdout }) => stdout.match(/report: (.+)$/m)[1]

const readReport = file => JSON.parse(readFileSync(file, 'utf8'))

const runEval = (t, overrides = {}) => {
  const { env, log, out } = fixture(t)
  const result = spawnSync(process.execPath, [RUN], {
    encoding: 'utf8',
    timeout: 15000,
    env: { ...env, ...overrides }
  })
  return { ...result, log, out }
}

test('the runner scores stubbed Claude Code sessions and writes a report', t => {
  const passed = runEval(t, { MICROLINK_API_KEY: 'ml_test_key' })
  assert.equal(passed.status, 0, passed.stderr)
  assert.match(passed.stdout, /2\/2 passed/)
  const log = sessions(passed.log)
  assert.equal(log.length, 2)
  assert.deepEqual(
    log.map(entry => entry.argv.at(-1)).sort(),
    [FIRST_PROMPT, SECOND_PROMPT].sort()
  )
  assert.equal(log[0].mcpMode, 0o600)
  const passedReport = reportPath(passed)
  assert.equal(statSync(passedReport).mode & 0o777, 0o600)
  assert.equal(statSync(passed.out).mode & 0o777, 0o700)
  assert.deepEqual(
    readReport(passedReport).results.map(({ number }) => number),
    [1, 2]
  )

  const slowFirst = runEval(t, {
    CLAUDE_STUB_MODE: 'slow-first',
    EVAL_CONCURRENCY: '2'
  })
  assert.match(slowFirst.stdout, /PASS 2\nPASS 1\n/)
  assert.deepEqual(
    readReport(reportPath(slowFirst)).results.map(({ number }) => number),
    [1, 2]
  )

  const badOut = runEval(t, { EVAL_OUT: passed.log })
  assert.equal(badOut.status, 2, badOut.stderr)
  assert.equal(existsSync(badOut.log), false)

  const customModel = runEval(t, { EVAL_MODEL: 'custom-model', EVAL_CASE: '1' })
  assert.equal(customModel.status, 0, customModel.stderr)
  const [customLog] = sessions(customModel.log)
  assert.equal(
    customLog.argv[customLog.argv.indexOf('--model') + 1],
    'custom-model'
  )
  const argv = log[0].argv.slice(2)
  const valueOf = flag => argv[argv.indexOf(flag) + 1]
  assert.deepEqual(argv, [
    '-p',
    '--model',
    'claude-sonnet-5-5',
    '--output-format',
    'stream-json',
    '--verbose',
    '--mcp-config',
    valueOf('--mcp-config'),
    '--max-turns',
    '20',
    '--disallowedTools',
    ACCOUNT_TOOLS.map(name => `mcp__microlink__${name}`).join(','),
    '--setting-sources',
    'project',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--strict-mcp-config',
    '--allowedTools',
    'mcp__microlink__*',
    '--settings',
    isolationFlags().at(-1),
    '--',
    argv.at(-1)
  ])
  assert.equal(
    log[0].mcp.mcpServers.microlink.env.MICROLINK_API_KEY,
    'ml_test_key'
  )
  assert.equal(
    log[0].mcp.mcpServers.microlink.env.XDG_CONFIG_HOME,
    path.dirname(log[0].argv[log[0].argv.indexOf('--mcp-config') + 1])
  )
  assert.equal(log[0].mcp.mcpServers.microlink.command, process.execPath)
  assert.equal(
    log[0].mcp.mcpServers.microlink.args[0],
    fileURLToPath(new URL('../../mcp/src/index.js', import.meta.url))
  )
  assert.notEqual(log[0].cwd, log[1].cwd)

  const noKey = runEval(t, { MICROLINK_API_KEY: '', EVAL_CASE: '1' })
  assert.equal(noKey.status, 0, noKey.stderr)
  const [noKeyLog] = sessions(noKey.log)
  assert.deepEqual(noKeyLog.mcp.mcpServers.microlink.env, {})

  const failed = runEval(t, { CLAUDE_STUB_MODE: 'fail', EVAL_CASE: '1' })
  assert.equal(failed.status, 1, failed.stderr)
  assert.match(failed.stdout, /FAIL 1/)
  assert.match(failed.stdout, /0\/1 passed/)

  const unknown = runEval(t, { EVAL_CASE: 'typo' })
  assert.equal(unknown.status, 2)
  assert.match(unknown.stderr, /matches no use case/)

  const badConcurrency = runEval(t, { EVAL_CONCURRENCY: '0' })
  assert.equal(badConcurrency.status, 2)
  assert.match(badConcurrency.stderr, /EVAL_CONCURRENCY/)

  const badTimeout = runEval(t, { EVAL_TIMEOUT_MS: '0' })
  assert.equal(badTimeout.status, 2)
  assert.match(badTimeout.stderr, /EVAL_TIMEOUT_MS/)

  const defaultOut = runEval(t, { EVAL_OUT: '', EVAL_CASE: '1' })
  assert.equal(defaultOut.status, 0, defaultOut.stderr)
  const defaultReport = reportPath(defaultOut)
  const defaultDir = path.dirname(defaultReport)
  t.after(() => rmSync(defaultDir, { recursive: true, force: true }))
  assert.match(path.basename(defaultDir), /^microlink-use-cases-report-/)
  assert.equal(statSync(defaultDir).mode & 0o777, 0o700)
  assert.match(path.basename(defaultReport), /^\d+-\d+\.json$/)

  const nextDefault = runEval(t, { EVAL_OUT: '', EVAL_CASE: '1' })
  const nextDir = path.dirname(reportPath(nextDefault))
  t.after(() => rmSync(nextDir, { recursive: true, force: true }))
  assert.notEqual(nextDir, defaultDir)

  const kept = runEval(t, { CLAUDE_STUB_MODE: 'keep-first' })
  assert.equal(kept.status, 0, kept.stderr)
  assert.equal(readReport(path.join(kept.out, 'first.bak')).results.length, 1)
  assert.equal(readReport(reportPath(kept)).results.length, 2)

  const hung = runEval(t, {
    CLAUDE_STUB_MODE: 'result-then-hang',
    EVAL_CASE: '1',
    EVAL_TIMEOUT_MS: '1000'
  })
  assert.equal(hung.status, 1, hung.stderr)
  assert.equal(
    readReport(reportPath(hung)).results[0].error,
    'timed out after 1000 ms'
  )

  const crashed = runEval(t, { CLAUDE_STUB_MODE: 'crash', EVAL_CASE: '1' })
  assert.equal(crashed.status, 2, crashed.stderr)
  assert.match(crashed.stderr, /claude exited 1: /)
  assert.match(crashed.stderr, /stub claude crashed/)
  assert.doesNotMatch(crashed.stderr, /HEADMARKER/)

  const killed = runEval(t, { CLAUDE_STUB_MODE: 'killed', EVAL_CASE: '1' })
  assert.equal(killed.status, 2, killed.stderr)
  assert.match(killed.stderr, /claude exited SIGKILL/)

  const turnLimitKilled = runEval(t, {
    CLAUDE_STUB_MODE: 'turn-limit-killed',
    EVAL_CASE: '1'
  })
  assert.equal(turnLimitKilled.status, 2, turnLimitKilled.stderr)
  assert.match(turnLimitKilled.stderr, /claude exited SIGKILL/)

  const half = runEval(t, { CLAUDE_STUB_MODE: 'crash-second' })
  assert.equal(half.status, 2, half.stderr)
  const saved = half.stdout.match(/saving each result to (.+)$/m)[1]
  assert.deepEqual(
    readReport(saved).results.map(({ number }) => number),
    [1]
  )

  const atTurnLimit = scoreUseCase(
    stream(...call('1', false), { type: 'result', subtype: 'error_max_turns' })
  )
  assert.equal(atTurnLimit.pass, true)

  const crashedLate = runEval(t, {
    CLAUDE_STUB_MODE: 'result-then-crash',
    EVAL_CASE: '1'
  })
  assert.equal(crashedLate.status, 2, crashedLate.stdout)
  assert.match(crashedLate.stderr, /claude exited 1/)

  const turnLimit = runEval(t, {
    CLAUDE_STUB_MODE: 'turn-limit',
    EVAL_CASE: '1'
  })
  assert.equal(turnLimit.status, 0, turnLimit.stderr)

  const apiError = runEval(t, { CLAUDE_STUB_MODE: 'api-error' })
  assert.equal(apiError.status, 1, apiError.stderr)
  assert.match(apiError.stdout, /0\/2 passed/)
  assert.equal(
    readReport(reportPath(apiError)).results[0].error,
    'claude reported an error: done'
  )

  const orphaned = fixture(t)
  const released = spawnSync(process.execPath, [RUN], {
    encoding: 'utf8',
    timeout: 15000,
    env: {
      ...orphaned.env,
      CLAUDE_STUB_MODE: 'orphan',
      EVAL_CASE: '1',
      EVAL_TIMEOUT_MS: '3000'
    }
  })
  process.kill(Number(readFileSync(orphaned.env.CLAUDE_STUB_PID, 'utf8')))
  assert.equal(released.status, 0, released.stdout)

  const missingClaude = runEval(t, {
    PATH: path.dirname(passed.log),
    EVAL_CASE: '1'
  })
  assert.equal(missingClaude.status, 2)
  assert.match(missingClaude.stderr, /could not start `claude`/)

  const started = Date.now()
  const timedOut = runEval(t, {
    CLAUDE_STUB_MODE: 'sleep',
    EVAL_CASE: '1',
    EVAL_TIMEOUT_MS: '1000'
  })
  assert.equal(timedOut.status, 1, timedOut.stderr)
  assert.match(timedOut.stdout, /FAIL 1/)
  const elapsed = Date.now() - started
  assert.ok(elapsed >= 6000 && elapsed < 11000, `killed after ${elapsed} ms`)

  const exitsOnTerm = runEval(t, {
    CLAUDE_STUB_MODE: 'sleep',
    CLAUDE_STUB_EXITS_ON_TERM: '1',
    EVAL_CASE: '1',
    EVAL_TIMEOUT_MS: '1000'
  })
  assert.equal(exitsOnTerm.status, 1, exitsOnTerm.stderr)
  const timeoutReport = reportPath(exitsOnTerm)
  assert.equal(
    readReport(timeoutReport).results[0].error,
    'timed out after 1000 ms'
  )
})

test('a run that aborts kills the sessions still open and exits 2', async t => {
  const { env } = fixture(t)
  const aborted = spawnSync(process.execPath, [RUN], {
    encoding: 'utf8',
    timeout: 15000,
    env: {
      ...env,
      EVAL_CASE: '1,2,3',
      EVAL_CONCURRENCY: '2',
      CLAUDE_STUB_MODE: 'abort'
    }
  })
  assert.equal(aborted.status, 2, aborted.stderr)
  assert.match(aborted.stderr, /EEXIST/)
  const pid =
    existsSync(env.CLAUDE_STUB_PID) &&
    Number(readFileSync(env.CLAUDE_STUB_PID, 'utf8'))
  assert.ok(pid)
  await assertGone(pid)
})

test('the evals README names every use-case variable and its default', () => {
  const readme = readFileSync(
    new URL('../evals/README.md', import.meta.url),
    'utf8'
  )
  for (const row of [
    '| `EVAL_CASE` | all | comma-separated positions in the list, from 1. An unknown number stops the run |',
    '| `EVAL_MODEL` | `claude-sonnet-5-5` | model Claude Code runs |',
    '| `EVAL_CONCURRENCY` | `4` | parallel `claude` processes |',
    '| `EVAL_TIMEOUT_MS` | `240000` | milliseconds before a `claude` process is killed |',
    '| `EVAL_OUT` | a new private `$TMPDIR/microlink-use-cases-report-*` | report folder |'
  ]) {
    assert.equal(readme.includes(row), true, row)
  }
  const runner = readFileSync(
    new URL('../evals/use-cases-run.js', import.meta.url),
    'utf8'
  )
  assert.match(runner, /const RUN_TIMEOUT_MS = 4 \* 60 \* 1000/)
})

test('package.json runs the use-case eval from evals/use-cases-run.js', () => {
  const pkg = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  )
  assert.equal(pkg.scripts['eval:use-cases'], 'node evals/use-cases-run.js')
})

test(
  'the default EVAL_CONCURRENCY starts four sleeping Claude Code children',
  { timeout: 20000 },
  async t => {
    const { env, log } = fixture(t)
    const child = spawn(process.execPath, [RUN], {
      env: {
        ...env,
        EVAL_CASE: '1,2,3,4,5',
        EVAL_CONCURRENCY: '',
        CLAUDE_STUB_MODE: 'sleep'
      }
    })
    t.after(() => child.kill('SIGKILL'))
    await waitFor(
      () => sessions(log).length >= 4,
      'fourth sleeping stub did not start'
    )
    await new Promise(resolve => setTimeout(resolve, 200))
    assert.equal(sessions(log).length, 4)
    assert.equal(await exitStatus(child, 'SIGTERM'), 2)
  }
)

test(
  'EVAL_CONCURRENCY 2 starts both sleeping Claude Code children',
  { timeout: 20000 },
  async t => {
    const { env, log } = fixture(t)
    const child = spawn(process.execPath, [RUN], {
      env: {
        ...env,
        EVAL_CONCURRENCY: '2',
        CLAUDE_STUB_MODE: 'sleep'
      }
    })
    t.after(() => child.kill('SIGKILL'))
    await waitFor(
      () => sessions(log).length >= 2,
      'second sleeping stub did not start'
    )
    assert.equal(await exitStatus(child, 'SIGTERM'), 2)
  }
)

test(
  'SIGINT, SIGTERM and SIGHUP kill a sleeping Claude Code child and exit 2',
  { timeout: 20000 },
  async t => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      const { env, log } = fixture(t)
      const child = spawn(process.execPath, [RUN], {
        env: {
          ...env,
          EVAL_CASE: '1',
          CLAUDE_STUB_MODE: 'sleep'
        }
      })
      t.after(() => child.kill('SIGKILL'))
      await waitFor(
        () =>
          existsSync(env.CLAUDE_STUB_PID) &&
          readFileSync(env.CLAUDE_STUB_PID, 'utf8'),
        'sleeping stub did not start'
      )
      const stubPid = Number(readFileSync(env.CLAUDE_STUB_PID, 'utf8'))
      const [{ cwd }] = sessions(log)
      assert.equal(await exitStatus(child, signal), 2)
      await assertGone(stubPid)
      assert.equal(existsSync(cwd), false)
    }
  }
)
