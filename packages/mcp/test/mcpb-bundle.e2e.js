import test from 'node:test'
import assert from 'node:assert/strict'
import { unpackExtension } from '@anthropic-ai/mcpb'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'

import { buildBundle } from '../mcpb/build.js'
import { resolveDesktopLaunch } from './mcpb-desktop-config.js'

const INVALID_API_KEY = 'mcpb-e2e-invalid-key'
const TIMEOUT_MS = 120_000

const uncachedUrl = () => `https://example.com/?mcpb-e2e=${Date.now()}`

const workDir = await mkdtemp(join(tmpdir(), 'microlink-mcpb-e2e-'))
test.after(() => rm(workDir, { recursive: true, force: true }))

const bundlePath =
  process.env.MCPB_BUNDLE ??
  (await buildBundle({ outputPath: join(workDir, 'microlink.mcpb') }))
const extensionPath = join(workDir, 'extension')
await unpackExtension({
  mcpbPath: bundlePath,
  outputDir: extensionPath,
  silent: true
})
const manifest = JSON.parse(
  await readFile(join(extensionPath, 'manifest.json'), 'utf8')
)

const bundledFiles = (
  await readdir(extensionPath, { recursive: true, withFileTypes: true })
)
  .filter(entry => entry.isFile())
  .map(entry =>
    relative(extensionPath, join(entry.parentPath, entry.name))
      .split(sep)
      .join('/')
  )

const connect = async (t, userConfig) => {
  const { args, env } = await resolveDesktopLaunch({
    manifest,
    extensionPath,
    userConfig
  })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args,
    cwd: workDir,
    env: { PATH: process.env.PATH, XDG_CONFIG_HOME: workDir, ...env },
    stderr: 'ignore'
  })
  const client = new Client({ name: 'claude-desktop-e2e', version: '1.0.0' })
  await client.connect(transport)
  t.after(() => client.close())
  return client
}

test('the bundle holds the manifest, icon, server and its production dependencies only', () => {
  for (const file of [
    'manifest.json',
    'icon.png',
    manifest.server.entry_point
  ]) {
    assert.ok(bundledFiles.includes(file), `${file} is missing`)
  }
  assert.ok(
    bundledFiles.includes(
      'server/node_modules/@modelcontextprotocol/sdk/package.json'
    )
  )
  assert.ok(
    bundledFiles.includes('server/node_modules/microlink.io/package.json')
  )

  const unexpected = bundledFiles.filter(file =>
    /^server\/node_modules\/(\.bin\/|\.package-lock\.json$)|^server\/(test|evals|mcpb)\/|node_modules\/@anthropic-ai\/mcpb\//.test(
      file
    )
  )
  assert.deepEqual(unexpected, [])
})

test(
  'the unpacked bundle starts and lists every tool in the manifest',
  { timeout: TIMEOUT_MS },
  async t => {
    const client = await connect(t)
    const { tools } = await client.listTools()

    assert.deepEqual(
      tools.map(tool => tool.name).sort(),
      manifest.tools.map(tool => tool.name).sort()
    )
    assert.equal(client.getServerVersion().version, manifest.version)
  }
)

test(
  'a tool call answers through the bundled dependencies',
  { timeout: TIMEOUT_MS },
  async t => {
    const client = await connect(t)
    const result = await client.callTool({
      name: 'microlink_docs',
      arguments: { product: 'screenshot' }
    })

    assert.equal(result.isError, false, result.content?.[0]?.text)
    assert.match(result.structuredContent.data, /screenshot/i)
  }
)

test(
  'the API key setting reaches the Microlink API',
  { timeout: TIMEOUT_MS },
  async t => {
    const client = await connect(t, { api_key: INVALID_API_KEY })
    const result = await client.callTool({
      name: 'microlink_metadata',
      arguments: { url: uncachedUrl() }
    })

    assert.equal(result.isError, true)
    assert.match(result.content[0].text, /EAUTH/)
  }
)

test(
  'an empty API key setting calls the free endpoint instead of sending a bogus key',
  { timeout: TIMEOUT_MS },
  async t => {
    const client = await connect(t)
    const result = await client.callTool({
      name: 'microlink_metadata',
      arguments: { url: uncachedUrl() }
    })

    assert.doesNotMatch(result.content[0].text, /EAUTH/)
    if (result.isError) {
      assert.match(result.content[0].text, /quota_exceeded|429/)
    } else {
      assert.match(result.structuredContent.data.title, /example/i)
    }
  }
)
