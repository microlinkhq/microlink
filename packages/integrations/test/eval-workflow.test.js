import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const workflow = readFileSync(
  new URL('../../../.github/workflows/integrations-eval.yml', import.meta.url),
  'utf8'
)

test('the eval step stops workflow commands before the model prints', () => {
  const stop = workflow.indexOf('echo "::stop-commands::$token"')
  const command = workflow.indexOf('pnpm --filter @microlink/integrations eval')
  const resume = workflow.indexOf('echo "::$token::"')
  assert.ok(stop !== -1 && command !== -1 && resume !== -1)
  assert.ok(stop < command && command < resume)
})

test('a keyed run with no packed report fails, and a run with no key does not', () => {
  assert.match(workflow, /env\.HAS_GATEWAY_KEY != 'true'/)
  assert.match(workflow, /env\.HAS_GATEWAY_KEY == 'true' && env\.REPORT == ''/)
  assert.match(workflow, /did not reach this job\."\n {10}exit 1/)
})
