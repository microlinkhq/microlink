import { appendFile, readFile } from 'node:fs/promises'
import { assertInSync } from './mcp-registry-check.mjs'

const sleep = milliseconds =>
  new Promise(resolve => globalThis.setTimeout(resolve, milliseconds))

const GATEWAY_MANIFEST_URL =
  'https://api.github.com/repos/microlinkhq/gateway/contents/dashboard/package.json?ref=master'
const NPM_REGISTRY_URL = 'https://registry.npmjs.org'
const NPM_POLL_INTERVAL_MS = Number(process.env.NPM_POLL_INTERVAL_MS ?? 20_000)
const NPM_POLL_ATTEMPTS = Number(process.env.NPM_POLL_ATTEMPTS ?? 45)
const TILDE_RANGE = /^~(\d+)\.(\d+)\.(\d+)$/
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

const parse = (pattern, value, label) => {
  const match = pattern.exec(value)
  if (!match) throw new Error(`${label} is ${value}, expected ${pattern === TILDE_RANGE ? '~X.Y.Z' : 'X.Y.Z'}.`)
  return match.slice(1).map(Number)
}

const isNewer = (version, pinned) => {
  const index = version.findIndex((part, position) => part !== pinned[position])
  return version[index] > pinned[index]
}

const fetchGatewayRange = async name => {
  const response = await fetch(GATEWAY_MANIFEST_URL, {
    headers: {
      accept: 'application/vnd.github.raw+json',
      authorization: `Bearer ${process.env.GH_TOKEN}`
    }
  })
  if (response.status !== 200) {
    throw new Error(`${GATEWAY_MANIFEST_URL} returned ${response.status}.`)
  }
  const manifest = await response.json()
  return manifest.dependencies?.[name]
}

const exactDependencies = ({ dependencies = {} }) =>
  Object.entries(dependencies)
    .filter(([, version]) => VERSION.test(version))
    .map(([name, version]) => ({ name, version }))

const waitForNpmRelease = async (
  { name, version },
  firstAttempt = 1,
  visited = new Set()
) => {
  const url = `${NPM_REGISTRY_URL}/${name}/${version}`
  if (visited.has(url)) return
  visited.add(url)
  for (let attempt = firstAttempt; attempt <= NPM_POLL_ATTEMPTS; attempt++) {
    const response = await fetch(url)
    if (response.status === 200) {
      const dependencies = exactDependencies(await response.json())
      return Promise.all(
        dependencies.map(dependency =>
          waitForNpmRelease(dependency, attempt, visited)
        )
      )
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
  const version = parse(VERSION, pkg.version, `${pkg.name} version`)
  const range = await fetchGatewayRange(pkg.name)
  const pinned = parse(TILDE_RANGE, range, `the gateway's ${pkg.name} range`)

  if (!isNewer(version, pinned)) {
    console.log(`The gateway pins ${range}, not older than ${pkg.version}.`)
    return setOutput('bump', 'false')
  }

  await waitForNpmRelease(pkg)
  await setOutput('version', pkg.version)
  await setOutput('bump', 'true')
}

main().catch(error => {
  console.error(`::error::${error.message}`)
  process.exitCode = 1
})
