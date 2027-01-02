import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'

const TIMEOUT_MS = 300_000
const STOP_SIGNALS = ['SIGHUP', 'SIGINT', 'SIGQUIT', 'SIGTERM']

const running = new Set()

const killGroup = child => {
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {}
}

process.on('exit', () => running.forEach(killGroup))
STOP_SIGNALS.forEach(signal => process.once(signal, () => process.exit(1)))

export const ask = (model, prompt, timeout = TIMEOUT_MS) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        '--model',
        model,
        '--tools',
        '',
        '--setting-sources',
        'project',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--system-prompt',
        'You write data sets. You answer only with the lines asked for.'
      ],
      { cwd: tmpdir(), detached: true, stdio: ['pipe', 'pipe', 'inherit'] }
    )
    running.add(child)
    const timer = setTimeout(() => killGroup(child), timeout)
    let output = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => (output += chunk))
    child.stdin.on('error', () => {})
    child.on('error', reject)
    child.on('close', code => {
      clearTimeout(timer)
      running.delete(child)
      code === 0 ? resolve(output) : reject(new Error(`claude exited ${code}`))
    })
    child.stdin.end(prompt)
  })
