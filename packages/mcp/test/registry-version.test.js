import test from 'node:test'
import assert from 'node:assert/strict'

import { withPublishedVersion } from '../../../.github/workflows/set-registry-version.mjs'

const server = {
  name: 'io.github.microlinkhq/mcp',
  title: 'Microlink',
  version: '1.0.0',
  packages: [{ identifier: '@microlink/mcp', version: '1.0.0' }]
}

test('uses the published version for the server and its package', () => {
  assert.deepEqual(
    withPublishedVersion(server, { version: '2.0.0', mcpName: server.name }),
    {
      ...server,
      version: '2.0.0',
      packages: [{ identifier: '@microlink/mcp', version: '2.0.0' }]
    }
  )
})

test('rejects a release without mcpName', () => {
  assert.throws(
    () => withPublishedVersion(server, { version: '2.0.0' }),
    /must have mcpName io\.github\.microlinkhq\/mcp/
  )
})

test('rejects a release with another mcpName', () => {
  assert.throws(
    () =>
      withPublishedVersion(server, {
        version: '2.0.0',
        mcpName: 'io.github.someone/mcp'
      }),
    /must have mcpName io\.github\.microlinkhq\/mcp/
  )
})
