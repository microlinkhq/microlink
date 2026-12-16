import { spawn } from 'node:child_process'
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  fstatSync,
  ftruncateSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { INSTALLERS, PACKAGE_MANAGERS, SETUP_CLIS } from './commands.js'
import { pageFileName } from './pages.js'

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

const profile = root => `(version 1)
(allow default)
(deny network*)
(deny file-read-data ${subpath(homedir())})
(allow file-read-data ${subpath(root)} ${subpath(PACKAGE_ROOT)} ${subpath(
  NODE_PREFIX
)})
(deny file-write*)
(allow file-write* ${subpath(
  root
)} (subpath "/private/tmp") (literal "/dev/null") (literal "/dev/tty") (regex #"^/dev/fd/"))`

const isolated = (root, command) =>
  process.platform === 'darwin'
    ? [SANDBOX_EXEC, ['-p', profile(root), '/bin/bash', '-c', command]]
    : ['/bin/bash', ['-c', command]]

export const SANDBOX_FILE_LIMIT = 4 * 1024 * 1024

const refuse = (file, reason, code) =>
  Object.assign(new Error(`${file} ${reason}`), { code })

const regularFileSizeOf = (descriptor, file) => {
  const stats = fstatSync(descriptor)
  if (!stats.isFile()) throw refuse(file, 'is not a regular file', 'EINVAL')
  return stats.size
}

export const readRegularFile = (file, limit = SANDBOX_FILE_LIMIT) => {
  const descriptor = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const size = regularFileSizeOf(descriptor, file)
    if (size > limit) {
      throw refuse(file, `is larger than ${limit} bytes`, 'EFBIG')
    }
    const buffer = Buffer.alloc(size)
    const read = readSync(descriptor, buffer, 0, size, 0)
    return buffer.toString('utf8', 0, read)
  } finally {
    closeSync(descriptor)
  }
}

export const writeRegularFile = (file, content) => {
  const descriptor = openSync(
    file,
    constants.O_WRONLY | constants.O_CREAT | constants.O_NONBLOCK,
    0o666
  )
  try {
    regularFileSizeOf(descriptor, file)
    ftruncateSync(descriptor, 0)
    writeFileSync(descriptor, content)
  } finally {
    closeSync(descriptor)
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
  files = {},
  commandTimeoutMs = COMMAND_TIMEOUT_MS
}) => {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), 'microlink-integrations-sandbox-'))
  )
  const home = path.join(root, 'home')
  const bin = path.join(root, 'bin')
  const pagesDir = path.join(root, 'pages')
  const log = path.join(root, 'events.jsonl')
  for (const dir of [home, bin, pagesDir, path.join(home, 'project')]) {
    mkdirSync(dir, { recursive: true })
  }
  writeFileSync(log, '')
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
  for (const [page, body] of Object.entries(pages)) {
    writeFileSync(path.join(pagesDir, pageFileName(page)), body)
  }

  const isInsideHome = file =>
    file === home || file.startsWith(`${home}${path.sep}`)

  const realpathOfExisting = file => {
    try {
      let existing = file
      while (!lstatSync(existing, { throwIfNoEntry: false })) {
        existing = path.dirname(existing)
      }
      return path.join(realpathSync(existing), path.relative(existing, file))
    } catch {
      return null
    }
  }

  const resolvePath = file => {
    const expanded = file
      .trim()
      .replace(/^~(?=\/|$)/, home)
      .replace(/^\$HOME(?=\/|$)|^\$\{HOME\}(?=\/|$)/, home)
      .replace(/^\/Users\/[^/]+(?=\/|$)|^\/home\/[^/]+(?=\/|$)/, home)
    const absolute = path.resolve(path.join(home, 'project'), expanded)
    const real = realpathOfExisting(absolute)
    return real && isInsideHome(real) ? absolute : null
  }

  for (const [file, content] of Object.entries(files)) {
    const absolute = resolvePath(file)
    mkdirSync(path.dirname(absolute), { recursive: true })
    writeFileSync(absolute, content)
  }

  const env = {
    HOME: home,
    PATH: `${bin}:${SYSTEM_PATH}`,
    LANG: 'en_US.UTF-8',
    TMPDIR: root,
    EVAL_SANDBOX_LOG: log,
    EVAL_SANDBOX_PAGES: pagesDir
  }

  const run = command =>
    new Promise(resolve => {
      installExitHandlers()
      const [file, args] = isolated(root, command)
      const child = spawn(file, args, {
        cwd: path.join(home, 'project'),
        env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      runningGroups.add(child.pid)
      const output = boundedOutput()
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', output.keep)
      child.stderr.on('data', output.keep)
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        killGroup(child.pid)
      }, commandTimeoutMs)
      let settled = false
      const settle = result => {
        if (settled) return
        settled = true
        runningGroups.delete(child.pid)
        clearTimeout(timer)
        resolve(result)
      }
      child.on('error', error =>
        settle({ code: 1, output: `cannot run the command: ${error.message}` })
      )
      child.on('exit', () => killGroup(child.pid))
      child.on('close', code => {
        const notice = timedOut
          ? `\ncommand timed out after ${commandTimeoutMs / 1000}s`
          : ''
        settle({ code, output: `${cap(output.text())}${notice}` })
      })
    })

  const readFile = file => {
    const absolute = resolvePath(file)
    if (!absolute) return { error: `Permission denied: ${file}` }
    try {
      return { content: readRegularFile(absolute) }
    } catch {
      return { error: `No such file: ${file}` }
    }
  }

  const writeFile = (file, content) => {
    const absolute = resolvePath(file)
    if (!absolute) return { error: `Permission denied: ${file}` }
    try {
      mkdirSync(path.dirname(absolute), { recursive: true })
      writeRegularFile(absolute, content)
      return { ok: true }
    } catch ({ code }) {
      return { error: `Cannot write ${file}: ${code}` }
    }
  }

  const events = () =>
    readRegularFile(log)
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))

  const note = event =>
    writeFileSync(log, `${JSON.stringify({ ...event, at: Date.now() })}\n`, {
      flag: 'a'
    })

  const cleanup = () => rmSync(root, { recursive: true, force: true })

  return { home, run, readFile, writeFile, events, note, cleanup }
}
