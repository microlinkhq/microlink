import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

const PACKAGE_ROOT = new URL('..', import.meta.url)
const README = readFileSync(new URL('README.md', PACKAGE_ROOT), 'utf8')
const listed = path => README.includes(`| \`${path}\` |`)

test('the README table names every source file, script and folder of the package', () => {
  const paths = [
    ...readdirSync(new URL('src', PACKAGE_ROOT)).map(file => `src/${file}`),
    ...readdirSync(new URL('scripts', PACKAGE_ROOT)).map(
      file => `scripts/${file}`
    ),
    'integrations.json',
    'test/',
    'evals/'
  ]
  assert.deepEqual(
    paths.filter(path => !listed(path)),
    []
  )
})

const unescapedPipes = line => line.replace(/\\\|/g, '').split('|').length - 1

test('every row of each README table has as many cells as its header', () => {
  for (const file of ['README.md', 'evals/README.md']) {
    const lines = readFileSync(new URL(file, PACKAGE_ROOT), 'utf8').split('\n')
    let header = null
    for (const line of lines) {
      if (!line.startsWith('|')) {
        header = null
        continue
      }
      header ??= unescapedPipes(line)
      assert.equal(
        unescapedPipes(line),
        header,
        `${file}: ${line.slice(0, 80)}`
      )
    }
  }
})
