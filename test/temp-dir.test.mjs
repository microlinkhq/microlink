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
import { basename, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { tempDir } from './temp-dir.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const HELPER = new URL('temp-dir.mjs', import.meta.url).href
const ROOT_NAME = basename(dirname(tempDir('root-')))
const rootNameOf = user =>
  ROOT_NAME.replace(/^microlink-tests-[^-]+/, `microlink-tests-${user}`)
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

test('the folders of another or an unknown pid namespace are kept', () => {
  const onLinux = readNamespace => `
    import fs from 'node:fs'
    import { syncBuiltinESMExports } from 'node:module'
    Object.defineProperty(process, 'platform', { value: 'linux' })
    fs.readlinkSync = () => { ${readNamespace} }
    syncBuiltinESMExports()
  `
  const inNamespace = id => onLinux(`return 'pid:[${id}]'`)
  const unreadable = onLinux('throw new Error("no /proc")')
  const tmp = tempDir('temp-dir-')
  const kill = 'process.kill(process.pid, "SIGKILL")'
  const other = runScript(tmp, kill, inNamespace(1)).stdout
  assert.match(basename(dirname(other)), /^[\w-]+-1$/)
  assert.equal(runScript(tmp, '', inNamespace(2)).status, 0)
  assert.match(runScript(tmp, '', unreadable).stderr, /no \/proc/)
  assert.ok(existsSync(other))
  assert.equal(runScript(tmp, '', inNamespace(1)).status, 0)
  assert.equal(existsSync(other), false)
})

test('a platform without pid namespaces needs no /proc', () => {
  const onMac = 'Object.defineProperty(process, "platform", { value: "darwin" })'
  const run = runScript(tempDir('temp-dir-'), '', onMac)
  assert.equal(run.status, 0)
  assert.match(basename(dirname(run.stdout)), /-host$/)
})

test('a folder the test already removed is not reported', () => {
  const run = runScript(
    tempDir('temp-dir-'),
    'rmSync(made[0], { recursive: true })'
  )
  assert.equal(run.status, 0)
  assert.equal(run.stderr, '')
})

test('a folder that cannot be removed is reported and does not fail the run', () => {
  const failToRemove = `
    import fs from 'node:fs'
    import { syncBuiltinESMExports } from 'node:module'
    fs.rmSync = dir => { throw new Error('EACCES: ' + dir) }
    syncBuiltinESMExports()
  `
  const run = runScript(tempDir('temp-dir-'), '', failToRemove)
  assert.equal(run.status, 0)
  assert.ok(run.stderr.startsWith(`temp-dir: EACCES: ${run.stdout}\n`))
})

test('only this user can open the root folder, even one left open before', () => {
  const tmp = tempDir('temp-dir-')
  const root = join(tmp, ROOT_NAME)
  mkdirSync(root)
  chmodSync(root, 0o777)
  assert.equal(runScript(tmp).status, 0)
  assert.equal(statSync(root).mode & 0o777, 0o700)
})

test('a root folder that is a link or belongs to another user is refused untouched', () => {
  const asOtherUser = 'process.getuid = () => 12345'
  for (const [name, before, plant] of [
    [ROOT_NAME, '', (target, root) => symlinkSync(target, root)],
    [rootNameOf(12345), asOtherUser, (_, root) => mkdirSync(root)]
  ]) {
    const tmp = tempDir('temp-dir-')
    const target = join(tmp, 'target')
    const root = join(tmp, name)
    mkdirSync(target)
    plant(target, root)
    const file = join(root, `${deadPid()}.data`)
    writeFileSync(file, '')
    chmodSync(root, 0o755)
    const run = runScript(tmp, '', before)
    assert.equal(run.status, 1)
    assert.ok(run.stderr.includes(`${root} is not a folder of this user`))
    assert.ok(existsSync(file))
    assert.equal(statSync(root).mode & 0o777, 0o755)
  }
})

test('a platform without user ids still gets temp folders', () => {
  const tmp = tempDir('temp-dir-')
  const run = runScript(tmp, '', 'process.getuid = undefined')
  assert.equal(run.status, 0)
  assert.ok(run.stdout.startsWith(join(tmp, rootNameOf('user'))))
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
