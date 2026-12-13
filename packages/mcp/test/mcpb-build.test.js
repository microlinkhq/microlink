import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { workspaceDependencies } from '../mcpb/build.js'

const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url))
const BUILD_SCRIPT = fileURLToPath(new URL('../mcpb/build.js', import.meta.url))
const E2E_SCRIPT = fileURLToPath(
  new URL('./mcpb-bundle.e2e.js', import.meta.url)
)

const PACKED_ONCE = [
  'packages/mcp',
  'packages/core',
  'packages/function',
  'packages/mql',
  'packages/search'
]

const STUB = `#!/bin/bash
if [ "$1" = "ls" ]; then
  printf 'ls\\n' >> "$LOG"
  PATH="$REAL_PATH" exec pnpm "$@"
fi
if [ "$1" = "pack" ]; then
  printf 'pack %s\\n' "$PWD" >> "$LOG"
  printf '%s\\n' "{\\"filename\\":\\"\${PWD}/missing.tgz\\"}"
  exit 0
fi
printf 'other %s\\n' "$*" >> "$LOG"
exit 1
`

const commandEnv = (binDir, log) => ({
  ...process.env,
  PATH: [binDir, process.env.PATH].join(delimiter),
  REAL_PATH: process.env.PATH,
  LOG: log
})

const stubBin = async (t, prefix) => {
  const binDir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(binDir, { recursive: true, force: true }))
  await writeFile(join(binDir, 'pnpm'), STUB, { mode: 0o755 })
  const log = join(binDir, 'commands.log')
  await writeFile(log, '')
  return { log, env: commandEnv(binDir, log) }
}

test('a workspace cycle is packed once', () => {
  const packages = new Map([
    ['a', { dependencies: { b: 'workspace:*' } }],
    ['b', { dependencies: { a: 'workspace:*', c: '1.0.0' } }]
  ])

  assert.deepEqual([...workspaceDependencies('a', packages)].sort(), ['a', 'b'])
})

test('node mcpb/build.js packs this package and each workspace dependency once', async t => {
  const { log, env } = await stubBin(t, 'mcpb-build-')

  const { status } = spawnSync(process.execPath, [BUILD_SCRIPT], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    timeout: 30_000,
    env
  })
  const commands = (await readFile(log, 'utf8')).split('\n').filter(Boolean)
  const packed = commands
    .filter(command => command.startsWith('pack '))
    .map(command => command.slice('pack '.length))

  assert.notEqual(status, 0)
  assert.deepEqual(
    packed
      .map(dir => PACKED_ONCE.find(suffix => dir.endsWith(`/${suffix}`)))
      .sort(),
    [...PACKED_ONCE].sort()
  )
})

test('importing the builder does not pack a bundle', async t => {
  const { log, env } = await stubBin(t, 'mcpb-import-')

  const { status, stderr } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `await import(${JSON.stringify(pathToFileURL(BUILD_SCRIPT).href)})`
    ],
    {
      cwd: PACKAGE_DIR,
      encoding: 'utf8',
      timeout: 15_000,
      env
    }
  )

  assert.equal(status, 0, stderr)
  assert.equal(await readFile(log, 'utf8'), '')
})

const withoutTestRunner = env => {
  const copy = { ...env }
  for (const key of Object.keys(copy)) {
    if (key.startsWith('NODE_TEST') || key.startsWith('NODE_CHANNEL')) {
      delete copy[key]
    }
  }
  return copy
}

test('MCPB_BUNDLE is the bundle the end-to-end run unpacks', async () => {
  const missing = join(tmpdir(), 'missing-mcpb-bundle.mcpb')
  const { status, signal, stdout, stderr } = spawnSync(
    process.execPath,
    ['--test', E2E_SCRIPT],
    {
      cwd: PACKAGE_DIR,
      encoding: 'utf8',
      timeout: 15_000,
      env: withoutTestRunner({ ...process.env, MCPB_BUNDLE: missing })
    }
  )
  const output = `${stdout}\n${stderr}`

  assert.equal(signal, null)
  assert.equal(status, 1)
  assert.match(output, /fail 1/)
  assert.doesNotMatch(output, /pass 5/)
})
