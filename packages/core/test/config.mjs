import { createRequire } from 'module'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import test from 'ava'

const require = createRequire(import.meta.url)
const config = require('../bin/config')

const withConfigHome = t => {
  const previous = process.env.XDG_CONFIG_HOME
  const dir = mkdtempSync(path.join(tmpdir(), 'microlink-config-'))
  process.env.XDG_CONFIG_HOME = dir
  t.teardown(() => {
    if (previous == null) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = previous
  })
  return path.join(dir, 'microlink')
}

test.serial('a config file holding JSON null reads as no saved key', t => {
  const dir = withConfigHome(t)
  config.writeConfig({})
  writeFileSync(path.join(dir, 'config.json'), 'null')

  t.deepEqual(config.readConfig(), {})
  t.is(config.readApiKey(), undefined)
})

test.serial(
  'writeConfig replaces the file whole, private, with no temp file left',
  t => {
    const dir = withConfigHome(t)
    config.writeConfig({ apiKey: 'first_key_1234' })
    config.writeConfig({ apiKey: 'second_key_5678' })

    t.deepEqual(readdirSync(dir), ['config.json'])
    t.is(statSync(path.join(dir, 'config.json')).mode & 0o777, 0o600)
    t.deepEqual(JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')), {
      apiKey: 'second_key_5678'
    })
    t.is(config.readApiKey(), 'second_key_5678')
  }
)

test.serial('a stale temp file from a crashed write still ends private', t => {
  const dir = withConfigHome(t)
  mkdirSync(dir, { recursive: true })
  const stale = path.join(dir, `config.json.${process.pid}.tmp`)
  writeFileSync(stale, 'partial', { mode: 0o644 })

  config.writeConfig({ apiKey: 'fresh_key_1234' })

  t.is(statSync(path.join(dir, 'config.json')).mode & 0o777, 0o600)
  t.deepEqual(readdirSync(dir), ['config.json'])
})

test.serial('a failed rename removes its temp file', t => {
  const dir = withConfigHome(t)
  mkdirSync(path.join(dir, 'config.json', 'blocker'), { recursive: true })

  t.throws(() => config.writeConfig({ apiKey: 'never_saved_1234' }))

  t.deepEqual(readdirSync(dir), ['config.json'])
  t.is(config.readApiKey(), undefined)
})
