import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const workflow = await readFile(
  new URL('../../../.github/workflows/mcp-registry.yml', import.meta.url),
  'utf8'
)

const assertInOrder = fragments => {
  const positions = fragments.map(fragment => {
    const position = workflow.indexOf(fragment)
    assert.notEqual(position, -1, `missing: ${fragment}`)
    return position
  })
  assert.deepEqual(
    positions,
    positions.toSorted((a, b) => a - b)
  )
}

test('the registry workflow only runs by hand and publishes master', () => {
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n\n/m)
  assert.match(workflow, /^ {4}if: github\.ref == 'refs\/heads\/master'$/m)
  assert.match(workflow, /^ {10}ref: refs\/heads\/master$/m)
})

test('the registry workflow can only read the repository and request an OIDC token', () => {
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/m)
  assert.match(
    workflow,
    /^ {4}permissions:\n {6}contents: read\n {6}id-token: write\n {4}\S/m
  )
})

test('the registry workflow pins every action to a commit', () => {
  const actions = [...workflow.matchAll(/uses: (.+)/g)].map(match => match[1])

  assert.ok(actions.length > 0)
  for (const action of actions) assert.match(action, /@[0-9a-f]{40}$/)
})

test('the registry workflow verifies mcp-publisher before it runs it', () => {
  assertInOrder([
    'node ../../.github/workflows/set-registry-version.mjs',
    'set -euo pipefail',
    'cosign verify-blob',
    '--certificate-identity "https://github.com/modelcontextprotocol/registry/.github/workflows/release.yml@refs/tags/',
    '--certificate-oidc-issuer "https://token.actions.githubusercontent.com"',
    'tar xzf "$archive" mcp-publisher',
    './mcp-publisher validate',
    './mcp-publisher login github-oidc',
    './mcp-publisher publish'
  ])
  assert.match(workflow, /MCP_PUBLISHER_VERSION: v\d+\.\d+\.\d+$/m)
  assert.match(
    workflow,
    /base_url=".*\/releases\/download\/\$\{MCP_PUBLISHER_VERSION\}"$/m
  )
  assert.match(
    workflow,
    /release\.yml@refs\/tags\/\$\{MCP_PUBLISHER_VERSION\}" \\$/m
  )
})

test('the registry workflow stops at the first failed step', () => {
  assert.doesNotMatch(workflow, /\|\||continue-on-error|set \+/)
  assert.equal([...workflow.matchAll(/\bif:/g)].length, 1)
  assert.doesNotMatch(workflow, /curl (?!--fail )/)
})
