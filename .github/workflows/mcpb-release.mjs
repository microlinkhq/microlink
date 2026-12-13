import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const PACKAGE_DIR = 'packages/mcp'
const ASSET_NAME = 'microlink.mcpb'
const BUNDLE_PATH = resolve(PACKAGE_DIR, 'dist', ASSET_NAME)

const run = (command, args, options = {}) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    ...options
  })

const releaseAssets = tag => {
  const output = run('gh', [
    'release',
    'view',
    tag,
    '--json',
    'assets',
    '--jq',
    '.assets[].name'
  ])
  return output.split('\n').filter(Boolean)
}

const main = async () => {
  const { name, version } = JSON.parse(
    await readFile(`${PACKAGE_DIR}/package.json`, 'utf8')
  )
  const tag = `${name}@${version}`

  if (releaseAssets(tag).includes(ASSET_NAME)) {
    console.log(`${tag} already has ${ASSET_NAME}.`)
    return
  }

  run('pnpm', ['--filter', name, 'run', 'build:mcpb'], { stdio: 'inherit' })
  run('pnpm', ['--filter', name, 'run', 'test:mcpb'], {
    stdio: 'inherit',
    env: { ...process.env, MCPB_BUNDLE: BUNDLE_PATH }
  })
  run('gh', [
    'release',
    'upload',
    tag,
    `${BUNDLE_PATH}#Claude Desktop extension`
  ])
  console.log(`Attached ${ASSET_NAME} to ${tag}.`)
}

main().catch(error => {
  console.error(`::error::${error.message}`)
  process.exitCode = 1
})
