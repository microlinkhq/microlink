import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { tempDir } from './temp-dir.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const HELPER = new URL('temp-dir.mjs', import.meta.url).href
const ROOT_NAME = `microlink-tests-${process.getuid?.() ?? 'user'}`
const MAKERS = ['test/temp-dir.mjs', 'test/temp-dir.test.mjs']

const runScript = (TMPDIR, end = '') =>
  spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
      import { symlinkSync, writeFileSync } from 'node:fs'
      import { tempDir } from '${HELPER}'
      const made = ['a-', 'b-'].map(tempDir)
      for (const dir of made) writeFileSync(dir + '/file', '')
      process.stdout.write(made[0])
      ${end}
    `
    ],
    { encoding: 'utf8', env: { ...process.env, TMPDIR } }
  )

const left = tmp => readdirSync(join(tmp, ROOT_NAME))

test('a process removes every temp folder it made, even when it throws', () => {
  const tmp = tempDir('temp-dir-')
  for (const [end, status] of [
    ['', 0],
    ['throw new Error("broken")', 1]
  ]) {
    const run = runScript(tmp, end)
    assert.equal(run.status, status)
    assert.ok(run.stdout.startsWith(join(tmp, ROOT_NAME)))
    assert.deepEqual(left(tmp), [])
  }
})

test('a worker thread removes its temp folders when it ends', () => {
  const tmp = tempDir('temp-dir-')
  const run = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
      import { once } from 'node:events'
      import { Worker } from 'node:worker_threads'
      const body = "import('${HELPER}').then(({ tempDir }) => tempDir('a-'))"
      await once(new Worker(body, { eval: true }), 'exit')
      const { readdirSync } = await import('node:fs')
      process.stdout.write(JSON.stringify(readdirSync(process.argv[1])))
    `,
      join(tmp, ROOT_NAME)
    ],
    { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } }
  )
  assert.equal(run.stdout, '[]')
})

test('the folders of a killed process are removed by the next one', () => {
  const tmp = tempDir('temp-dir-')
  const killed = runScript(tmp, 'process.kill(process.pid, "SIGKILL")')
  assert.equal(killed.signal, 'SIGKILL')
  assert.ok(existsSync(killed.stdout))
  assert.equal(runScript(tmp).status, 0)
  assert.deepEqual(left(tmp), [])
})

test('only the folders of this process and of dead ones are removed', () => {
  const tmp = tempDir('temp-dir-')
  const outside = join(tmp, 'outside')
  const kept = [`${process.pid}.other-`, '1.other-', 'notes'].map(name =>
    join(tmp, ROOT_NAME, name)
  )
  for (const dir of [...kept, outside]) mkdirSync(dir, { recursive: true })
  const run = runScript(
    tmp,
    `symlinkSync(${JSON.stringify(outside)}, made[0] + '/link')`
  )
  assert.equal(run.status, 0)
  assert.deepEqual(
    [...kept, outside].filter(dir => !existsSync(dir)),
    []
  )
})

test('every temp folder a test makes comes from tempDir', () => {
  const files = execFileSync(
    'git',
    [
      'grep',
      '--no-color',
      '--untracked',
      '-lE',
      'mkdtemp|mktemp',
      '--',
      'test',
      'packages/*/test/*'
    ],
    { cwd: REPO, encoding: 'utf8' }
  )
  assert.deepEqual(
    files.trim().split('\n'),
    MAKERS,
    'use tempDir from test/temp-dir.mjs'
  )
})
