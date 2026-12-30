import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { tempDir } from './temp-dir.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const HELPER = new URL('temp-dir.mjs', import.meta.url).href
const ROOT_NAME = `microlink-tests-${process.getuid?.() ?? 'user'}`
const unlessRoot = {
  skip: process.getuid?.() === 0 && 'root can remove any folder'
}
const MAKERS = ['test/temp-dir.mjs', 'test/temp-dir.test.mjs']

const runScript = (TMPDIR, end = '', before = '') =>
  spawnSync(
    process.execPath,
    [
      `--import=data:text/javascript,${encodeURIComponent(before)}`,
      '--input-type=module',
      '-e',
      `
      import { rmSync, symlinkSync, writeFileSync } from 'node:fs'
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

const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid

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
  const dead = deadPid()
  const kept = [
    `${process.pid}.other-`,
    '1.other-',
    'notes',
    `${dead}`,
    `notes-${dead}.old`
  ].map(name => join(tmp, ROOT_NAME, name))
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

test('a folder the test already removed is not reported', () => {
  const run = runScript(
    tempDir('temp-dir-'),
    'rmSync(made[0], { recursive: true })'
  )
  assert.equal(run.status, 0)
  assert.equal(run.stderr, '')
})

test('a folder that cannot be removed is reported and does not fail the run', unlessRoot, t => {
  const tmp = tempDir('temp-dir-')
  const stuck = join(tmp, ROOT_NAME, `${deadPid()}.stuck`)
  const locked = join(stuck, 'locked')
  mkdirSync(locked, { recursive: true })
  writeFileSync(join(locked, 'file'), '')
  chmodSync(locked, 0o500)
  t.after(() => chmodSync(locked, 0o700))
  const run = runScript(tmp)
  assert.equal(run.status, 0)
  assert.match(run.stderr, /^temp-dir: /)
  assert.ok(run.stderr.includes(stuck))
})

test('only this user can open the root folder', () => {
  const tmp = tempDir('temp-dir-')
  assert.equal(runScript(tmp).status, 0)
  assert.equal(statSync(join(tmp, ROOT_NAME)).mode & 0o777, 0o700)
})

test('a root folder that is a link or belongs to another user is refused untouched', () => {
  const asOtherUser = 'process.getuid = () => 12345'
  for (const [name, before, plant] of [
    [ROOT_NAME, '', (target, root) => symlinkSync(target, root)],
    ['microlink-tests-12345', asOtherUser, (_, root) => mkdirSync(root)]
  ]) {
    const tmp = tempDir('temp-dir-')
    const target = join(tmp, 'target')
    const root = join(tmp, name)
    mkdirSync(target)
    plant(target, root)
    const file = join(root, `${deadPid()}.data`)
    writeFileSync(file, '')
    const run = runScript(tmp, '', before)
    assert.equal(run.status, 1)
    assert.match(run.stderr, /is not a folder of this user/)
    assert.ok(existsSync(file))
  }
})

test('a platform without user ids still gets temp folders', () => {
  const tmp = tempDir('temp-dir-')
  const run = runScript(tmp, '', 'process.getuid = undefined')
  assert.equal(run.status, 0)
  assert.ok(run.stdout.startsWith(join(tmp, 'microlink-tests-user')))
})

test('every temp folder a test makes comes from tempDir', () => {
  const files = execFileSync(
    'git',
    [
      'grep',
      '--no-color',
      '--untracked',
      '-lE',
      'mkdtemp|mktemp|tmpdir',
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
