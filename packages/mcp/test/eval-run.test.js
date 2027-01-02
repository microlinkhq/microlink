import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { tempDir } from '../../../test/temp-dir.mjs'
import { shellQuote } from '../evals/shell.js'
import { isolationFlags, killAfter, pool } from '../evals/run.js'
import { traceStep } from '../evals/trace.js'

const MCP = fileURLToPath(new URL('..', import.meta.url))
const REPO = fileURLToPath(new URL('../../..', import.meta.url))
const RUN = fileURLToPath(new URL('../evals/run.js', import.meta.url))
const DENY = fileURLToPath(
  new URL('../evals/deny-other-tools.js', import.meta.url)
)
const SAVED_KEY = 'ml_test_saved_key_0000'
const INVALID_KEY = 'ml_eval_invalid_key_0000'

const STUB = `#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const n = Number(readFileSync(process.env.CLAUDE_STUB_COUNTER, 'utf8'))
writeFileSync(process.env.CLAUDE_STUB_COUNTER, String(n + 1))
const mcpPath = path.join(process.cwd(), '..', 'mcp.json')
const configPath = path.join(process.cwd(), '..', 'config', 'microlink', 'config.json')
const mcp = JSON.parse(readFileSync(mcpPath, 'utf8'))
let previousAlive = null
if (n > 0 && existsSync(process.env.CLAUDE_STUB_LOG)) {
  const first = JSON.parse(readFileSync(process.env.CLAUDE_STUB_LOG, 'utf8').trim().split('\\n')[0])
  previousAlive = existsSync(first.cwd)
}
let config = null
let configMode = null
try {
  config = readFileSync(configPath, 'utf8')
  configMode = statSync(configPath).mode & 0o777
} catch {}
appendFileSync(
  process.env.CLAUDE_STUB_LOG,
  JSON.stringify({
    n,
    pid: process.pid,
    previousAlive,
    cwd: process.cwd(),
    argv: process.argv,
    mcp,
    config,
    configMode,
    mcpMode: statSync(mcpPath).mode & 0o777,
    configDirMode:
      statSync(path.join(process.cwd(), '..', 'config', 'microlink')).mode &
      0o777,
    workMode: statSync(process.cwd()).mode & 0o777
  }) + '\\n'
)
const mode = process.env.CLAUDE_STUB_MODE
const tool = (name, input, content) => {
  console.log(
    JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', id: '1', name, input }] }
    })
  )
  if (content) {
    console.log(
      JSON.stringify({
        type: 'user',
        message: { content: [{ type: 'tool_result', tool_use_id: '1', content }] }
      })
    )
  }
  console.log(
    JSON.stringify({ type: 'result', subtype: 'success', result: 'done' })
  )
}
if (mode === 'sleep') setInterval(() => {}, 1000)
else if (mode === 'stderr') process.stderr.write('A'.repeat(1000) + 'TAILMARKER')
else if (mode === 'boom') {
  console.log(
    JSON.stringify({
      type: 'result',
      subtype: 'error_during_execution',
      errors: ['boom']
    })
  )
} else if (mode === 'pass-screenshot') {
  tool('mcp__microlink__microlink_screenshot', { url: 'https://example.com' })
} else if (mode === 'alternate') {
  tool(
    n % 2 === 0
      ? 'mcp__microlink__microlink_screenshot'
      : 'mcp__microlink__microlink_metadata',
    { url: 'https://example.com' }
  )
} else if (mode === 'served-fetch') {
  const url = 'https://www.hsnstore.com/marcas/sport-series/evowhey-protein-2kg-chocolate'
  console.log(
    JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', id: '1', name: 'WebFetch', input: { url } }] }
    })
  )
  console.log(
    JSON.stringify({
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: '1', content: 'Evowhey 52,99 €' }] }
    })
  )
  console.log(
    JSON.stringify({ type: 'result', subtype: 'success', result: 'It costs 52,99 €.' })
  )
} else if (mode === 'by-index') {
  const names = [
    'mcp__microlink__microlink_search',
    'mcp__microlink__microlink_login',
    'mcp__microlink__microlink_screenshot',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_x',
    'mcp__microlink__microlink_youtube',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_search',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_seo',
    'mcp__microlink__microlink_sitemap',
    'mcp__microlink__microlink_sitemap',
    'mcp__microlink__microlink_crawl',
    'mcp__microlink__microlink_crawl',
    'mcp__microlink__microlink_crawl',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_extract',
    'mcp__microlink__microlink_function',
    'mcp__microlink__microlink_screenshot',
    'mcp__microlink__microlink_screenshot',
    'mcp__microlink__microlink_screenshot'
  ]
  const listOfLinks = JSON.stringify({ total: 73, source: 'links' })
  tool(
    names[n],
    n === 0 ? { query: 'michael jackson', type: 'images' } : {},
    n === 15 ? listOfLinks : undefined
  )
}
`

function fixture (t) {
  const root = tempDir('eval-run-')
  const bin = path.join(root, 'bin')
  const log = path.join(root, 'claude.log')
  const counter = path.join(root, 'counter')
  const out = path.join(root, 'out')
  const xdg = path.join(root, 'xdg')
  mkdirSync(bin)
  mkdirSync(xdg)
  writeFileSync(path.join(bin, 'claude'), STUB, { mode: 0o755 })
  writeFileSync(counter, '0')
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith('EVAL_') || key.startsWith('CLAUDE_STUB_')) {
      delete env[key]
    }
  }
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return {
    log,
    out,
    env: {
      ...env,
      PATH: `${bin}${path.delimiter}${env.PATH}`,
      XDG_CONFIG_HOME: xdg,
      MICROLINK_API_KEY: '',
      EVAL_RUNS: '1',
      EVAL_CONCURRENCY: '1',
      EVAL_OUT: out,
      CLAUDE_STUB_LOG: log,
      CLAUDE_STUB_COUNTER: counter
    }
  }
}

function runEval (t, overrides) {
  const { env, log, out } = fixture(t)
  const result = spawnSync(process.execPath, [RUN], {
    cwd: MCP,
    encoding: 'utf8',
    timeout: 15000,
    env: { ...env, ...overrides }
  })
  return { result, log, out }
}

function records (log) {
  return readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line))
}

function reportOf (result) {
  const line = result.stdout
    .split('\n')
    .find(item => item.startsWith('report: '))
  assert.ok(line, result.stdout + result.stderr)
  return JSON.parse(readFileSync(line.slice('report: '.length), 'utf8'))
}

function promptOf (record) {
  return record.argv[record.argv.indexOf('-p') + 1]
}

function resolvedKey (record) {
  const dir = tempDir('eval-key-')
  try {
    if (record.config) {
      mkdirSync(path.join(dir, 'microlink'), { recursive: true })
      writeFileSync(path.join(dir, 'microlink', 'config.json'), record.config)
    }
    const run = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { resolveApiKey } from './packages/mcp/src/microlink-client.js'; process.stdout.write(JSON.stringify(resolveApiKey() ?? null))"
      ],
      {
        cwd: REPO,
        encoding: 'utf8',
        env: {
          ...process.env,
          XDG_CONFIG_HOME: dir,
          MICROLINK_API_KEY:
            record.mcp.mcpServers.microlink.env.MICROLINK_API_KEY
        }
      }
    )
    assert.equal(run.status, 0, run.stderr)
    return JSON.parse(run.stdout)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('pool keeps job order and the concurrency cap', async () => {
  let active = 0
  let max = 0
  const jobs = [0, 1, 2, 3].map(index => async () => {
    active++
    max = Math.max(max, active)
    await new Promise(resolve => setTimeout(resolve, 30))
    active--
    return index
  })

  assert.deepEqual(await pool(jobs, 2), [0, 1, 2, 3])
  assert.equal(max, 2)
})

test('killAfter signals TERM then KILL, and cancel leaves the process running', async () => {
  const sleeper = () =>
    spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'])
  const child = sleeper()
  const signals = []
  const kill = child.kill.bind(child)
  child.kill = signal => {
    signals.push(signal)
    return kill(signal)
  }
  let timedOut = false
  killAfter(child, 30, 30, () => {
    timedOut = true
  })
  await new Promise(resolve => child.on('close', resolve))
  await new Promise(resolve => setTimeout(resolve, 80))
  assert.equal(timedOut, true)
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL'])

  const noCallback = sleeper()
  killAfter(noCallback, 30, 30)
  await new Promise(resolve => noCallback.on('close', resolve))

  const spared = sleeper()
  let sparedTimedOut = false
  const stop = killAfter(spared, 40, 40, () => {
    sparedTimedOut = true
  })
  stop()
  await new Promise(resolve => setTimeout(resolve, 80))
  assert.equal(sparedTimedOut, false)
  assert.equal(spared.exitCode, null)
  spared.kill('SIGKILL')
  await new Promise(resolve => spared.on('close', resolve))
})

test('a saved-key case without a key exits 2 before claude starts', t => {
  const { result, log } = runEval(t, {
    EVAL_CASE: 'screenshot-uses-screenshot'
  })

  assert.equal(result.status, 2)
  assert.match(result.stderr, /No API key/)
  assert.equal(existsSync(log), false)
})

test('a config file key wins over MICROLINK_API_KEY', t => {
  const fileKey = 'ml_test_file_key_00000'
  const { env, log } = fixture(t)
  mkdirSync(path.join(env.XDG_CONFIG_HOME, 'microlink'), { recursive: true })
  writeFileSync(
    path.join(env.XDG_CONFIG_HOME, 'microlink', 'config.json'),
    JSON.stringify({ apiKey: fileKey })
  )
  const result = spawnSync(process.execPath, [RUN], {
    cwd: MCP,
    encoding: 'utf8',
    timeout: 15000,
    env: {
      ...env,
      MICROLINK_API_KEY: SAVED_KEY,
      EVAL_CASE: 'screenshot-uses-screenshot',
      CLAUDE_STUB_MODE: 'pass-screenshot'
    }
  })

  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.equal(JSON.parse(records(log)[0].config).apiKey, fileKey)
})

test('a missing claude binary exits 2 before a run is scored', t => {
  const { env, log } = fixture(t)
  const empty = path.join(path.dirname(log), 'empty-bin')
  mkdirSync(empty)
  const result = spawnSync(process.execPath, [RUN], {
    cwd: MCP,
    encoding: 'utf8',
    timeout: 15000,
    env: {
      ...env,
      EVAL_CASE: 'screenshot-uses-screenshot',
      MICROLINK_API_KEY: SAVED_KEY,
      PATH: empty
    }
  })

  assert.equal(result.status, 2)
  assert.match(result.stderr, /could not start `claude`/)
  assert.equal(existsSync(log), false)
})

test('a symlink to the runner still runs the eval', t => {
  const { env, log } = fixture(t)
  const link = path.join(path.dirname(log), 'run.js')
  symlinkSync(RUN, link)
  const result = spawnSync(process.execPath, [link], {
    cwd: MCP,
    encoding: 'utf8',
    timeout: 15000,
    env: { ...env, EVAL_RUNS: '1.5' }
  })

  assert.equal(result.status, 2, result.stdout + result.stderr)
  assert.match(result.stderr, /whole number/)
  assert.equal(existsSync(log), false)
})

test('importing the runner does not start an eval', t => {
  const { env } = fixture(t)
  const result = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `await import(${JSON.stringify(RUN)})`],
    { cwd: MCP, encoding: 'utf8', timeout: 5000, env }
  )

  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr, '')
})

test('a bad eval variable exits 2 before claude starts', t => {
  for (const [name, value, message] of [
    ['EVAL_RUNS', '1.5', /whole number/],
    ['EVAL_CONCURRENCY', '0', /above 0/],
    ['EVAL_THRESHOLD', '1.5', /at most 1/],
    ['EVAL_CASE', 'typo', /matches no case/]
  ]) {
    const { result, log } = runEval(t, {
      EVAL_CASE: 'eauth-starts-dashboard-login',
      [name]: value
    })
    assert.equal(result.status, 2, name)
    assert.match(result.stderr, message, name)
    assert.equal(existsSync(log), false, name)
  }
})

test('a rate limit case starts the server behind the faked API, with no key', t => {
  const { log } = runEval(t, {
    EVAL_CASE: 'concurrency-limit-never-signs-in-unasked',
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'by-index'
  })
  const [{ mcp, config }] = records(log)
  const { args, env } = mcp.mcpServers.microlink

  assert.equal(args[0], '--import')
  assert.match(args[1], /fake-rate-limit\.js$/)
  assert.equal(env.EVAL_RATE_LIMIT_CODE, 'ECONCURRENCY')
  assert.equal(env.MICROLINK_API_KEY, '')
  assert.equal(config, null)
})

test('the crawl cases start the server behind the faked crawl, with no key', t => {
  for (const id of ['many-pages-use-one-crawl', 'linked-pages-use-depth']) {
    const { log } = runEval(t, {
      EVAL_CASE: id,
      MICROLINK_API_KEY: SAVED_KEY,
      CLAUDE_STUB_MODE: 'by-index'
    })
    const [{ mcp, config }] = records(log)
    const { args, env } = mcp.mcpServers.microlink

    assert.equal(args[0], '--import', id)
    assert.match(args[1], /fake-crawl\.js$/)
    assert.equal(env.EVAL_RATE_LIMIT_CODE, undefined)
    assert.equal(env.MICROLINK_API_KEY, '')
    assert.equal(config, null)
  }
})

test('the crawl case with a saved key starts the server behind the faked crawl too', t => {
  const { log } = runEval(t, {
    EVAL_CASE: 'crawl-kept-for-days-uses-ttl',
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'by-index'
  })
  const [{ mcp, config }] = records(log)
  const { args } = mcp.mcpServers.microlink
  assert.equal(args[0], '--import')
  assert.match(args[1], /fake-crawl\.js$/)
  assert.equal(JSON.parse(config).apiKey, SAVED_KEY)
})

test('only the case of linked pages fakes a site with no sitemap', t => {
  const withoutSitemapOf = id => {
    const { log } = runEval(t, {
      EVAL_CASE: id,
      CLAUDE_STUB_MODE: 'by-index'
    })
    const [{ mcp }] = records(log)
    return mcp.mcpServers.microlink.env.EVAL_WITHOUT_SITEMAP
  }
  assert.equal(withoutSitemapOf('linked-pages-use-depth'), 'true')
  assert.equal(withoutSitemapOf('many-pages-use-one-crawl'), undefined)
})

test('a passing screenshot run exits 0 and the sandbox keeps the saved key off the env', t => {
  const { result, log } = runEval(t, {
    EVAL_CASE: 'screenshot-uses-screenshot',
    EVAL_THRESHOLD: '1',
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'pass-screenshot'
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.match(result.stdout, /^PASS {2}1\/1 {2}screenshot-uses-screenshot$/m)
  const [record] = records(log)

  assert.equal(record.configMode, 0o600)
  assert.equal(record.mcpMode, 0o600)
  assert.equal(record.configDirMode, 0o700)
  assert.equal(record.workMode, 0o700)
  assert.equal(JSON.parse(record.config).apiKey, SAVED_KEY)
  assert.equal(record.mcp.mcpServers.microlink.env.MICROLINK_API_KEY, '')
  assert.equal(record.mcp.mcpServers.microlink.command, process.execPath)
  assert.ok(
    record.mcp.mcpServers.microlink.args[0].endsWith(
      `${path.sep}src${path.sep}index.js`
    )
  )
  assert.equal(resolvedKey(record), SAVED_KEY)
  assert.equal(promptOf(record), 'take a screenshot of https://example.com')
  const flag = name => record.argv[record.argv.indexOf(name) + 1]
  const command = JSON.parse(flag('--settings')).hooks.PreToolUse[0].hooks[0]
    .command
  assert.equal(command, `${shellQuote(process.execPath)} ${shellQuote(DENY)}`)
  for (const [name, value] of [
    ['--output-format', 'stream-json'],
    ['--max-turns', '8'],
    ['--setting-sources', 'project'],
    ['--allowedTools', 'mcp__microlink__*']
  ]) {
    assert.equal(flag(name), value, name)
  }
  for (const name of [
    '--verbose',
    '--mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--strict-mcp-config',
    '--settings'
  ]) {
    assert.ok(record.argv.includes(name), name)
  }
  const stem = path.basename(
    result.stdout
      .split('\n')
      .find(item => item.startsWith('report: '))
      .slice('report: '.length),
    '.json'
  )
  assert.equal(stem.includes(':'), false)
  assert.equal(stem.includes('.'), false)
  assert.equal(reportOf(result).report[0].ok, true)
  const reportFile = result.stdout
    .split('\n')
    .find(item => item.startsWith('report: '))
    .slice('report: '.length)
  assert.equal(statSync(reportFile).mode & 0o777, 0o600)
})

test('runs stay with the case that started them, and an invalid key never reads the saved one', t => {
  const { result, log } = runEval(t, {
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'by-index'
  })
  assert.equal(result.status, 1, result.stdout + result.stderr)
  const rows = records(log)
  const report = reportOf(result)

  assert.deepEqual(
    report.report.map(item => item.id),
    [
      'image-search-uses-microlink',
      'eauth-starts-dashboard-login',
      'screenshot-uses-screenshot',
      'protected-page-uses-microlink',
      'blocked-fetch-recovers-with-microlink',
      'latest-tweets-use-x',
      'video-summary-uses-transcript',
      'list-of-items-uses-nested-rules',
      'listed-values-use-enum',
      'search-filters-use-dates-and-domains',
      'repeated-images-use-dedupe',
      'own-format-uses-a-type-function',
      'page-fields-come-in-one-call',
      'site-audit-reads-every-page',
      'site-pages-use-sitemap',
      'site-without-sitemap-says-so',
      'many-pages-use-one-crawl',
      'linked-pages-use-depth',
      'crawl-kept-for-days-uses-ttl',
      'phone-numbers-use-phones',
      'background-data-uses-network',
      'function-runs-without-sign-in',
      'spent-quota-with-a-key-signs-in',
      'spent-quota-never-signs-in-unasked',
      'concurrency-limit-never-signs-in-unasked'
    ]
  )
  assert.deepEqual(
    report.report.map(item => item.total),
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
  )
  assert.deepEqual(
    report.report.map(item => item.ok),
    [
      true,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false
    ]
  )
  assert.match(result.stdout, /^PASS {2}1\/1 {2}image-search-uses-microlink$/m)
  assert.match(result.stdout, /^FAIL {2}0\/1 {2}eauth-starts-dashboard-login$/m)
  assert.match(result.stdout, /^PASS {2}1\/1 {2}screenshot-uses-screenshot$/m)
  assert.match(
    result.stdout,
    /^FAIL {2}0\/1 {2}protected-page-uses-microlink$/m
  )
  assert.match(
    result.stdout,
    /^FAIL {2}0\/1 {2}blocked-fetch-recovers-with-microlink$/m
  )
  assert.equal(report.report[4].runs[0].checks.fetchIsBlocked, false)
  assert.equal(rows[4].argv.includes('WebFetch'), true)
  assert.equal(rows[4].argv.includes('Agent'), true)
  assert.equal(rows[4].argv.includes('WebSearch'), false)
  assert.equal(rows[2].argv.includes('WebFetch'), false)
  assert.equal(rows[3].argv.includes('WebFetch'), true)
  assert.equal(rows[3].argv.includes('WebSearch'), true)
  assert.equal(rows[0].mcp.mcpServers.microlink.env.MICROLINK_API_KEY, '')
  assert.equal(JSON.parse(rows[0].config).apiKey, SAVED_KEY)
  assert.equal(rows[1].config, null)
  assert.equal(
    rows[1].mcp.mcpServers.microlink.env.MICROLINK_API_KEY,
    INVALID_KEY
  )
  assert.equal(resolvedKey(rows[0]), SAVED_KEY)
  assert.equal(resolvedKey(rows[1]), INVALID_KEY)
  assert.equal(promptOf(rows[0]), 'search images for "michael jackson"')
  assert.match(
    promptOf(rows[1]),
    /^search images for "michael jackson [0-9a-f]{8}"$/
  )
  assert.equal(promptOf(rows[2]), 'take a screenshot of https://example.com')
})

test('the pass rate uses EVAL_THRESHOLD, including the exact boundary', t => {
  const pass = runEval(t, {
    EVAL_CASE: 'screenshot-uses-screenshot',
    EVAL_RUNS: '2',
    EVAL_THRESHOLD: '0.5',
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'alternate'
  })
  const fail = runEval(t, {
    EVAL_CASE: 'screenshot-uses-screenshot',
    EVAL_RUNS: '2',
    EVAL_THRESHOLD: '0.51',
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'alternate'
  })

  assert.equal(pass.result.status, 0, pass.result.stdout + pass.result.stderr)
  assert.equal(reportOf(pass.result).report[0].passRate, 0.5)
  assert.equal(fail.result.status, 1, fail.result.stdout + fail.result.stderr)
  assert.equal(reportOf(fail.result).report[0].ok, false)
})

test('each EAUTH prompt carries its own nonce', t => {
  const { result, log } = runEval(t, {
    EVAL_CASE: 'eauth-starts-dashboard-login',
    EVAL_RUNS: '2',
    CLAUDE_STUB_MODE: 'empty'
  })
  const prompts = records(log).map(promptOf)

  assert.equal(result.status, 2)
  assert.equal(prompts.length, 2)
  assert.equal(records(log)[1].previousAlive, false)
  assert.notEqual(prompts[0], prompts[1])
  for (const prompt of prompts) {
    assert.match(prompt, /^search images for "michael jackson [0-9a-f]{8}"$/)
  }
})

test('a result claude does not finish is exit 2, and stderr keeps only the tail', t => {
  const boom = runEval(t, {
    EVAL_CASE: 'eauth-starts-dashboard-login',
    CLAUDE_STUB_MODE: 'boom'
  })
  const noisy = runEval(t, {
    EVAL_CASE: 'eauth-starts-dashboard-login',
    EVAL_RUNS: '2',
    CLAUDE_STUB_MODE: 'stderr'
  })
  const boomError = reportOf(boom.result).report[0].runs[0].error
  const noisyError = reportOf(noisy.result).report[0].runs[0].error
  const tail = noisyError.split('without a result: ')[1]

  assert.equal(boom.result.status, 2)
  assert.match(
    boom.result.stdout,
    /^ERROR 0\/0 {2}eauth-starts-dashboard-login {2}\(1 run did not finish or tested nothing\)$/m
  )
  assert.equal(boomError, 'claude reported error_during_execution: boom')
  assert.equal(noisy.result.status, 2)
  assert.match(
    noisy.result.stdout,
    /^ERROR 0\/0 {2}eauth-starts-dashboard-login {2}\(2 runs did not finish or tested nothing\)$/m
  )
  assert.equal(tail.endsWith('TAILMARKER'), true)
  assert.equal(tail.length, 400)
  assert.equal(noisyError.includes('A'.repeat(500)), false)
})

test(
  'SIGINT and SIGTERM exit 2 and delete the sandbox',
  { timeout: 20000 },
  async t => {
    for (const signal of ['SIGINT', 'SIGTERM']) {
      const { env, log } = fixture(t)
      const child = spawn(process.execPath, [RUN], {
        cwd: MCP,
        env: {
          ...env,
          EVAL_CASE: 'eauth-starts-dashboard-login',
          CLAUDE_STUB_MODE: 'sleep'
        }
      })
      let stdout = ''
      let stderr = ''
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', chunk => {
        stdout += chunk
      })
      child.stderr.on('data', chunk => {
        stderr += chunk
      })
      t.after(() => child.kill('SIGKILL'))
      const start = Date.now()
      while (!existsSync(log) || statSync(log).size === 0) {
        if (Date.now() - start > 5000) {
          throw new Error(
            `${signal}: claude stub did not start\n${stdout}\n${stderr}`
          )
        }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      const cwd = records(log)[0].cwd
      const pid = records(log)[0].pid
      t.after(() => {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {}
      })
      child.kill(signal)
      const code = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL')
          reject(new Error(`${signal} did not exit\n${stdout}\n${stderr}`))
        }, 5000)
        child.on('close', status => {
          clearTimeout(timer)
          resolve(status)
        })
      })

      assert.equal(code, 2, signal)
      assert.equal(existsSync(path.dirname(cwd)), false, signal)
      let dead = false
      const deadline = Date.now() + 2000
      while (Date.now() < deadline) {
        try {
          process.kill(pid, 0)
        } catch {
          dead = true
          break
        }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      assert.equal(dead, true, signal)
    }
  }
)

test('isolation pre-approves only Microlink, plus the tools a case lets compete', () => {
  const settingsOf = flags => JSON.parse(flags[flags.indexOf('--settings') + 1])
  const hookOf = flags => settingsOf(flags).hooks.PreToolUse[0].hooks[0].command

  const strict = isolationFlags()
  assert.deepEqual(
    strict.slice(
      strict.indexOf('--allowedTools') + 1,
      strict.indexOf('--settings')
    ),
    ['mcp__microlink__*']
  )
  assert.doesNotMatch(hookOf(strict), /WebFetch/)

  const competing = isolationFlags(['WebFetch', 'WebSearch'])
  assert.deepEqual(
    competing.slice(
      competing.indexOf('--allowedTools') + 1,
      competing.indexOf('--settings')
    ),
    ['mcp__microlink__*', 'WebFetch', 'WebSearch']
  )
  assert.match(
    hookOf(competing),
    /deny-other-tools\.js'? 'WebFetch' 'WebSearch'$/
  )
})

test('a run where the site served the page to WebFetch is reported as ERROR, not scored', t => {
  const { result } = runEval(t, {
    MICROLINK_API_KEY: SAVED_KEY,
    CLAUDE_STUB_MODE: 'served-fetch',
    EVAL_CASE: 'blocked-fetch-recovers-with-microlink',
    EVAL_RUNS: '1'
  })
  const [item] = reportOf(result).report

  assert.equal(result.status, 2, result.stdout + result.stderr)
  assert.match(
    result.stdout,
    /^ERROR 0\/0 {2}blocked-fetch-recovers-with-microlink {2}\(1 run did not finish or tested nothing\)$/m
  )
  assert.equal(item.errors, 1)
  assert.match(item.runs[0].error, /tested no blocked fetch/)
})

test('a report step keeps the tool, a capped input and result, and the error flag', () => {
  const long = 'x'.repeat(1000)
  const step = traceStep({
    tool: 'microlink_extract',
    input: { url: 'https://example.com', data: { price: { evaluate: long } } },
    result: long,
    isError: true
  })
  assert.equal(step.tool, 'microlink_extract')
  assert.equal(step.input.length, 400)
  assert.ok(step.input.startsWith('{"url":"https://example.com"'))
  assert.equal(step.result.length, 400)
  assert.equal(step.isError, true)
  assert.deepEqual(
    traceStep({ tool: 'ToolSearch', result: '', isError: false }),
    { tool: 'ToolSearch', input: '{}', result: '', isError: false }
  )
})
