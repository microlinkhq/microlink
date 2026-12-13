import test from 'node:test'
import assert from 'node:assert/strict'
import { v0_3 as manifestSchema } from '@anthropic-ai/mcpb'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { access, readFile } from 'node:fs/promises'

import { createMicrolinkServer } from '../src/index.js'
import {
  FREE_PLAN_REQUESTS_PER_DAY,
  KEYLESS_REQUESTS_PER_DAY
} from '../src/free-tier.js'
import { resolveDesktopLaunch } from './mcpb-desktop-config.js'

const ICON_SIZE = 512
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
])
const EXTENSION_PATH = '/extensions/microlink'

const readJson = async path =>
  JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'))

const manifest = await readJson('../mcpb/manifest.json')
const pkg = await readJson('../package.json')

const listRegisteredTools = async () => {
  const [serverTransport, clientTransport] =
    InMemoryTransport.createLinkedPair()
  const server = createMicrolinkServer()
  await server.connect(serverTransport)
  const client = new Client({ name: 'mcpb-manifest-test', version: '1.0.0' })
  await client.connect(clientTransport)
  const { tools } = await client.listTools()
  await client.close()
  return tools
}

test('the manifest passes the MCPB 0.3 schema that Claude Desktop reads', () => {
  const result = manifestSchema.McpbManifestSchema.safeParse(manifest)
  assert.deepEqual(result.error?.issues ?? [], [])
  assert.equal(manifest.manifest_version, '0.3')
})

test('the manifest version, license and Node range follow package.json', () => {
  assert.equal(manifest.version, pkg.version)
  assert.equal(manifest.license, pkg.license)
  assert.equal(manifest.compatibility.runtimes.node, pkg.engines.node)
})

test('the manifest lists exactly the tools the server registers', async () => {
  const tools = await listRegisteredTools()
  const registered = new Map(tools.map(tool => [tool.name, tool.description]))

  assert.deepEqual(
    manifest.tools.map(tool => tool.name).sort(),
    [...registered.keys()].sort()
  )
  for (const { name, description } of manifest.tools) {
    assert.ok(
      registered.get(name).startsWith(description),
      `${name}: the manifest description must open the server description`
    )
  }
})

test('the entry point is the published bin, launched with the bundled node', async () => {
  const [bin] = Object.values(pkg.bin)
  assert.equal(manifest.server.type, 'node')
  assert.equal(
    manifest.server.entry_point,
    `server/${bin.replace(/^\.\//, '')}`
  )
  assert.equal(manifest.server.mcp_config.command, 'node')
  assert.deepEqual(manifest.server.mcp_config.args, [
    `\${__dirname}/${manifest.server.entry_point}`
  ])
  await access(new URL(`../${bin}`, import.meta.url))
})

test('the API key is an optional secret that reaches the server as MICROLINK_API_KEY', async () => {
  const { api_key: apiKey } = manifest.user_config
  assert.equal(apiKey.type, 'string')
  assert.equal(apiKey.sensitive, true)
  assert.equal(apiKey.required, false)

  const launch = await resolveDesktopLaunch({
    manifest,
    extensionPath: EXTENSION_PATH,
    userConfig: { api_key: 'my-key' }
  })
  assert.equal(launch.env.MICROLINK_API_KEY, 'my-key')
  assert.deepEqual(launch.args, [
    `${EXTENSION_PATH}/server/bin/microlink-mcp.js`
  ])
})

test('an empty API key setting launches keyless instead of sending the placeholder as a key', async () => {
  const launch = await resolveDesktopLaunch({
    manifest,
    extensionPath: EXTENSION_PATH
  })
  assert.equal(launch.env.MICROLINK_API_KEY, '')
})

test('the listing links point to Microlink pages and the privacy policy', () => {
  assert.deepEqual(manifest.privacy_policies, ['https://microlink.io/privacy'])
  assert.equal(manifest.author.url, 'https://microlink.io')
  assert.equal(manifest.homepage, 'https://microlink.io/integrations/mcp')
  assert.equal(`git+${manifest.repository.url}.git`, pkg.repository.url)
})

test('the listing quotes the free tier limits the server enforces', () => {
  const quoted = [
    manifest.long_description,
    manifest.user_config.api_key.description
  ].join(' ')
  const limits = [...quoted.matchAll(/(\d+) requests\/day/g)].map(([, n]) =>
    Number(n)
  )

  assert.ok(limits.length > 0)
  for (const limit of limits) {
    assert.ok(
      [KEYLESS_REQUESTS_PER_DAY, FREE_PLAN_REQUESTS_PER_DAY].includes(limit),
      `${limit} requests/day`
    )
  }
  assert.ok(quoted.includes(`${KEYLESS_REQUESTS_PER_DAY} requests/day`))
  assert.ok(quoted.includes(`${FREE_PLAN_REQUESTS_PER_DAY} requests/day`))
})

test('the icon is a 512x512 PNG', async () => {
  const icon = await readFile(
    new URL(`../mcpb/${manifest.icon}`, import.meta.url)
  )
  assert.deepEqual(icon.subarray(0, PNG_SIGNATURE.length), PNG_SIGNATURE)
  assert.equal(icon.readUInt32BE(16), ICON_SIZE)
  assert.equal(icon.readUInt32BE(20), ICON_SIZE)
})

test('the npm package does not ship the bundle sources', () => {
  assert.ok(!pkg.files.includes('mcpb'))
  assert.ok(!pkg.files.includes('dist'))
})
