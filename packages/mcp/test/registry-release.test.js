import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const workflowScript = name =>
  fileURLToPath(new URL(`../../../.github/workflows/${name}`, import.meta.url))

const CHECK_SCRIPT = workflowScript('mcp-registry-check.mjs')
const REGISTRY_URL =
  'https://registry.modelcontextprotocol.io/v0.1/servers/io.microlink%2Fmcp/versions/2.0.0'
const NPM_URL = 'https://registry.npmjs.org/@microlink/mcp/2.0.0'
const NPM_POLL_ATTEMPTS = 3

const pkg = {
  name: '@microlink/mcp',
  version: '2.0.0',
  mcpName: 'io.microlink/mcp'
}

const server = {
  name: 'io.microlink/mcp',
  version: '2.0.0',
  packages: [{ identifier: '@microlink/mcp', version: '2.0.0' }]
}

const tempDir = async (t, prefix) => {
  const cwd = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(cwd, { recursive: true }))
  return cwd
}

const stubFetch = routes =>
  `data:text/javascript,${encodeURIComponent(`
    import { appendFileSync } from 'node:fs'
    const routes = ${JSON.stringify(routes)}
    const wait = globalThis.setTimeout
    globalThis.setTimeout = (fn, ms, ...args) => {
      appendFileSync('sleep.log', String(ms) + '\\n')
      return wait(fn, ms, ...args)
    }
    globalThis.fetch = async url => {
      appendFileSync('fetch.log', url + '\\n')
      const queue = routes[url]
      if (!queue) throw new Error('unexpected URL ' + url)
      const { status, body = {} } = queue.length > 1 ? queue.shift() : queue[0]
      return Response.json(body, { status })
    }
  `)}`

const runCheck = async (
  t,
  { routes, files = { 'package.json': pkg, 'server.json': server } }
) => {
  const cwd = await tempDir(t, 'registry-check-')
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(cwd, name), JSON.stringify(content))
  }
  await writeFile(join(cwd, 'fetch.log'), '')
  await writeFile(join(cwd, 'sleep.log'), '')
  await writeFile(join(cwd, 'output'), '')
  const { status, stderr } = spawnSync(
    process.execPath,
    ['--import', stubFetch(routes), CHECK_SCRIPT],
    {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        GITHUB_OUTPUT: join(cwd, 'output'),
        NPM_POLL_INTERVAL_MS: '1',
        NPM_POLL_ATTEMPTS: String(NPM_POLL_ATTEMPTS)
      }
    }
  )
  const read = async name =>
    (await readFile(join(cwd, name), 'utf8')).split('\n').filter(Boolean)
  return {
    status,
    stderr,
    output: await read('output'),
    fetched: await read('fetch.log'),
    sleeps: await read('sleep.log')
  }
}

const NOT_LISTED = { [REGISTRY_URL]: [{ status: 404 }] }
const ON_NPM = { status: 200, body: { mcpName: 'io.microlink/mcp' } }

test('skips a version the registry already lists, without waiting for npm', async t => {
  const { status, output, fetched, sleeps } = await runCheck(t, {
    routes: { [REGISTRY_URL]: [{ status: 200 }] }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['publish=false'])
  assert.deepEqual(fetched, [REGISTRY_URL])
  assert.deepEqual(sleeps, [])
})

test('publishes a new version once it is on npm', async t => {
  const { status, output, fetched, sleeps } = await runCheck(t, {
    routes: { ...NOT_LISTED, [NPM_URL]: [ON_NPM] }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['publish=true'])
  assert.deepEqual(fetched, [REGISTRY_URL, NPM_URL])
  assert.deepEqual(sleeps, [])
})

test('waits for npm when the release commit lands before the npm publish', async t => {
  const { status, output, fetched, sleeps } = await runCheck(t, {
    routes: {
      ...NOT_LISTED,
      [NPM_URL]: [{ status: 404 }, { status: 404 }, ON_NPM]
    }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['publish=true'])
  assert.deepEqual(fetched, [REGISTRY_URL, NPM_URL, NPM_URL, NPM_URL])
  assert.deepEqual(sleeps, ['1', '1'])
})

for (const [
  name,
  { routes, files, message, fetched, sleeps = [] }
] of Object.entries({
    'a version that never reaches npm': {
      routes: { ...NOT_LISTED, [NPM_URL]: [{ status: 404 }] },
      message: /did not appear on npm/,
      fetched: [REGISTRY_URL, ...Array(NPM_POLL_ATTEMPTS).fill(NPM_URL)],
      sleeps: Array(NPM_POLL_ATTEMPTS - 1).fill('1')
    },
    'an npm release with another mcpName': {
      routes: {
        ...NOT_LISTED,
        [NPM_URL]: [{ status: 200, body: { mcpName: 'io.github.someone/mcp' } }]
      },
      message: /must have mcpName io\.microlink\/mcp/,
      fetched: [REGISTRY_URL, NPM_URL]
    },
    'an npm error': {
      routes: { ...NOT_LISTED, [NPM_URL]: [{ status: 500 }] },
      message: /returned 500/,
      fetched: [REGISTRY_URL, NPM_URL]
    },
    'a registry error': {
      routes: { [REGISTRY_URL]: [{ status: 503 }] },
      message: /returned 503/,
      fetched: [REGISTRY_URL]
    },
    'a server.json behind package.json': {
      routes: {},
      files: {
        'package.json': { ...pkg, version: '2.1.0' },
        'server.json': server
      },
      message:
      /server\.json lists 2\.0\.0, 2\.0\.0 but package\.json is at 2\.1\.0/,
      fetched: []
    },
    'a server.json with another name': {
      routes: {},
      files: {
        'package.json': pkg,
        'server.json': { ...server, name: 'io.github.someone/mcp' }
      },
      message: /has mcpName io\.microlink\/mcp/,
      fetched: []
    }
  })) {
  test(`fails on ${name} and publishes nothing`, async t => {
    const result = await runCheck(t, { routes, files })

    assert.equal(result.status, 1)
    assert.match(result.stderr, /^::error::/)
    assert.match(result.stderr, message)
    assert.deepEqual(result.output, [])
    assert.deepEqual(result.fetched, fetched)
    assert.deepEqual(result.sleeps, sleeps)
  })
}

test('any one version in server.json that differs from package.json publishes nothing', async t => {
  const [npmPackage] = server.packages
  const mismatched = [
    { ...server, version: '1.9.0' },
    { ...server, packages: [{ ...npmPackage, version: '1.9.0' }] },
    {
      ...server,
      packages: [npmPackage, { ...npmPackage, version: '1.9.0' }]
    }
  ]

  for (const serverJson of mismatched) {
    const result = await runCheck(t, {
      routes: {},
      files: { 'package.json': pkg, 'server.json': serverJson }
    })

    assert.equal(result.status, 1)
    assert.match(result.stderr, /server\.json lists/)
    assert.deepEqual(result.output, [])
    assert.deepEqual(result.fetched, [])
  }
})

const versionRepo = async t => {
  const root = await tempDir(t, 'registry-sync-')
  const cwd = join(root, 'packages/mcp')
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' })

  execFileSync('mkdir', ['-p', cwd, join(root, '.github/workflows')])
  await writeFile(
    join(root, '.github/workflows/sync-server-version.mjs'),
    await readFile(workflowScript('sync-server-version.mjs'))
  )
  git('init', '-q')
  const { scripts } = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8')
  )
  return { cwd, git, scripts }
}

const readSource = async path =>
  JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'))

const writeAt = async (cwd, path, value) => {
  execFileSync('mkdir', ['-p', join(cwd, path, '..')])
  await writeFile(join(cwd, path), JSON.stringify(value))
}

test('the version lifecycle moves server.json and the MCPB manifest to the bumped version and stages both', async t => {
  const { cwd, git, scripts } = await versionRepo(t)
  const source = await readSource('server.json')
  source.version = '2.0.0'
  for (const item of source.packages) item.version = '2.0.0'
  const manifest = {
    ...(await readSource('mcpb/manifest.json')),
    version: '2.0.0'
  }
  await writeAt(cwd, 'server.json', source)
  await writeAt(cwd, 'mcpb/manifest.json', manifest)
  await writeAt(cwd, 'package.json', { ...pkg, version: '2.1.0' })

  execFileSync('sh', ['-c', scripts.version], { cwd })

  const expected = JSON.parse(JSON.stringify(source))
  expected.version = '2.1.0'
  for (const item of expected.packages) item.version = '2.1.0'
  assert.deepEqual(
    JSON.parse(await readFile(join(cwd, 'server.json'), 'utf8')),
    expected
  )
  assert.deepEqual(
    JSON.parse(await readFile(join(cwd, 'mcpb/manifest.json'), 'utf8')),
    { ...manifest, version: '2.1.0' }
  )
  assert.deepEqual(git('diff', '--cached', '--name-only').trim().split('\n'), [
    'packages/mcp/mcpb/manifest.json',
    'packages/mcp/server.json'
  ])
})

test('a failed version sync does not stage server.json', async t => {
  const { cwd, git, scripts } = await versionRepo(t)
  await writeFile(
    join(cwd, 'server.json'),
    JSON.stringify({ ...server, version: '9.9.9' })
  )
  await writeFile(join(cwd, 'package.json'), '{')

  const { status } = spawnSync('sh', ['-c', scripts.version], { cwd })

  assert.notEqual(status, 0)
  assert.equal(git('diff', '--cached', '--name-only').trim(), '')
})
