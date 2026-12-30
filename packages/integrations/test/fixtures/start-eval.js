import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import path from 'node:path'

const SANDBOX_MODULE = new URL('../../evals/sandbox.js', import.meta.url).href

const SCRIPT = `import { createSandbox } from ${JSON.stringify(SANDBOX_MODULE)}
const sandbox = createSandbox({ pages: {} })
const { output } = await sandbox.run('dirname "$TMPDIR"')
process.stdout.write(output.trim())
sandbox.run(process.env.EVAL_COMMAND)
setInterval(() => {}, 1000)`

export const startEval = command => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', SCRIPT], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, EVAL_COMMAND: command }
  })
  let sandboxDir = ''
  child.stdout.on('data', chunk => (sandboxDir += chunk))
  const cleanup = () => {
    child.kill('SIGKILL')
    assert.match(path.basename(sandboxDir), /^microlink-eval-/)
    rmSync(sandboxDir, { recursive: true, force: true })
  }
  return { child, cleanup }
}
