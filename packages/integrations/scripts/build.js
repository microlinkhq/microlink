import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { serializeManifest } from '../src/manifest.js'

export const MANIFEST_PATH = fileURLToPath(
  new URL('../integrations.json', import.meta.url)
)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(MANIFEST_PATH, serializeManifest())
  console.log(`wrote ${MANIFEST_PATH}`)
}
