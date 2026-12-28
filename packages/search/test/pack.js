'use strict'

const { lstatSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { default: test } = require('ava')
const $ = require('tinyspawn')

const PACKAGE_DIR = join(__dirname, '..')
const README = join(PACKAGE_DIR, 'README.md')

test('the published tarball ships the README', async t => {
  const { stdout } = await $('npm pack --dry-run --json --ignore-scripts', {
    cwd: PACKAGE_DIR
  })
  const [{ files }] = JSON.parse(stdout)

  t.true(files.some(({ path }) => path === 'README.md'))
  t.true(lstatSync(README).isFile())
})

test('the npm README matches the one the docs site serves', t => {
  t.is(
    readFileSync(README, 'utf8'),
    readFileSync(join(PACKAGE_DIR, 'docs/README.md'), 'utf8')
  )
})
