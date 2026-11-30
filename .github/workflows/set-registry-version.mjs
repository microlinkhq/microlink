import { readFile, writeFile } from 'node:fs/promises'

const LATEST_RELEASE_URL = 'https://registry.npmjs.org/@microlink/mcp/latest'
const SERVER_PATH = 'server.json'

const withPublishedVersion = (server, { version, mcpName }) => {
  if (mcpName !== server.name) {
    throw new Error(
      `The latest @microlink/mcp on npm must have mcpName ${server.name}. Release it, then run this workflow again.`
    )
  }
  if (!version) throw new Error(`${LATEST_RELEASE_URL} has no version.`)
  return {
    ...server,
    version,
    packages: server.packages.map(pkg => ({ ...pkg, version }))
  }
}

const main = async () => {
  const response = await fetch(LATEST_RELEASE_URL)
  if (!response.ok) {
    throw new Error(`${LATEST_RELEASE_URL} returned ${response.status}.`)
  }
  const server = JSON.parse(await readFile(SERVER_PATH, 'utf8'))
  const updated = withPublishedVersion(server, await response.json())
  await writeFile(SERVER_PATH, `${JSON.stringify(updated, null, 2)}\n`)
}

main().catch(error => {
  console.error(`::error::${error.message}`)
  process.exitCode = 1
})
