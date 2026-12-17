import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync } from 'node:zlib'

import { rescore } from '../evals/rescore.js'
import { PACKED_LIMIT, REPORT_LIMIT, pack, unpack } from '../evals/transfer.js'

const TRANSFER = fileURLToPath(new URL('../evals/transfer.js', import.meta.url))

const reportWith = result => ({
  options: { threshold: 0.9 },
  summary: { pass: true },
  results: [{ case: 'hermes', model: 'm', pass: true, checks: [], ...result }]
})
const noise = bytes => randomBytes(bytes).toString('hex')
const packed = value =>
  brotliCompressSync(JSON.stringify(value)).toString('base64')
const EXACT_TRACE_CHARS = 194824
const EXACT_BODY_CHARS = 194818
const filled = (count, salt) => {
  let state = salt
  let text = ''
  while (text.length < count) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    text += state.toString(16).padStart(8, '0')
  }
  return text.slice(0, count)
}

test('a report crosses between jobs unchanged, as one line a job output accepts', () => {
  const report = reportWith({
    text: 'line\nEOF\n::set-output name=x::y é',
    trace: { events: [{ type: 'exec', name: 'npx', args: ['$(id)'] }] }
  })
  assert.match(pack(report), /^[A-Za-z0-9+/=]+$/)
  assert.deepEqual(unpack(pack(report)), report)
})

test('a report too big for a job output drops its traces, says so, and cannot be rescored', () => {
  const report = reportWith({
    text: 'Done.',
    trace: { events: [{ type: 'shell', command: noise(PACKED_LIMIT) }] }
  })
  const moved = unpack(pack(report))
  assert.equal(moved.tracesOmitted, true)
  assert.equal(moved.results[0].text, 'Done.')
  assert.equal('trace' in moved.results[0], false)
  assert.throws(() => rescore(moved), /without its traces/)
  assert.throws(
    () => pack(reportWith({ text: noise(PACKED_LIMIT) })),
    /over the \d+ a job output can carry/
  )
})

test('a report that fills the job output exactly keeps its traces', () => {
  const report = {
    options: { threshold: 0.9 },
    results: [
      {
        case: 'hermes',
        model: 'm',
        trace: {
          events: [{ type: 'shell', command: filled(EXACT_TRACE_CHARS, 1) }]
        }
      }
    ]
  }
  const carried = pack(report)
  assert.equal(carried.length, PACKED_LIMIT)
  assert.deepEqual(unpack(carried), report)
})

test('a report whose body fills the job output exactly travels without its traces', () => {
  const text = filled(EXACT_BODY_CHARS, 3)
  const report = {
    options: { threshold: 0.9 },
    results: [
      {
        case: 'hermes',
        model: 'm',
        text,
        trace: { events: [{ type: 'shell', command: 'extra' }] }
      }
    ]
  }
  const carried = pack(report)
  assert.equal(carried.length, PACKED_LIMIT)
  assert.deepEqual(unpack(carried), {
    options: report.options,
    tracesOmitted: true,
    results: [{ case: 'hermes', model: 'm', text }]
  })
})

test('a report the decoder can hold exactly keeps its traces', () => {
  const sample = reportWith({
    text: 'ok',
    trace: { events: [{ type: 'shell', command: '' }] }
  })
  const command = 'a'.repeat(
    REPORT_LIMIT - Buffer.byteLength(JSON.stringify(sample))
  )
  const report = reportWith({
    text: 'ok',
    trace: { events: [{ type: 'shell', command }] }
  })
  assert.equal(Buffer.byteLength(JSON.stringify(report)), REPORT_LIMIT)
  assert.deepEqual(unpack(pack(report)), report)
})

test('a report the decoder cannot hold drops its traces', () => {
  const sample = reportWith({
    text: 'ok',
    trace: { events: [{ type: 'shell', command: '' }] }
  })
  const report = reportWith({
    text: 'ok',
    trace: {
      events: [
        {
          type: 'shell',
          command: 'a'.repeat(
            REPORT_LIMIT - Buffer.byteLength(JSON.stringify(sample)) + 1
          )
        }
      ]
    }
  })
  const carried = unpack(pack(report))
  assert.equal(carried.tracesOmitted, true)
  assert.equal(carried.results[0].text, 'ok')
  assert.equal(carried.results[0].trace, undefined)
})

test('a report that stays over the decoder limit without its traces is refused', () => {
  assert.throws(
    () => pack(reportWith({ text: 'a'.repeat(REPORT_LIMIT) })),
    /decoder accepts/
  )
})

test('data that is not a report, or that unpacks into too much, is refused', () => {
  for (const value of [
    null,
    [],
    {},
    { options: {}, results: {} },
    { options: {}, results: [null] },
    { options: {}, results: [{ case: 'hermes' }] },
    { options: {}, results: [{ model: 'm' }] },
    { results: [] }
  ]) {
    assert.throws(() => unpack(packed(value)), /not an eval report/)
  }
  assert.throws(() => unpack(''))
  assert.throws(() => unpack('not packed'))
  assert.throws(() => unpack('x'.repeat(PACKED_LIMIT + 1)), /over \d+ bytes/)
  try {
    unpack('A'.repeat(PACKED_LIMIT))
  } catch (error) {
    assert.doesNotMatch(error.message, /over \d+ bytes/)
  }
  const bomb = packed('x'.repeat(REPORT_LIMIT + 1))
  assert.ok(bomb.length < PACKED_LIMIT)
  assert.throws(() => unpack(bomb), { code: 'ERR_BUFFER_TOO_LARGE' })
})

test('the commands the workflow runs carry the report of one folder to another file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'eval-transfer-'))
  const run = (args, env = {}) =>
    spawnSync(process.execPath, [TRANSFER, ...args], {
      encoding: 'utf8',
      env: { ...process.env, ...env }
    })
  try {
    assert.equal(run(['pack', dir]).status, 1)
    const missing = run(['pack'])
    assert.equal(missing.status, 1)
    assert.match(missing.stderr, /Usage: transfer.js pack/)
    const report = reportWith({ text: noise(PACKED_LIMIT / 3) })
    writeFileSync(path.join(dir, 'run.json'), JSON.stringify(report))
    const { stdout, status } = run(['pack', dir])
    assert.equal(status, 0)
    const target = path.join(dir, 'moved', 'report.json')
    assert.equal(run(['unpack', target], { REPORT: stdout }).status, 0)
    assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), report)
    assert.equal(run(['unpack', path.join(dir, 'no', 'x')]).status, 1)
    assert.deepEqual(readdirSync(dir).sort(), ['moved', 'run.json'])
    assert.equal(run(['toString', dir]).status, 1)
    writeFileSync(
      path.join(dir, 'other.json'),
      JSON.stringify(reportWith({ text: 'two' }))
    )
    assert.equal(run(['pack', dir]).status, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
