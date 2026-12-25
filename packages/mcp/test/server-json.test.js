import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const REGISTRY_DESCRIPTION_MAX_LENGTH = 100

const readJson = async path =>
  JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'))

test('server.json describes the npm package', async () => {
  const pkg = await readJson('../package.json')
  const server = await readJson('../server.json')
  const [npmPackage] = server.packages

  assert.equal(
    server.$schema,
    'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json'
  )
  assert.equal(server.name, 'io.microlink/mcp')
  assert.equal(server.title, 'Microlink')
  assert.equal(server.repository.source, 'github')
  assert.equal(server.websiteUrl, 'https://microlink.io/integrations/mcp')
  assert.equal(server.name, pkg.mcpName)
  assert.equal(server.repository.subfolder, pkg.repository.directory)
  assert.equal(pkg.repository.url, `git+${server.repository.url}.git`)
  assert.equal(npmPackage.identifier, pkg.name)
  assert.equal(npmPackage.registryType, 'npm')
  assert.equal(npmPackage.transport.type, 'stdio')
  assert.equal(server.version, pkg.version)
  assert.equal(npmPackage.version, pkg.version)
  assert.ok(server.description.length <= REGISTRY_DESCRIPTION_MAX_LENGTH)
})

test('server.json asks for the API key as an optional secret', async () => {
  const server = await readJson('../server.json')
  const [apiKey] = server.packages[0].environmentVariables

  assert.equal(apiKey.name, 'MICROLINK_API_KEY')
  assert.equal(apiKey.isRequired, false)
  assert.equal(apiKey.isSecret, true)
})

test('server.json lists the npm package and the hosted server', async () => {
  const server = await readJson('../server.json')
  const { mcpServerUrl } = await readJson(
    '../../integrations/integrations.json'
  )

  assert.deepEqual(server.remotes, [
    { type: 'streamable-http', url: mcpServerUrl }
  ])
  assert.deepEqual(
    server.packages.map(({ transport }) => transport.type),
    ['stdio']
  )
})
