import { appendFile, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const sleep = milliseconds =>
  new Promise(resolve => globalThis.setTimeout(resolve, milliseconds))

const MCP_REGISTRY_URL = 'https://registry.modelcontextprotocol.io'
const NPM_REGISTRY_URL = 'https://registry.npmjs.org'
const NPM_POLL_INTERVAL_MS = Number(process.env.NPM_POLL_INTERVAL_MS ?? 20_000)
const NPM_POLL_ATTEMPTS = Number(process.env.NPM_POLL_ATTEMPTS ?? 45)

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

export const assertInSync = (server, pkg) => {
  const versions = [server.version, ...server.packages.map(it => it.version)]
  if (versions.some(version => version !== pkg.version)) {
    throw new Error(
      `server.json lists ${versions.join(', ')} but package.json is at ${pkg.version}. Run node ../../.github/workflows/sync-server-version.mjs in packages/mcp.`
    )
  }
  if (server.name !== pkg.mcpName) {
    throw new Error(
      `server.json is named ${server.name} but package.json has mcpName ${pkg.mcpName}.`
    )
  }
}

const isListed = async ({ name, version }) => {
  const url = `${MCP_REGISTRY_URL}/v0.1/servers/${encodeURIComponent(name)}/versions/${version}`
  const response = await fetch(url)
  if (response.status === 200) return true
  if (response.status === 404) return false
  throw new Error(`${url} returned ${response.status}.`)
}

const waitForNpmRelease = async ({ name, version, mcpName }) => {
  const url = `${NPM_REGISTRY_URL}/${name}/${version}`
  for (let attempt = 1; attempt <= NPM_POLL_ATTEMPTS; attempt++) {
    const response = await fetch(url)
    if (response.status === 200) {
      const release = await response.json()
      if (release.mcpName !== mcpName) {
        throw new Error(
          `${name}@${version} on npm must have mcpName ${mcpName}, it has ${release.mcpName}.`
        )
      }
      return
    }
    if (response.status !== 404) {
      throw new Error(`${url} returned ${response.status}.`)
    }
    console.log(
      `${name}@${version} is not on npm yet (attempt ${attempt}/${NPM_POLL_ATTEMPTS}).`
    )
    if (attempt < NPM_POLL_ATTEMPTS) await sleep(NPM_POLL_INTERVAL_MS)
  }
  throw new Error(`${name}@${version} did not appear on npm.`)
}

const setOutput = async (key, value) => {
  console.log(`${key}=${value}`)
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `${key}=${value}\n`)
  }
}

const main = async () => {
  const pkg = await readJson('package.json')
  const server = await readJson('server.json')
  assertInSync(server, pkg)

  if (await isListed(server)) {
    console.log(`${server.name}@${server.version} is already listed.`)
    return setOutput('publish', 'false')
  }

  await waitForNpmRelease(pkg)
  await setOutput('publish', 'true')
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  main().catch(error => {
    console.error(`::error::${error.message}`)
    process.exitCode = 1
  })
}
