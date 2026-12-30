import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = join(tmpdir(), `microlink-tests-${process.getuid?.() ?? 'user'}`)
const OWNED = /^(\d+)\./

const made = new Set()

const isRunning = pid => {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return error.code === 'EPERM'
  }
}

const remove = dir => {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  } catch (error) {
    process.stderr.write(`temp-dir: ${error.message}\n`)
  }
}

mkdirSync(ROOT, { recursive: true })
for (const entry of readdirSync(ROOT)) {
  const owner = OWNED.exec(entry)?.[1]
  if (owner && !isRunning(Number(owner))) remove(join(ROOT, entry))
}
process.on('exit', () => made.forEach(remove))

export const tempDir = prefix => {
  const dir = mkdtempSync(join(ROOT, `${process.pid}.${prefix}`))
  made.add(dir)
  return dir
}
