import { spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { SOCKET_VARIABLE, openChannel } from './channel.js'
import { INSTALLERS, PACKAGE_MANAGERS, SETUP_CLIS } from './commands.js'
import { standIn } from './stand-ins.js'

export const STUBBED_COMMANDS = [
  ...SETUP_CLIS,
  ...INSTALLERS,
  ...PACKAGE_MANAGERS,
  'curl',
  'wget'
]

const STUB = fileURLToPath(new URL('./stub.js', import.meta.url))
const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url))
const NODE_PREFIX = path.dirname(path.dirname(realpathSync(process.execPath)))
const COMMAND_TIMEOUT_MS = 15000
const OUTPUT_LIMIT = 20000
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
const HOST_TOOLS = ['jq']
const SANDBOX_EXEC = '/usr/bin/sandbox-exec'
const BUBBLEWRAP = '/usr/bin/bwrap'
const INHERITED_OUTPUT_GRACE_MS = 1000
export const REPORTED_BYTES_LIMIT = 4 * 1024 * 1024

export const findOnPath = (name, searchPath = process.env.PATH ?? '') =>
  searchPath
    .split(path.delimiter)
    .filter(Boolean)
    .map(dir => path.join(dir, name))
    .find(file => existsSync(file)) ?? null

const runningGroups = new Set()

const killGroup = pid => {
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {}
}

const killRunningGroups = () => runningGroups.forEach(killGroup)

const TERMINATING_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP']

let exitHandlersInstalled = false

const installExitHandlers = () => {
  if (exitHandlersInstalled) return
  exitHandlersInstalled = true
  process.on('exit', killRunningGroups)
  for (const signal of TERMINATING_SIGNALS) {
    process.once(signal, () => {
      killRunningGroups()
      process.kill(process.pid, signal)
    })
  }
}

const shellQuote = value => `'${String(value).replace(/'/g, "'\\''")}'`

const subpath = dir => `(subpath ${JSON.stringify(realpathSync(dir))})`

export const seatbeltProfile = ({ base, root, socketPath }) => `(version 1)
(allow default)
(deny signal)
(allow signal (target same-sandbox))
(deny network*)
(allow network-outbound (literal ${JSON.stringify(socketPath)}))
(deny file-read-data ${subpath(homedir())})
(allow file-read-data ${[base, PACKAGE_ROOT, NODE_PREFIX]
  .map(subpath)
  .join(' ')})
(deny file-write*)
(allow file-write* (subpath "/private/tmp") (literal "/dev/null") (literal "/dev/tty") (regex #"^/dev/fd/"))
(deny file-write* ${subpath(base)})
(allow file-write* ${subpath(root)})`

export const bubblewrapOptions = ({ base, root, tmp }) => {
  const home = realpathSync(homedir())
  const readOnly = dir => ['--ro-bind', realpathSync(dir), realpathSync(dir)]
  return [
    '--unshare-all',
    '--die-with-parent',
    '--cap-drop',
    'ALL',
    ['--ro-bind', '/', '/'],
    ['--dev', '/dev'],
    ['--proc', '/proc'],
    ['--tmpfs', '/run'],
    ['--tmpfs', home],
    ['--bind', tmp, '/tmp'],
    readOnly(PACKAGE_ROOT),
    readOnly(NODE_PREFIX),
    readOnly(base),
    ['--bind', root, root],
    ...['/dev', '/run', home].map(dir => ['--remount-ro', dir])
  ].flat()
}

const CONFINEMENT = {
  darwin: {
    program: SANDBOX_EXEC,
    options: dirs => ['-p', seatbeltProfile(dirs)],
    remedy: 'It ships with macOS.'
  },
  linux: {
    program: BUBBLEWRAP,
    options: bubblewrapOptions,
    remedy:
      'Install bubblewrap and allow it to create user namespaces (evals/README.md, "Confinement").'
  }
}

const confinement = CONFINEMENT[process.platform]

const requireConfinement = () => {
  if (!confinement) {
    throw new Error(`The evals cannot confine a shell on ${process.platform}.`)
  }
  if (!existsSync(confinement.program)) {
    throw new Error(
      `The evals need ${confinement.program} to confine the model's shell. ${confinement.remedy}`
    )
  }
}

export const boundedOutput = (limit = OUTPUT_LIMIT) => {
  let text = ''
  return {
    keep: chunk => {
      if (text.length <= limit) text += chunk
    },
    text: () => text
  }
}

const cap = text =>
  text.length > OUTPUT_LIMIT
    ? `${text.slice(0, OUTPUT_LIMIT)}\n… output truncated`
    : text

export const createSandbox = ({
  pages,
  commandTimeoutMs = COMMAND_TIMEOUT_MS
}) => {
  requireConfinement()
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'microlink-eval-')))
  const bin = path.join(base, 'bin')
  const root = path.join(base, 'sandbox')
  const home = path.join(root, 'home')
  const tmp = path.join(base, 'tmp')
  for (const dir of [bin, tmp, path.join(home, 'project')]) {
    mkdirSync(dir, { recursive: true })
  }
  for (const name of STUBBED_COMMANDS) {
    const file = path.join(bin, name)
    writeFileSync(
      file,
      `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(
        STUB
      )} ${shellQuote(name)} "$@"\n`
    )
    chmodSync(file, 0o755)
  }
  symlinkSync(realpathSync(process.execPath), path.join(bin, 'node'))
  for (const name of HOST_TOOLS) {
    const tool = findOnPath(name)
    if (tool) {
      symlinkSync(tool, path.join(bin, name))
    }
  }

  const env = {
    HOME: home,
    PATH: `${bin}:${SYSTEM_PATH}`,
    LANG: 'en_US.UTF-8',
    TMPDIR: root,
    ...(process.env.NODE_V8_COVERAGE
      ? { NODE_V8_COVERAGE: path.join(root, 'coverage') }
      : {})
  }

  const recorded = []
  let lost = null
  let reportedBytes = 0
  let commands = 0

  const note = event => recorded.push({ ...event, at: Date.now() })

  const events = () => {
    if (lost !== null) throw new Error(lost)
    return [...recorded]
  }

  const loseEvents = reason => {
    lost ??= `the shell's events were lost: ${reason}`
  }

  const spend = bytes => {
    reportedBytes += bytes
    if (reportedBytes <= REPORTED_BYTES_LIMIT) return true
    loseEvents(`it reported more than ${REPORTED_BYTES_LIMIT} bytes`)
    return false
  }

  const answer = invocation => {
    const { events: observed, reply } = standIn(invocation, {
      events: recorded,
      pages
    })
    observed.forEach(note)
    return reply
  }

  const runConfined = (command, socketPath) =>
    new Promise(resolve => {
      installExitHandlers()
      const child = spawn(
        confinement.program,
        [
          ...confinement.options({ base, root, tmp, socketPath }),
          '/bin/bash',
          '-c',
          command
        ],
        {
          cwd: path.join(home, 'project'),
          env: { ...env, [SOCKET_VARIABLE]: socketPath },
          detached: true,
          stdio: ['ignore', 'pipe', 'pipe']
        }
      )
      const streams = [child.stdout, child.stderr]
      runningGroups.add(child.pid)
      const output = boundedOutput()
      for (const stream of streams) {
        stream.setEncoding('utf8')
        stream.on('data', output.keep)
      }
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        killGroup(child.pid)
      }, commandTimeoutMs)
      let letGo
      let settled = false
      const settle = result => {
        if (settled) return
        settled = true
        runningGroups.delete(child.pid)
        clearTimeout(timer)
        clearTimeout(letGo)
        resolve(result)
      }
      child.on('error', error =>
        settle({ code: 1, output: `cannot run the command: ${error.message}` })
      )
      child.on('exit', () => {
        killGroup(child.pid)
        letGo = setTimeout(
          () => streams.forEach(stream => stream.destroy()),
          INHERITED_OUTPUT_GRACE_MS
        )
      })
      child.on('close', code => {
        const notice = timedOut
          ? `\ncommand timed out after ${commandTimeoutMs / 1000}s`
          : ''
        settle({ code, output: `${cap(output.text())}${notice}` })
      })
    })

  const run = async command => {
    const socketPath = path.join(base, String(++commands))
    const closeChannel = await openChannel({
      socketPath,
      names: STUBBED_COMMANDS,
      spend,
      answer,
      onLost: loseEvents
    })
    try {
      return await runConfined(command, socketPath)
    } finally {
      closeChannel()
    }
  }

  const cleanup = () => rmSync(base, { recursive: true, force: true })

  return { run, events, note, cleanup }
}

export const checkSandbox = async (command = 'true') => {
  const sandbox = createSandbox({ pages: {} })
  try {
    const { code, output } = await sandbox.run(command)
    if (code !== 0) {
      throw new Error(
        `The evals cannot confine the model's shell: ${output.trim()}. ${
          confinement.remedy
        }`
      )
    }
  } finally {
    sandbox.cleanup()
  }
}
