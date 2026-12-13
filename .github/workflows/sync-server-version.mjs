import { readFile, writeFile } from 'node:fs/promises'

const SERVER_PATH = 'server.json'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

const { version } = await readJson('package.json')
const server = await readJson(SERVER_PATH)

const synced = {
  ...server,
  version,
  packages: server.packages.map(pkg => ({ ...pkg, version }))
}

await writeFile(SERVER_PATH, `${JSON.stringify(synced, null, 2)}\n`)
