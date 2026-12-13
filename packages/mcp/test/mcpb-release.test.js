import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const workflowFile = name =>
  fileURLToPath(new URL(`../../../.github/workflows/${name}`, import.meta.url))

const RELEASE_SCRIPT = workflowFile('mcpb-release.mjs')
const TAG = '@microlink/mcp@2.0.0'

const STUB = `#!/bin/bash
echo "$(basename "$0") $* MCPB_BUNDLE=$MCPB_BUNDLE" >> "$LOG"
if [ "$(basename "$0") $1 $2" = "gh release view" ]; then printf "%s" "$ASSETS"; exit "$VIEW_STATUS"; fi
[ "$(basename "$0") $*" != "$FAILING" ]
`

const runRelease = async (
  t,
  { assets = '', viewStatus = 0, failing = '' } = {}
) => {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), 'mcpb-release-')))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await mkdir(join(cwd, 'packages/mcp'), { recursive: true })
  await writeFile(
    join(cwd, 'packages/mcp/package.json'),
    JSON.stringify({ name: '@microlink/mcp', version: '2.0.0' })
  )
  for (const command of ['gh', 'pnpm']) {
    await writeFile(join(cwd, command), STUB, { mode: 0o755 })
  }
  const log = join(cwd, 'commands.log')
  await writeFile(log, '')

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [RELEASE_SCRIPT],
    {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: [cwd, process.env.PATH].join(delimiter),
        LOG: log,
        ASSETS: assets,
        VIEW_STATUS: String(viewStatus),
        FAILING: failing
      }
    }
  )
  const commands = (await readFile(log, 'utf8')).split('\n').filter(Boolean)
  return {
    status,
    stdout,
    stderr,
    commands,
    bundle: join(cwd, 'packages/mcp/dist/microlink.mcpb')
  }
}

test('the release workflow attaches the extension right after publishing, tested on the Node.js Claude Desktop bundles', async () => {
  const workflow = await readFile(workflowFile('main.yml'), 'utf8')
  assert.match(
    workflow,
    / {10}pnpm run release\n {6}- name: Use the Node\.js that Claude Desktop bundles\n {8}uses: actions\/setup-node@v7\n {8}with:\n {10}node-version: 24\n {6}- name: Attach the Claude Desktop extension\n {8}env:\n {10}GH_TOKEN: \$\{\{ secrets\.GH_TOKEN \}\}\n {8}run: node \.github\/workflows\/mcpb-release\.mjs\n/
  )
})

test('pull requests drive the extension on the Node.js Claude Desktop bundles before it can reach a release', async () => {
  const workflow = await readFile(workflowFile('pull_request.yml'), 'utf8')
  assert.match(
    workflow,
    / {6}- name: Use the Node\.js that Claude Desktop bundles\n {8}if: matrix\.package\.name == '@microlink\/mcp'\n {8}uses: actions\/setup-node@v7\n {8}with:\n {10}node-version: 24\n {6}- name: Test the Claude Desktop extension\n {8}if: matrix\.package\.name == '@microlink\/mcp'\n {8}run: pnpm --filter @microlink\/mcp run test:mcpb\n/
  )
})

test('builds, tests and uploads the same bundle to the release of the current version', async t => {
  const { status, commands, bundle } = await runRelease(t, {
    assets: 'other.zip\n'
  })

  assert.equal(status, 0)
  assert.deepEqual(commands, [
    `gh release view ${TAG} --json assets --jq .assets[].name MCPB_BUNDLE=`,
    'pnpm --filter @microlink/mcp run build:mcpb MCPB_BUNDLE=',
    `pnpm --filter @microlink/mcp run test:mcpb MCPB_BUNDLE=${bundle}`,
    `gh release upload ${TAG} ${bundle}#Claude Desktop extension MCPB_BUNDLE=`
  ])
})

test('skips a release that already has the extension, so reruns upload nothing', async t => {
  const { status, stdout, commands } = await runRelease(t, {
    assets: 'microlink.mcpb\n'
  })

  assert.equal(status, 0)
  assert.match(stdout, /already has microlink\.mcpb/)
  assert.equal(commands.length, 1)
})

test('uploads nothing when the bundle fails its test', async t => {
  const { status, stderr, commands } = await runRelease(t, {
    failing: 'pnpm --filter @microlink/mcp run test:mcpb'
  })

  assert.equal(status, 1)
  assert.match(stderr, /::error::/)
  assert.ok(!commands.some(command => command.startsWith('gh release upload')))
})

test('fails without building when the version has no GitHub release', async t => {
  const { status, commands } = await runRelease(t, { viewStatus: 1 })

  assert.equal(status, 1)
  assert.equal(commands.length, 1)
})
