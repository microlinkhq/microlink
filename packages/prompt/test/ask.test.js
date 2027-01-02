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

const askWith = dir =>
  spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { ask } = await import(${JSON.stringify(ASK)})
       ask('sonnet', 'a prompt').then(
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

  test(
    'stopping the script stops every process Claude started',
    { timeout: WAIT_MS * 2 },
    async () => {
      const dir = stubClaude(
        'sleep 60 &\necho $! > "$(dirname "$0")/pid"\nwait'
      )
      const pidFile = join(dir, 'pid')
      const child = askWith(dir)
      await until(() => existsSync(pidFile) && readFileSync(pidFile).length > 1)
      const pid = Number(readFileSync(pidFile, 'utf8'))
      child.kill('SIGINT')
      await until(() => !isAlive(pid))
      expect(isAlive(pid)).toBe(false)
    }
  )
})
