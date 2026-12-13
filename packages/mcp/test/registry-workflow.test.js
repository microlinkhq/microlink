import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

const workflow = await readFile(
  new URL('../../../.github/workflows/mcp-registry.yml', import.meta.url),
  'utf8'
)

const ARCHIVE = 'mcp-publisher_linux_amd64.tar.gz'
const REGISTRY_URL = 'https://github.com/modelcontextprotocol/registry'
const VERSION = 'v1.2.3'
const DOWNLOAD_URL = `${REGISTRY_URL}/releases/download/${VERSION}/${ARCHIVE}`
const CURL = 'curl --fail --location --silent --show-error --output'

const INSTALL_COMMANDS = [
  `${CURL} ${ARCHIVE} ${DOWNLOAD_URL}`,
  `${CURL} ${ARCHIVE}.sigstore.json ${DOWNLOAD_URL}.sigstore.json`,
  `cosign verify-blob --bundle ${ARCHIVE}.sigstore.json --certificate-identity ${REGISTRY_URL}/.github/workflows/release.yml@refs/tags/${VERSION} --certificate-oidc-issuer https://token.actions.githubusercontent.com ${ARCHIVE}`,
  `tar xzf ${ARCHIVE} mcp-publisher`
]

const STUB = `#!/bin/bash
echo "$(basename "$0") $*" >> commands.log
[ "$(wc -l < commands.log)" -ne "$FAILED_COMMAND" ]
`

const runInstallStep = async (
  t,
  {
    failedCommand = 0,
    env = { MCP_PUBLISHER_VERSION: VERSION },
    extraCommand = ''
  } = {}
) => {
  const cwd = await mkdtemp(join(tmpdir(), 'registry-workflow-'))
  t.after(() => rm(cwd, { recursive: true }))
  await writeFile(join(cwd, 'commands.log'), '')
  for (const command of ['curl', 'cosign', 'tar']) {
    await writeFile(join(cwd, command), STUB, { mode: 0o755 })
  }

  const [, script] = workflow.match(/run: \|\n((?: {10}.*\n)+)/)
  const { status } = spawnSync('bash', ['-c', script + extraCommand], {
    cwd,
    env: {
      FAILED_COMMAND: String(failedCommand),
      ...env,
      PATH: [cwd, process.env.PATH].join(delimiter)
    }
  })
  const log = await readFile(join(cwd, 'commands.log'), 'utf8')
  return { status, commands: log.split('\n').filter(Boolean) }
}

test('the registry workflow runs when server.json changes on master, or by hand', () => {
  assert.match(
    workflow,
    /^on:\n {2}push:\n {4}branches:\n {6}- master\n {4}paths:\n {6}- packages\/mcp\/server\.json\n {2}workflow_dispatch:\n\n/m
  )
  assert.match(workflow, /^ {4}if: github\.ref == 'refs\/heads\/master'$/m)
  assert.doesNotMatch(workflow, /\bref:/)
})

test('releases publish one at a time, and every queued release waits its turn instead of being cancelled', () => {
  assert.match(
    workflow,
    /^concurrency:\n {2}group: mcp-registry\n {2}cancel-in-progress: false\n {2}queue: max\n\n/m
  )
  assert.equal([...workflow.matchAll(/concurrency:/g)].length, 1)
})

test('only reaches the environment when the check finds a version to publish', () => {
  const [, check] = workflow.match(/( {2}check:\n(?: {4}.*\n|\n(?= {4}))+)/)
  const [, publish] = workflow.match(/( {2}publish:\n(?: {4}.*\n)+)/)

  assert.doesNotMatch(check, /environment:|secrets/)
  assert.match(
    check,
    /^ {6}publish: \$\{\{ steps\.check\.outputs\.publish \}\}$/m
  )
  assert.match(publish, /^ {4}needs: check$/m)
  assert.match(publish, /^ {4}if: needs\.check\.outputs\.publish == 'true'$/m)
})

test('the registry workflow can only read the repository', () => {
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/m)
  assert.equal([...workflow.matchAll(/permissions:/g)].length, 1)
})

test('the registry workflow runs in the protected environment', () => {
  assert.match(workflow, /^ {4}environment: mcp-registry$/m)
})

test('only the login step can read the private key', () => {
  const [, loginStep] = workflow.match(/( {6}- name: Log in\n(?: {8}.*\n)+)/)

  assert.match(
    loginStep,
    /^ {8}env:\n {10}MCP_PRIVATE_KEY: \$\{\{ secrets\.MCP_PRIVATE_KEY \}\}$/m
  )
  assert.equal([...workflow.matchAll(/\bsecrets\b/gi)].length, 1)
})

test('the registry workflow pins its actions and mcp-publisher', () => {
  const actions = [...workflow.matchAll(/uses: (.+)@(.+)/g)]

  assert.deepEqual(
    actions.map(([, name]) => name),
    ['actions/checkout', 'actions/checkout', 'sigstore/cosign-installer']
  )
  for (const [, , ref] of actions) assert.match(ref, /^[0-9a-f]{40}$/)
  assert.match(workflow, /^ {6}MCP_PUBLISHER_VERSION: v\d+\.\d+\.\d+$/m)
})

test('the registry workflow runs its commands in order and stops at the first failed step', () => {
  assert.equal(
    [...workflow.matchAll(/^ {8}working-directory: packages\/mcp$/gm)].length,
    2
  )
  assert.deepEqual(
    [...workflow.matchAll(/ run: (.+)/g)].map(([, command]) => command),
    [
      'node ../../.github/workflows/mcp-registry-check.mjs',
      '|',
      './mcp-publisher validate',
      './mcp-publisher login http --domain microlink.io',
      './mcp-publisher publish'
    ]
  )
  assert.doesNotMatch(workflow, /continue-on-error/)
  assert.equal([...workflow.matchAll(/\bif:/g)].length, 2)
})

test('the registry workflow verifies mcp-publisher before it extracts it', async t => {
  const { status, commands } = await runInstallStep(t)

  assert.equal(status, 0)
  assert.deepEqual(commands, INSTALL_COMMANDS)
})

for (const index of INSTALL_COMMANDS.keys()) {
  test(`the install step stops when command ${index + 1} fails`, async t => {
    const { status, commands } = await runInstallStep(t, {
      failedCommand: index + 1
    })

    assert.notEqual(status, 0)
    assert.deepEqual(commands, INSTALL_COMMANDS.slice(0, index + 1))
  })
}

test('the registry workflow downloads nothing without a version', async t => {
  const { status, commands } = await runInstallStep(t, { env: {} })

  assert.notEqual(status, 0)
  assert.deepEqual(commands, [])
})

test('the install step fails when any command in a pipe fails', async t => {
  const { status, commands } = await runInstallStep(t, {
    extraCommand: 'false | true'
  })

  assert.notEqual(status, 0)
  assert.deepEqual(commands, INSTALL_COMMANDS)
})
