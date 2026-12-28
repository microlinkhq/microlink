import { lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'ava'
import $ from 'tinyspawn'

const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url))

test('the published tarball ships the README', async t => {
  const { stdout } = await $('npm pack --dry-run --json --ignore-scripts', {
    cwd: PACKAGE_DIR
  })
  const [{ files }] = JSON.parse(stdout)

  t.true(files.some(({ path }) => path === 'README.md'))
  t.true(lstatSync(new URL('../README.md', import.meta.url)).isFile())
})
