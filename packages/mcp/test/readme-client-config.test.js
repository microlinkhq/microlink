import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8')

function section (start, end) {
  return readme.slice(readme.indexOf(start), readme.indexOf(end))
}

test('VS Code examples use its native MCP configuration shape', () => {
  const vscode = section('### VS Code\n', '### Cursor\n')
  const published = section(
    'Add the published package to `.vscode/mcp.json`:',
    'For a local repository checkout'
  )
  const local = section('For a local repository checkout', '### Cursor\n')

  assert.match(vscode, /\.vscode\/mcp\.json/)
  assert.doesNotMatch(vscode, /"mcpServers":/)

  assert.match(published, /"servers":/)
  assert.match(published, /"type": "stdio"/)
  assert.match(published, /"command": "npx"/)

  assert.match(local, /"type": "stdio"/)
  assert.match(local, /"command": "node"/)
  assert.match(local, /"args": \["\/absolute\/path\/to\/mcp\/src\/index\.js"\]/)
})

test('README offers the hosted server before the local install', async () => {
  const { remotes } = JSON.parse(
    await readFile(new URL('../server.json', import.meta.url), 'utf8')
  )
  const hosted = section('## Connect by URL\n', '## Install\n')

  assert.ok(hosted.includes(remotes[0].url))
  assert.ok(readme.indexOf('## Connect by URL\n') < readme.indexOf('## Install\n'))
})

test('client examples get credentials from the dashboard, not a pasted key', () => {
  const config = section('## MCP client configuration\n', '## Usage\n')
  assert.doesNotMatch(config, /MICROLINK_API_KEY/)
  assert.match(config, /`microlink_login`/)
})

test('Cursor example keeps the portable mcpServers shape', () => {
  const cursor = section('### Cursor\n', '## Usage\n')
  assert.match(cursor, /"mcpServers":/)
})
