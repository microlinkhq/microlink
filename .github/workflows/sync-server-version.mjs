import { readFile, writeFile } from 'node:fs/promises'

const SERVER_PATH = 'server.json'
const MANIFEST_PATH = 'mcpb/manifest.json'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const writeJson = (path, value) =>
  writeFile(path, `${JSON.stringify(value, null, 2)}\n`)

const { version } = await readJson('package.json')
const server = await readJson(SERVER_PATH)
const manifest = await readJson(MANIFEST_PATH)

await writeJson(SERVER_PATH, {
  ...server,
  version,
  packages: server.packages.map(pkg => ({ ...pkg, version }))
})
await writeJson(MANIFEST_PATH, { ...manifest, version })
