import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import { CLIENTS } from '../src/clients.js'
import { copyFor, hubCopy } from '../src/copy.js'
import { buildManifest, serializeManifest } from '../src/manifest.js'

const COMMITTED = new URL('../integrations.json', import.meta.url)

test('the committed integrations.json is what the source builds (run `pnpm build` after a change)', () => {
  assert.equal(readFileSync(COMMITTED, 'utf8'), serializeManifest())
})

test('the manifest carries every client copy and the hub copy, ready to render', () => {
  const manifest = buildManifest()
  assert.equal(manifest.version, 1)
  assert.equal(manifest.mcpServerUrl, 'https://mcp.microlink.io')
  assert.deepEqual(
    manifest.clients.map(client => client.id),
    CLIENTS.map(client => client.id)
  )
  for (const client of manifest.clients) {
    assert.equal(client.path, `/integrations/${client.id}`)
    assert.equal(client.copy, copyFor(client.id))
  }
  assert.equal(manifest.hub.copy, hubCopy())
  assert.equal(manifest.listing.capabilities.length, 17)
})

test('pnpm build writes the manifest the source builds', () => {
  const build = spawnSync(process.execPath, ['scripts/build.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8'
  })
  assert.equal(build.status, 0, build.stderr)
  assert.equal(build.stdout, `wrote ${fileURLToPath(COMMITTED)}\n`)
  assert.equal(readFileSync(COMMITTED, 'utf8'), serializeManifest())
})
