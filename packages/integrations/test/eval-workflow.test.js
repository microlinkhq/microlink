import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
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

const CONFINED =
  /pnpm --filter @microlink\/integrations eval|exec c8 pnpm test|pnpm --recursive --workspace-concurrency=1 test/

test('bubblewrap is installed before every command that confines a shell', () => {
  const dir = new URL('../../../.github/workflows/', import.meta.url)
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.yml')) continue
    const text = readFileSync(new URL(name, dir), 'utf8')
    for (const job of text.split(/^ {2}(?=\S)/m).slice(1)) {
      const command = job.search(CONFINED)
      if (command === -1) continue
      const setup = job.indexOf('uses: ./.github/actions/setup-bubblewrap')
      assert.ok(setup !== -1 && setup < command, name)
      const step = job.slice(job.lastIndexOf('- name:', setup), setup)
      if (job.includes('exec c8 pnpm test')) {
        assert.match(
          step,
          /if: matrix\.package\.name == '@microlink\/integrations'/
        )
      }
      if (job.includes('pnpm --recursive --workspace-concurrency=1 test')) {
        assert.doesNotMatch(step, /matrix\.package\.name/)
      }
      if (job.includes('pnpm --filter @microlink/integrations eval')) {
        assert.match(step, /if: env\.HAS_GATEWAY_KEY == 'true'/)
      }
    }
  }
})

test('eval checkouts do not persist credentials', () => {
  const checkouts = workflow.match(/uses: actions\/checkout@v7/g) ?? []
  const flags = workflow.match(/persist-credentials: false/g) ?? []
  assert.equal(flags.length, checkouts.length)
  assert.ok(checkouts.length >= 2)
})
