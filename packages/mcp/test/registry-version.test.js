import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LATEST_RELEASE_URL = 'https://registry.npmjs.org/@microlink/mcp/latest'
const SCRIPT_PATH = fileURLToPath(
  new URL(
    '../../../.github/workflows/set-registry-version.mjs',
    import.meta.url
  )
)

const server = {
  name: 'io.github.microlinkhq/mcp',
  title: 'Microlink',
  version: '1.0.0',
  packages: [{ identifier: '@microlink/mcp', version: '1.0.0' }]
}

const release = { version: '2.0.0', mcpName: server.name }

const stubFetch = ({ status, body }) =>
  `data:text/javascript,${encodeURIComponent(`
    globalThis.fetch = async url => {
      if (url !== ${JSON.stringify(LATEST_RELEASE_URL)}) {
        throw new Error('unexpected URL ' + url)
      }
      return Response.json(${JSON.stringify(body)}, { status: ${status} })
    }
  `)}`

const linkScript = async cwd => {
  const linkedPath = join(cwd, 'set-registry-version.mjs')
  await symlink(SCRIPT_PATH, linkedPath)
  return linkedPath
}

const run = async (t, { status = 200, body, link = false }) => {
  const cwd = await mkdtemp(join(tmpdir(), 'registry-version-'))
  t.after(() => rm(cwd, { recursive: true }))
  await writeFile(join(cwd, 'server.json'), JSON.stringify(server))

  const scriptPath = link ? await linkScript(cwd) : SCRIPT_PATH
  const { status: exitCode, stderr } = spawnSync(
    process.execPath,
    ['--import', stubFetch({ status, body }), scriptPath],
    { cwd, encoding: 'utf8' }
  )
  const updated = JSON.parse(await readFile(join(cwd, 'server.json'), 'utf8'))
  return { exitCode, stderr, updated }
}

for (const link of [false, true]) {
  test(`uses the published version for the server and its package (symlinked: ${link})`, async t => {
    const { exitCode, updated } = await run(t, { body: release, link })

    assert.equal(exitCode, 0)
    assert.deepEqual(updated, {
      ...server,
      version: '2.0.0',
      packages: [{ identifier: '@microlink/mcp', version: '2.0.0' }]
    })
  })
}

for (const [name, response, message] of [
  [
    'a release without mcpName',
    { body: { version: '2.0.0' } },
    /^::error::.*must have mcpName io\.github\.microlinkhq\/mcp/
  ],
  [
    'a release with another mcpName',
    { body: { ...release, mcpName: 'io.github.someone/mcp' } },
    /^::error::.*must have mcpName io\.github\.microlinkhq\/mcp/
  ],
  [
    'a release without a version',
    { body: { mcpName: server.name } },
    /^::error::.*has no version/
  ],
  [
    'an error response',
    { status: 404, body: release },
    /^::error::.*returned 404/
  ]
]) {
  test(`rejects ${name} and leaves server.json unchanged`, async t => {
    const { exitCode, stderr, updated } = await run(t, response)

    assert.equal(exitCode, 1)
    assert.match(stderr, message)
    assert.deepEqual(updated, server)
  })
}
