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
