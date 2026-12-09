import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const configFile = () =>
  join(process.env.XDG_CONFIG_HOME, 'microlink', 'config.json')

export function savedApiKey () {
  try {
    return JSON.parse(readFileSync(configFile(), 'utf8')).apiKey
  } catch {
    return undefined
  }
}

export function writeSavedApiKey (apiKey) {
  mkdirSync(dirname(configFile()), { recursive: true })
  writeFileSync(configFile(), JSON.stringify({ apiKey }))
}
