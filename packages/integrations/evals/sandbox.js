import { spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const STUBBED_COMMANDS = [
  'claude',
  'codex',
  'gemini',
  'code',
  'cursor',
  'npx',
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'bunx',
  'uvx',
  'pip',
  'pip3',
  'pipx',
  'brew',
  'curl',
  'wget'
]

const STUB = fileURLToPath(new URL('./stub.js', import.meta.url))
const COMMAND_TIMEOUT_MS = 15000
const OUTPUT_LIMIT = 20000
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
const SANDBOX_EXEC = '/usr/bin/sandbox-exec'

const shellQuote = value => `'${String(value).replace(/'/g, "'\\''")}'`

const profile = root => `(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* (subpath ${JSON.stringify(
  root
)}) (subpath "/private/tmp") (literal "/dev/null") (literal "/dev/tty") (regex #"^/dev/fd/"))`

const isolated = (root, command) =>
  process.platform === 'darwin' && existsSync(SANDBOX_EXEC)
    ? [SANDBOX_EXEC, ['-p', profile(root), '/bin/bash', '-c', command]]
    : ['/bin/bash', ['-c', command]]

const cap = text =>
  text.length > OUTPUT_LIMIT
    ? `${text.slice(0, OUTPUT_LIMIT)}\n… output truncated`
    : text

export const createSandbox = ({ pages, files = {} }) => {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), 'microlink-integrations-sandbox-'))
  )
  const home = path.join(root, 'home')
  const bin = path.join(root, 'bin')
  const pagesDir = path.join(root, 'pages')
  const log = path.join(root, 'events.jsonl')
  for (const dir of [home, bin, pagesDir, path.join(home, 'project')]) { mkdirSync(dir, { recursive: true }) }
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
  for (const [page, body] of Object.entries(pages)) { writeFileSync(path.join(pagesDir, `${page.replace(/\//g, '_')}.md`), body) }

  const resolvePath = file => {
    const expanded = file
      .trim()
      .replace(/^~(?=\/|$)/, home)
      .replace(/^\$HOME(?=\/|$)|^\$\{HOME\}(?=\/|$)/, home)
      .replace(/^\/Users\/[^/]+(?=\/|$)|^\/home\/[^/]+(?=\/|$)/, home)
    const absolute = path.resolve(path.join(home, 'project'), expanded)
    return absolute === home || absolute.startsWith(`${home}${path.sep}`)
      ? absolute
      : null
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
      const [file, args] = isolated(root, command)
      const child = spawn(file, args, {
        cwd: path.join(home, 'project'),
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let output = ''
      child.stdout.on('data', chunk => {
        output += chunk
      })
      child.stderr.on('data', chunk => {
        output += chunk
      })
      const timer = setTimeout(() => child.kill('SIGKILL'), COMMAND_TIMEOUT_MS)
      child.on('close', code => {
        clearTimeout(timer)
        resolve({ code, output: cap(output) })
      })
    })

  const readFile = file => {
    const absolute = resolvePath(file)
    if (!absolute) return { error: `Permission denied: ${file}` }
    try {
      return { content: readFileSync(absolute, 'utf8') }
    } catch {
      return { error: `No such file: ${file}` }
    }
  }

  const writeFile = (file, content) => {
    const absolute = resolvePath(file)
    if (!absolute) return { error: `Permission denied: ${file}` }
    mkdirSync(path.dirname(absolute), { recursive: true })
    writeFileSync(absolute, content)
    return { ok: true }
  }

  const events = () =>
    readFileSync(log, 'utf8')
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
