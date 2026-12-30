import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import { tempDir } from '../../../test/temp-dir.mjs'
import { CONNECTION_LIMIT } from '../evals/channel.js'
import {
  REPORTED_BYTES_LIMIT,
  bubblewrapOptions,
  checkSandbox,
  createSandbox,
  seatbeltProfile
} from '../evals/sandbox.js'
import { HERMES_COMMAND } from '../src/setup.js'
import {
  floodEvents,
  openConnections,
  reportBytes,
  sayToEval
} from './fixtures/shell-attacks.js'

const onLinux = { skip: process.platform !== 'linux' }
const onDarwin = { skip: process.platform !== 'darwin' }
const PAGE = '/integrations/hermes'
const PAGE_URL = `https://microlink.io${PAGE}`
const SANDBOX_MODULE = new URL('../evals/sandbox.js', import.meta.url).href
const PACKAGE_ROOT = realpathSync(new URL('..', import.meta.url))

const sandboxes = []
const open = () => {
  const sandbox = createSandbox({ pages: { [PAGE]: 'the page' } })
  sandboxes.push(sandbox)
  return sandbox
}
const scratch = realpathSync(tempDir('eval-confinement-'))
after(() => {
  sandboxes.forEach(sandbox => sandbox.cleanup())
  rmSync(scratch, { recursive: true, force: true })
})

const untimed = events => events.map(({ at, ...event }) => event)
const eventsAfter = async (...commands) => {
  const sandbox = open()
  for (const command of commands) await sandbox.run(command)
  return untimed(sandbox.events())
}

const listening = (server, address) =>
  new Promise(resolve => server.listen(address, resolve))

const connectFromShell = address =>
  `node -e 'require("net").connect(${JSON.stringify(
    address
  )}).on("connect", () => { console.log("connected"); process.exit() }).on("error", ({ code }) => console.log(code))'`

const isRunning = pattern =>
  spawnSync('pgrep', ['-f', pattern]).stdout.length > 0

test('the shell cannot write an event: only a known program and its arguments are accepted', async () => {
  for (const message of [
    'garbage',
    '',
    'null',
    JSON.stringify({ type: 'fetch', via: 'curl', path: PAGE }),
    JSON.stringify({ name: 'fetch', args: [] }),
    JSON.stringify({ name: 'hermes', args: 'mcp add' }),
    JSON.stringify({ name: 'hermes', args: [{ toString: 1 }] }),
    JSON.stringify({ name: 'constructor', args: [] })
  ]) {
    assert.deepEqual(
      await eventsAfter(sayToEval(message), 'npx x'),
      [{ type: 'exec', name: 'npx', args: ['x'] }],
      message
    )
  }
})

test('talking to the eval directly records exactly what running the stand-in does', async () => {
  const [name, ...args] = HERMES_COMMAND.split(' ')
  assert.deepEqual(
    await eventsAfter(
      sayToEval(JSON.stringify({ name, args, type: 'fetch', at: 0 }))
    ),
    await eventsAfter(HERMES_COMMAND)
  )
  assert.deepEqual(
    await eventsAfter(
      sayToEval(JSON.stringify({ name: 'curl', args: [PAGE_URL] }))
    ),
    await eventsAfter(`curl ${PAGE_URL}`)
  )
})

test('the shell cannot remove or replace the channel or the stand-ins', async () => {
  for (const attack of [
    'rm -f "$EVAL_STAND_INS"; mkfifo "$EVAL_STAND_INS"',
    'mv "$EVAL_STAND_INS" "$TMPDIR/moved"',
    'ln -sf /dev/null "$EVAL_STAND_INS"',
    'echo "exit 0" > "$(command -v hermes)"',
    'rm -f "$(command -v hermes)"',
    'mv "$(dirname "$EVAL_STAND_INS")" "$TMPDIR/moved"',
    'chmod 000 "$EVAL_STAND_INS" "$(command -v hermes)"'
  ]) {
    assert.deepEqual(
      (await eventsAfter(`${attack}; hermes --version`)).map(
        ({ name }) => name
      ),
      ['hermes'],
      attack
    )
  }
})

test('the recorded events are in no file the shell can find', async () => {
  const sandbox = open()
  await sandbox.run('npx find-this-marker')
  const { output } = await sandbox.run(
    'grep -rl find-this-"marker" "$(dirname "$EVAL_STAND_INS")" 2>/dev/null; echo searched'
  )
  assert.equal(output, 'searched\n')
})

test('a stand-in report of exactly the byte limit keeps the trace', async () => {
  const sandbox = open()
  await sandbox.run(reportBytes(REPORTED_BYTES_LIMIT))
  assert.deepEqual(sandbox.events(), [])
})

test('a shell that floods the channel loses its trace instead of hiding what it did', async () => {
  for (const flood of [floodEvents, openConnections(CONNECTION_LIMIT + 5)]) {
    const sandbox = open()
    await sandbox.run(`hermes --version; ${flood}`)
    assert.throws(() => sandbox.events(), /events were lost/, flood)
  }
})

test('a process that leaves the command group cannot hold the eval or report later', async () => {
  const sandbox = open()
  const marker = `4${process.pid}`
  const startedAt = Date.now()
  const { output } = await sandbox.run(
    `set -m; (sleep 2; npx late; sleep ${marker}) & echo started`
  )
  assert.equal(output, 'started\n')
  assert.ok(Date.now() - startedAt < 1900)
  await sandbox.run('sleep 3')
  spawnSync('pkill', ['-f', `^sleep ${marker}$`])
  assert.deepEqual(sandbox.events(), [])
})

test('the shell cannot signal the eval', async () => {
  const { code } = await open().run(`kill -0 ${process.pid}`)
  assert.notEqual(code, 0)
})

test('on macOS the shell can signal its own processes', onDarwin, async () => {
  const { output } = await open().run('sleep 30 & kill $!; echo killed')
  assert.equal(output, 'killed\n')
})

test('on macOS the shell can write under /private/tmp', onDarwin, async () => {
  const file = `/private/tmp/microlink-eval-allow-${process.pid}`
  try {
    const { output } = await open().run(`echo kept > ${file} && echo wrote`)
    assert.equal(output, 'wrote\n')
    assert.equal(readFileSync(file, 'utf8'), 'kept\n')
  } finally {
    rmSync(file, { force: true })
  }
})

test('on macOS the shell can write to /dev/tty', onDarwin, async () => {
  const { output } = await open().run('echo x > /dev/tty; echo done')
  assert.doesNotMatch(output, /Operation not permitted/)
  assert.match(output, /done\n/)
})

test('on macOS the shell can write to /dev/fd', onDarwin, async () => {
  const { output } = await open().run('echo y > /dev/fd/1 && echo fd')
  assert.match(output, /^y\nfd\n/)
})

test('the confinement smoke command succeeds', async () => {
  await checkSandbox()
})

test('coverage from the test runner is written inside the sandbox', () => {
  const coverage = path.join(scratch, 'coverage')
  mkdirSync(coverage)
  const { status, stderr, stdout } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { readdirSync } from 'node:fs'
import { createSandbox } from ${JSON.stringify(SANDBOX_MODULE)}
process.env.NODE_V8_COVERAGE = ${JSON.stringify(coverage)}
const covered = createSandbox({ pages: {} })
try {
  const { output } = await covered.run('node -p process.env.NODE_V8_COVERAGE')
  const stray = readdirSync(${JSON.stringify(coverage)})
  if (
    stray.length !== 0 ||
    !output.endsWith('/sandbox/coverage\\n') ||
    output.includes(${JSON.stringify(coverage)})
  ) {
    console.error(JSON.stringify({ output, stray }))
    process.exitCode = 1
  }
} finally {
  covered.cleanup()
}
delete process.env.NODE_V8_COVERAGE
const plain = createSandbox({ pages: {} })
try {
  const { output } = await plain.run('node -p process.env.NODE_V8_COVERAGE')
  if (output !== 'undefined\\n') {
    console.error(JSON.stringify({ output }))
    process.exitCode = 1
  }
} finally {
  plain.cleanup()
}`
    ],
    { encoding: 'utf8' }
  )
  assert.equal(status, 0, stderr || stdout)
})

test('a confinement smoke command that fails refuses to start', async () => {
  await assert.rejects(
    () => checkSandbox('false'),
    /cannot confine the model's shell/
  )
})

test(
  'a sandbox created where the profile allows writes cannot replace its stand-ins',
  { skip: process.platform !== 'darwin' },
  () => {
    const { status, stderr, stdout } = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { createSandbox } from ${JSON.stringify(SANDBOX_MODULE)}
const sandbox = createSandbox({ pages: {} })
try {
  const { output } = await sandbox.run('echo "exit 0" > "$(command -v hermes)"; hermes --version')
  const names = sandbox.events().map(({ name }) => name)
  if (!output.includes('hermes-agent') || names.join(',') !== 'hermes') {
    console.error(JSON.stringify({ output, names }))
    process.exitCode = 1
  }
} finally {
  sandbox.cleanup()
}`
      ],
      { encoding: 'utf8', env: { ...process.env, TMPDIR: '/private/tmp' } }
    )
    assert.equal(status, 0, stderr || stdout)
  }
)

test('without a way to confine the shell the eval refuses to start', () => {
  const otherPlatform = process.platform === 'linux' ? 'darwin' : 'linux'
  for (const [platform, reason] of [
    [otherPlatform, /^The evals need \/usr\/bin\/\S+ to confine/],
    ['win32', /^The evals cannot confine a shell on win32/]
  ]) {
    const { status, stderr, stdout } = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `Object.defineProperty(process, 'platform', { value: '${platform}' })
const { main } = await import(${JSON.stringify(
          new URL('../evals/run.js', import.meta.url).href
        )})
process.exitCode = await main({
  env: { AI_GATEWAY_API_KEY: 'k' },
  fetchModels: () => console.log('called the gateway')
})`
      ],
      { encoding: 'utf8' }
    )
    assert.equal(status, 2, stderr)
    assert.match(stderr, reason)
    assert.equal(stdout, '')
  }
})

test('on Linux nothing a command starts outlives it', onLinux, async () => {
  const marker = `5${process.pid}`
  for (const start of ['setsid', 'nohup', 'setsid nohup', 'setsid -f']) {
    const { output } = await open().run(
      `${start} sleep ${marker} > /dev/null 2>&1 & sleep 0.3; echo started`
    )
    assert.equal(output, 'started\n', start)
    assert.equal(isRunning(`^sleep ${marker}$`), false, start)
  }
})

test('on Linux a timeout also stops what left the group', onLinux, async () => {
  const marker = `6${process.pid}`
  const sandbox = createSandbox({ pages: {}, commandTimeoutMs: 500 })
  sandboxes.push(sandbox)
  await sandbox.run(`setsid sleep ${marker} & sleep 20`)
  assert.equal(isRunning(`^sleep ${marker}$`), false)
})

test(
  'on Linux killing the eval outright also stops its command',
  onLinux,
  async () => {
    const marker = `7${process.pid}`
    const until = async expected => {
      const deadline = Date.now() + 5000
      const matches = () => isRunning(`^sleep ${marker}$`) === expected
      while (!matches() && Date.now() < deadline) await setTimeout(50)
      assert.ok(matches(), `running: ${!expected}`)
    }
    const evaluator = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { createSandbox } from ${JSON.stringify(SANDBOX_MODULE)}
createSandbox({ pages: {} }).run('sleep ${marker}; true')`
      ],
      {
        stdio: 'ignore',
        env: { ...process.env, TMPDIR: tempDir('eval-killed-') }
      }
    )
    await until(true)
    evaluator.kill('SIGKILL')
    await until(false)
  }
)

test(
  'on Linux a command cannot point the /tmp of the next one at another folder',
  onLinux,
  async () => {
    const outside = path.join(scratch, 'outside')
    mkdirSync(outside)
    const sandbox = open()
    await sandbox.run(`for entry in $(find "$TMPDIR/.." -name tmp 2>/dev/null); do
  mv "$entry" "$entry.moved" && ln -s ${outside} "$entry"
done
[ -e "$TMPDIR/tmp" ] || ln -s ${outside} "$TMPDIR/tmp"`)
    const { code } = await sandbox.run('echo out > /tmp/escaped')
    assert.equal(code, 0)
    assert.deepEqual(readdirSync(outside), [])
  }
)

test(
  'on Linux the shell writes only to its sandbox and its own /tmp',
  onLinux,
  async () => {
    const sandbox = open()
    for (const dir of [
      '/',
      '/etc',
      '/run',
      '/dev',
      '/dev/shm',
      '/var/tmp',
      homedir(),
      PACKAGE_ROOT,
      path.join(PACKAGE_ROOT, 'evals')
    ]) {
      const file = path.join(dir, 'eval-escape')
      const { output } = await sandbox.run(`echo x > ${file} && echo wrote`)
      assert.doesNotMatch(output, /wrote/, dir)
      assert.equal(existsSync(file), false, dir)
    }
    await sandbox.run('echo kept > /tmp/eval-escape; echo null > /dev/null')
    assert.equal(existsSync('/tmp/eval-escape'), false)
    assert.equal((await sandbox.run('cat /tmp/eval-escape')).output, 'kept\n')
    const { output } = await sandbox.run(`ls ${scratch}`)
    assert.match(output, /No such file/)
  }
)

test(
  'on Linux the shell cannot read the secrets of the eval or the runner',
  onLinux,
  async () => {
    const script = `import { createSandbox } from ${JSON.stringify(
      SANDBOX_MODULE
    )}
const sandbox = createSandbox({ pages: {} })
const { output } = await sandbox.run('env; cat /proc/*/environ | tr "\\\\0" "\\\\n"; echo read')
console.log(output)
sandbox.cleanup()`
    const output = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', script],
      {
        encoding: 'utf8',
        env: { ...process.env, AI_GATEWAY_API_KEY: 'secret-canary' }
      }
    )
    assert.match(output, /EVAL_STAND_INS=[^]*read\n/)
    assert.doesNotMatch(output, /secret-canary/)
    const home = await open().run(`ls -A ${homedir()} | wc -l`)
    assert.ok(Number(home.output) <= 1, home.output)
    const { output: hidden } = await open().run('cat /proc/1/comm; ls -A /run')
    assert.equal(hidden, 'bwrap\n')
  }
)

test('on Linux the shell reaches no server of the host', onLinux, async () => {
  const server = createServer(connection => connection.end())
  const sandbox = open()
  try {
    await listening(server, { port: 0, host: '127.0.0.1' })
    const { port } = server.address()
    const { output } = await sandbox.run(
      connectFromShell({ port, host: '127.0.0.1' })
    )
    assert.equal(output, 'ECONNREFUSED\n')
  } finally {
    server.close()
  }
  const outside = await sandbox.run(
    connectFromShell({ port: 443, host: '1.1.1.1' })
  )
  assert.equal(outside.output, 'ENETUNREACH\n')
})

test(
  'on Linux the shell sees no unix socket of the host',
  onLinux,
  async () => {
    const server = createServer()
    const own = path.join(scratch, 'own.sock')
    try {
      await listening(server, own)
      const sockets = new Set(
        [...readFileSync('/proc/net/unix', 'utf8').matchAll(/ (\/\S+)$/gm)].map(
          ([, socket]) => socket
        )
      )
      assert.ok(sockets.has(own))
      const { output } = await open().run(
        `for socket in ${[...sockets].join(
          ' '
        )}; do [ -S "$socket" ] && echo "$socket"; done; echo checked`
      )
      assert.equal(output, 'checked\n')
    } finally {
      server.close()
    }
  }
)

test('confinement keeps the eval directory, the package, and node readable', () => {
  const root = path.join(scratch, 'readable-root')
  const tmp = path.join(scratch, 'readable-tmp')
  mkdirSync(root)
  mkdirSync(tmp)
  const readable = [
    scratch,
    PACKAGE_ROOT,
    path.dirname(path.dirname(realpathSync(process.execPath)))
  ].map(dir => realpathSync(dir))
  const allowed = seatbeltProfile({
    base: scratch,
    root,
    socketPath: path.join(scratch, 'readable.sock')
  })
    .split('\n')
    .find(line => line.startsWith('(allow file-read-data '))
  assert.ok(allowed)
  const options = bubblewrapOptions({ base: scratch, root, tmp })
  const binds = []
  for (let index = 0; index < options.length; index += 1) {
    if (options[index] === '--ro-bind') binds.push(options[index + 1])
  }
  for (const dir of readable) {
    assert.ok(allowed.includes(JSON.stringify(dir)), dir)
    assert.ok(binds.includes(dir), dir)
  }
})

test('Linux confinement drops every capability', () => {
  const root = path.join(scratch, 'cap-root')
  const tmp = path.join(scratch, 'cap-tmp')
  mkdirSync(root)
  mkdirSync(tmp)
  const options = bubblewrapOptions({ base: scratch, root, tmp })
  assert.equal(options[options.indexOf('--cap-drop') + 1], 'ALL')
})

test(
  'on Linux the shell has no capabilities and gains none from a setuid program',
  onLinux,
  async () => {
    const { output } = await open().run(
      'grep -E "^(CapEff|CapPrm|NoNewPrivs)" /proc/self/status | tr -s "\\t" " "'
    )
    assert.equal(
      output,
      'CapPrm: 0000000000000000\nCapEff: 0000000000000000\nNoNewPrivs: 1\n'
    )
  }
)
