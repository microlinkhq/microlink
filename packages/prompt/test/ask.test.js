import { spawn } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

import { tempDir } from '../../../test/temp-dir.mjs'

const ASK = fileURLToPath(new URL('../model/ask.mjs', import.meta.url))
const WAIT_MS = 20_000

const stubClaude = script => {
  const dir = tempDir('ask-')
  const file = join(dir, 'claude')
  writeFileSync(file, `#!/bin/sh\n${script}\n`)
  chmodSync(file, 0o755)
  return dir
}

const askWith = (dir, ...rest) =>
  spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { ask } = await import(${JSON.stringify(ASK)})
       ask('sonnet', 'a prompt', ...${JSON.stringify(rest)}).then(
         answer => process.stdout.write(answer),
         error => process.stdout.write(error.message)
       )`
    ],
    { env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` } }
  )

const outputOf = child =>
  new Promise(resolve => {
    let output = ''
    child.stdout.on('data', chunk => (output += chunk))
    child.on('close', () => resolve(output))
  })

const until = async check => {
  const end = Date.now() + WAIT_MS
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

const isAlive = pid => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

describe('asking local Claude', () => {
  test('answers what it prints for the prompt', async () => {
    expect(await outputOf(askWith(stubClaude('cat')))).toBe('a prompt')
  })

  test('says how it failed', async () => {
    expect(await outputOf(askWith(stubClaude('exit 3')))).toBe(
      'claude exited 3'
    )
  })

  const startSlow = async (...rest) => {
    const dir = stubClaude('sleep 60 &\necho $! > "$(dirname "$0")/pid"\nwait')
    const pidFile = join(dir, 'pid')
    const child = askWith(dir, ...rest)
    const output = outputOf(child)
    await until(() => existsSync(pidFile) && readFileSync(pidFile).length > 1)
    return { child, output, pid: Number(readFileSync(pidFile, 'utf8')) }
  }

  test.each(['SIGHUP', 'SIGINT', 'SIGQUIT', 'SIGTERM'])(
    'stopping the script with %s stops every process Claude started',
    { timeout: WAIT_MS * 2 },
    async signal => {
      const { child, output, pid } = await startSlow()
      child.kill(signal)
      await output
      await until(() => !isAlive(pid))
      expect(child.exitCode).toBe(1)
    }
  )

  test(
    'an answer that takes too long stops every process Claude started',
    { timeout: WAIT_MS * 2 },
    async () => {
      const { output, pid } = await startSlow(2000)
      expect(await output).toBe('claude exited null')
      await until(() => !isAlive(pid))
    }
  )
})
