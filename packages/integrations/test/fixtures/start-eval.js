import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { rmSync } from 'node:fs'
import path from 'node:path'

const SANDBOX_MODULE = new URL('../../evals/sandbox.js', import.meta.url).href

const SCRIPT = `import { createSandbox } from ${JSON.stringify(SANDBOX_MODULE)}
const sandbox = createSandbox({ pages: {} })
const { output } = await sandbox.run('dirname "$TMPDIR"')
process.stdout.write(output.trim())
sandbox.run(process.env.EVAL_COMMAND)
setInterval(() => {}, 1000)`

const sandboxReportedBy = async ({ stdout }) => {
  const [dir = ''] = await Promise.race([
    once(stdout, 'data'),
    once(stdout, 'end')
  ])
  return String(dir)
}

export const startEval = async command => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', SCRIPT], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, EVAL_COMMAND: command }
  })
  const sandboxDir = await sandboxReportedBy(child)
  if (!path.basename(sandboxDir).startsWith('microlink-eval-')) {
    child.kill('SIGKILL')
    throw new Error(`the eval reported no sandbox: '${sandboxDir}'`)
  }
  const cleanup = () => {
    child.kill('SIGKILL')
    rmSync(sandboxDir, { recursive: true, force: true })
  }
  return { child, cleanup }
}
