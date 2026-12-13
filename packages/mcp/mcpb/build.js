import { packExtension } from '@anthropic-ai/mcpb'
import { execFileSync } from 'node:child_process'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const BUNDLE_SOURCE_DIR = dirname(fileURLToPath(import.meta.url))
const PACKAGE_DIR = join(BUNDLE_SOURCE_DIR, '..')
const SERVER_DIR = 'server'

export const BUNDLE_PATH = join(PACKAGE_DIR, 'dist', 'microlink.mcpb')

const BUNDLE_IGNORE = [
  `${SERVER_DIR}/node_modules/.bin/`,
  `${SERVER_DIR}/node_modules/.package-lock.json`
]

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

const assertVersionInSync = (manifest, pkg) => {
  if (manifest.version !== pkg.version) {
    throw new Error(
      `mcpb/manifest.json is at ${manifest.version} but package.json is at ${pkg.version}. Run node ../../.github/workflows/sync-server-version.mjs in packages/mcp.`
    )
  }
}

const run = (command, args, cwd) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  })

const readWorkspacePackages = async () => {
  const projects = JSON.parse(
    run('pnpm', ['ls', '--recursive', '--depth', '-1', '--json'], PACKAGE_DIR)
  )
  const packages = new Map()
  for (const { name, path } of projects) {
    const { dependencies = {} } = await readJson(join(path, 'package.json'))
    packages.set(name, { dir: path, dependencies })
  }
  return packages
}

export const workspaceDependencies = (name, packages, found = new Set()) => {
  for (const [dependency, range] of Object.entries(
    packages.get(name).dependencies
  )) {
    if (!range.startsWith('workspace:') || found.has(dependency)) continue
    found.add(dependency)
    workspaceDependencies(dependency, packages, found)
  }
  return found
}

const packWorkspacePackage = (dir, destination) =>
  JSON.parse(
    run(
      'pnpm',
      [
        'pack',
        '--json',
        '--config.ignore-scripts=true',
        '--pack-destination',
        destination
      ],
      dir
    )
  ).filename

const deployServer = async (pkg, stagingDir) => {
  const tarballsDir = await mkdtemp(join(tmpdir(), 'microlink-mcpb-tarballs-'))
  try {
    const packages = await readWorkspacePackages()
    const serverTarball = packWorkspacePackage(PACKAGE_DIR, tarballsDir)
    const dependencyTarballs = [
      ...workspaceDependencies(pkg.name, packages)
    ].map(name => packWorkspacePackage(packages.get(name).dir, tarballsDir))
    const serverDir = join(stagingDir, SERVER_DIR)
    await mkdir(serverDir)
    run('tar', ['xzf', serverTarball, '--strip-components=1', '-C', serverDir])
    run(
      'npm',
      [
        'install',
        '--omit=dev',
        '--ignore-scripts',
        '--install-links',
        '--no-save',
        '--no-package-lock',
        '--no-audit',
        '--no-fund',
        ...dependencyTarballs
      ],
      serverDir
    )
  } finally {
    await rm(tarballsDir, { recursive: true, force: true })
  }
}

const stageBundle = async (manifest, pkg, stagingDir) => {
  await deployServer(pkg, stagingDir)
  for (const file of ['manifest.json', manifest.icon]) {
    await copyFile(join(BUNDLE_SOURCE_DIR, file), join(stagingDir, file))
  }
  await writeFile(
    join(stagingDir, '.mcpbignore'),
    `${BUNDLE_IGNORE.join('\n')}\n`
  )
}

export async function buildBundle ({ outputPath = BUNDLE_PATH } = {}) {
  const pkg = await readJson(join(PACKAGE_DIR, 'package.json'))
  const manifest = await readJson(join(BUNDLE_SOURCE_DIR, 'manifest.json'))
  assertVersionInSync(manifest, pkg)

  const stagingDir = await mkdtemp(join(tmpdir(), 'microlink-mcpb-'))
  try {
    await stageBundle(manifest, pkg, stagingDir)
    await mkdir(dirname(outputPath), { recursive: true })
    const packed = await packExtension({
      extensionPath: stagingDir,
      outputPath,
      silent: true
    })
    if (!packed) throw new Error('mcpb pack rejected the bundle.')
    return outputPath
  } finally {
    await rm(stagingDir, { recursive: true, force: true })
  }
}

const isEntryPoint = process.argv[1] === fileURLToPath(import.meta.url)

if (isEntryPoint) {
  buildBundle()
    .then(path => console.log(`Built ${relative(process.cwd(), path)}`))
    .catch(error => {
      console.error(error.message)
      process.exitCode = 1
    })
}
