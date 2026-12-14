import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HOOK = fileURLToPath(
  new URL('../evals/deny-other-tools.js', import.meta.url)
)
const BLOCK = 2

const decide = (toolName, alsoAllow = []) =>
  spawnSync(process.execPath, [HOOK, ...alsoAllow], {
    input: JSON.stringify({ tool_name: toolName, tool_input: {} }),
    encoding: 'utf8'
  })

test('the eval hook lets Microlink tools and ToolSearch run', () => {
  for (const tool of [
    'mcp__microlink__microlink_search',
    'mcp__microlink__microlink_login',
    'ToolSearch'
  ]) {
    assert.equal(decide(tool).status, 0, tool)
  }
})

test('the eval hook blocks every other tool, with a reason the agent can read', () => {
  for (const tool of [
    'Bash',
    'Read',
    'Write',
    'Edit',
    'WebFetch',
    'WebSearch',
    'Glob',
    'Agent',
    'mcp__other__navigate',
    'mcp__microlink__',
    'ToolSearchX'
  ]) {
    const result = decide(tool)
    assert.equal(result.status, BLOCK, tool)
    assert.match(result.stderr, /not available in this eval/)
  }
})

test('a byte-order mark in front of the hook input is still decided', () => {
  for (const [tool, status] of [
    ['ToolSearch', 0],
    ['mcp__microlink__microlink_search', 0],
    ['Bash', BLOCK]
  ]) {
    const result = spawnSync(process.execPath, [HOOK], {
      input: `\uFEFF${JSON.stringify({ tool_name: tool })}`,
      encoding: 'utf8'
    })
    assert.equal(result.status, status, tool)
  }
})

test('the eval hook fails closed on empty, malformed or nameless input', () => {
  for (const input of ['', 'not json', 'null', '{}', '{"tool_name": 7}']) {
    const result = spawnSync(process.execPath, [HOOK], {
      input,
      encoding: 'utf8'
    })
    assert.equal(result.status, BLOCK, JSON.stringify(input))
    assert.match(result.stderr, /Unreadable hook input/)
  }
})

test('a case can let named tools compete with Microlink, and only those', () => {
  const alsoAllow = ['WebFetch', 'WebSearch']
  for (const tool of [
    'WebFetch',
    'WebSearch',
    'mcp__microlink__microlink_markdown'
  ]) {
    assert.equal(decide(tool, alsoAllow).status, 0, tool)
  }
  for (const tool of ['Bash', 'Agent', 'WebFetchX']) {
    assert.equal(decide(tool, alsoAllow).status, BLOCK, tool)
  }
})
