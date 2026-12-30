import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readlinkSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const pidNamespace = () => {
  try {
    return readlinkSync('/proc/self/ns/pid').replace(/\D/g, '')
  } catch {
    return 'host'
  }
}

const USER = process.getuid?.()
const ROOT = join(
  tmpdir(),
  `microlink-tests-${USER ?? 'user'}-${pidNamespace()}`
)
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
    rmSync(dir, { recursive: true, force: true })
  } catch (error) {
    process.stderr.write(`temp-dir: ${error.message}\n`)
  }
}

const assertOwned = dir => {
  const stats = lstatSync(dir)
  const isOurs = USER === undefined || stats.uid === USER
  if (!stats.isDirectory() || !isOurs) {
    throw new Error(`temp-dir: ${dir} is not a folder of this user, remove it`)
  }
}

mkdirSync(ROOT, { recursive: true })
assertOwned(ROOT)
chmodSync(ROOT, 0o700)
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
