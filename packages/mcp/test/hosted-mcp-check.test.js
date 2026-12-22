import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CHECK_SCRIPT = fileURLToPath(
  new URL('../../../.github/workflows/hosted-mcp-check.mjs', import.meta.url)
)
const GATEWAY_URL =
  'https://api.github.com/repos/microlinkhq/gateway/contents/dashboard/package.json?ref=master'
const NPM_URL = 'https://registry.npmjs.org/@microlink/mcp/2.0.0'
const NPM_POLL_ATTEMPTS = 3
const TOKEN = 'test-token'

const pkg = {
  name: '@microlink/mcp',
  version: '2.0.0',
  mcpName: 'io.microlink/mcp'
}

const serverFor = manifest => ({
  name: manifest.mcpName,
  version: manifest.version,
  packages: [{ identifier: manifest.name, version: manifest.version }]
})

const gatewayPins = range => ({
  status: 200,
  body: { dependencies: { '@microlink/mcp': range } }
})

const stubFetch = routes =>
  `data:text/javascript,${encodeURIComponent(`
    import { appendFileSync } from 'node:fs'
    const routes = ${JSON.stringify(routes)}
    const wait = globalThis.setTimeout
    globalThis.setTimeout = (fn, ms, ...args) => {
      appendFileSync('sleep.log', String(ms) + '\\n')
      return wait(fn, 0, ...args)
    }
    globalThis.fetch = async (url, init = {}) => {
      const headers = init.headers ?? {}
      const note = [headers.accept ? 'accept=' + headers.accept : '', headers.authorization ?? ''].filter(Boolean).join(' ')
      appendFileSync('fetch.log', url + (note ? ' ' + note : '') + '\\n')
      const queue = routes[url]
      if (!queue) throw new Error('unexpected URL ' + url)
      const { status, body = {} } = queue.length > 1 ? queue.shift() : queue[0]
      return Response.json(body, { status })
    }
  `)}`

const runCheck = async (
  t,
  { routes, manifest = pkg, server, poll = 'short', githubOutput = true }
) => {
  const cwd = await mkdtemp(join(tmpdir(), 'hosted-mcp-check-'))
  t.after(() => rm(cwd, { recursive: true }))
  await writeFile(join(cwd, 'package.json'), JSON.stringify(manifest))
  await writeFile(
    join(cwd, 'server.json'),
    JSON.stringify(server ?? serverFor(manifest))
  )
  for (const name of ['fetch.log', 'sleep.log', 'output']) {
    await writeFile(join(cwd, name), '')
  }
  const env = {
    PATH: process.env.PATH,
    GH_TOKEN: TOKEN
  }
  if (githubOutput) env.GITHUB_OUTPUT = join(cwd, 'output')
  if (poll === 'short') {
    env.NPM_POLL_INTERVAL_MS = '1'
    env.NPM_POLL_ATTEMPTS = String(NPM_POLL_ATTEMPTS)
  }
  const { status, stderr, stdout } = spawnSync(
    process.execPath,
    ['--import', stubFetch(routes), CHECK_SCRIPT],
    {
      cwd,
      encoding: 'utf8',
      env,
      timeout: 30_000
    }
  )
  const read = async name =>
    (await readFile(join(cwd, name), 'utf8')).split('\n').filter(Boolean)
  return {
    status,
    stderr,
    stdout,
    output: await read('output'),
    fetched: await read('fetch.log'),
    sleeps: await read('sleep.log')
  }
}

const GATEWAY_FETCH = `${GATEWAY_URL} accept=application/vnd.github.raw+json Bearer ${TOKEN}`
const ON_NPM = { status: 200 }

for (const range of ['~2.0.0', '~2.0.1', '~2.1.0', '~3.0.0']) {
  test(`skips the bump when the gateway already pins ${range}`, async t => {
    const { status, output, fetched } = await runCheck(t, {
      routes: { [GATEWAY_URL]: [gatewayPins(range)] }
    })

    assert.equal(status, 0)
    assert.deepEqual(output, ['bump=false'])
    assert.deepEqual(fetched, [GATEWAY_FETCH])
  })
}

for (const range of ['~1.9.9', '~1.99.0', '~0.0.1']) {
  test(`bumps a gateway that pins ${range} once the release is on npm`, async t => {
    const { status, output, fetched, sleeps } = await runCheck(t, {
      routes: { [GATEWAY_URL]: [gatewayPins(range)], [NPM_URL]: [ON_NPM] }
    })

    assert.equal(status, 0)
    assert.deepEqual(output, ['version=2.0.0', 'bump=true'])
    assert.deepEqual(fetched, [GATEWAY_FETCH, NPM_URL])
    assert.deepEqual(sleeps, [])
  })
}

test('bumps a patch release, since the gateway lockfile holds the old one', async t => {
  const { status, output } = await runCheck(t, {
    manifest: { ...pkg, version: '2.0.1' },
    routes: {
      [GATEWAY_URL]: [gatewayPins('~2.0.0')],
      'https://registry.npmjs.org/@microlink/mcp/2.0.1': [ON_NPM]
    }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['version=2.0.1', 'bump=true'])
})

const SDK_URL = 'https://registry.npmjs.org/microlink.io/1.5.0'
const FUNCTION_URL = 'https://registry.npmjs.org/@microlink/function/0.6.0'
const pins = dependencies => ({ status: 200, body: { dependencies } })
const PINS_SDK = pins({ 'microlink.io': '1.5.0', zod: '~4.6.7' })
const PINS_FUNCTION = pins({ '@microlink/function': '0.6.0' })

test('waits for every pinned package under the release, since npm serves each on its own time', async t => {
  const { status, output, fetched } = await runCheck(t, {
    routes: {
      [GATEWAY_URL]: [gatewayPins('~1.0.0')],
      [NPM_URL]: [PINS_SDK],
      [SDK_URL]: [{ status: 404 }, PINS_FUNCTION],
      [FUNCTION_URL]: [{ status: 404 }, ON_NPM]
    }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['version=2.0.0', 'bump=true'])
  assert.deepEqual(fetched, [
    GATEWAY_FETCH,
    NPM_URL,
    SDK_URL,
    SDK_URL,
    FUNCTION_URL,
    FUNCTION_URL
  ])
})

test('asks npm once for a pin that several packages share, a cycle included', async t => {
  const { status, output, fetched } = await runCheck(t, {
    routes: {
      [GATEWAY_URL]: [gatewayPins('~1.0.0')],
      [NPM_URL]: [
        pins({ 'microlink.io': '1.5.0', '@microlink/function': '0.6.0' })
      ],
      [SDK_URL]: [PINS_FUNCTION],
      [FUNCTION_URL]: [PINS_SDK]
    }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['version=2.0.0', 'bump=true'])
  assert.deepEqual(fetched, [GATEWAY_FETCH, NPM_URL, SDK_URL, FUNCTION_URL])
})

test('shares one poll budget with the pinned packages, so the job does not time out', async t => {
  const { status, output, sleeps, stderr } = await runCheck(t, {
    routes: {
      [GATEWAY_URL]: [gatewayPins('~1.0.0')],
      [NPM_URL]: [PINS_SDK],
      [SDK_URL]: [{ status: 404 }, { status: 404 }, PINS_FUNCTION],
      [FUNCTION_URL]: [{ status: 404 }, ON_NPM]
    }
  })

  assert.equal(status, 1)
  assert.deepEqual(output, [])
  assert.equal(sleeps.length, NPM_POLL_ATTEMPTS - 1)
  assert.match(stderr, /::error::@microlink\/function@0\.6\.0 did not appear/)
})

test('does not bump when npm fails on a pinned package', async t => {
  const { status, output, stderr } = await runCheck(t, {
    routes: {
      [GATEWAY_URL]: [gatewayPins('~1.0.0')],
      [NPM_URL]: [PINS_SDK],
      [SDK_URL]: [{ status: 500 }]
    }
  })

  assert.equal(status, 1)
  assert.deepEqual(output, [])
  assert.match(stderr, /::error::\S+microlink\.io\/1\.5\.0 returned 500/)
})

test('waits for npm when the release commit lands before the npm publish', async t => {
  const { status, output, fetched, sleeps } = await runCheck(t, {
    routes: {
      [GATEWAY_URL]: [gatewayPins('~1.0.0')],
      [NPM_URL]: [{ status: 404 }, { status: 404 }, ON_NPM]
    }
  })

  assert.equal(status, 0)
  assert.deepEqual(output, ['version=2.0.0', 'bump=true'])
  assert.deepEqual(fetched, [GATEWAY_FETCH, NPM_URL, NPM_URL, NPM_URL])
  assert.deepEqual(sleeps, ['1', '1'])
})

for (const [
  name,
  { routes, manifest, server, message, sleeps = [] }
] of Object.entries({
    'a gateway manifest it cannot read': {
      routes: { [GATEWAY_URL]: [{ status: 404 }] },
      message: /returned 404/
    },
    'a gateway that pins a caret range': {
      routes: { [GATEWAY_URL]: [gatewayPins('^1.0.0')] },
      message: /range is \^1\.0\.0, expected ~X\.Y\.Z/
    },
    'a gateway without the dependency': {
      routes: { [GATEWAY_URL]: [{ status: 200, body: { dependencies: {} } }] },
      message: /range is undefined/
    },
    'a gateway manifest without dependencies': {
      routes: { [GATEWAY_URL]: [{ status: 200, body: {} }] },
      message: /range is undefined/
    },
    'a prerelease version': {
      manifest: { ...pkg, version: '2.0.0-beta.1' },
      routes: { [GATEWAY_URL]: [gatewayPins('~1.0.0')] },
      message: /version is 2\.0\.0-beta\.1, expected X\.Y\.Z/
    },
    'a version that never reaches npm': {
      routes: {
        [GATEWAY_URL]: [gatewayPins('~1.0.0')],
        [NPM_URL]: [{ status: 404 }]
      },
      message: /did not appear on npm/,
      sleeps: Array(NPM_POLL_ATTEMPTS - 1).fill('1')
    },
    'an npm error': {
      routes: {
        [GATEWAY_URL]: [gatewayPins('~1.0.0')],
        [NPM_URL]: [{ status: 500 }]
      },
      message: /returned 500/
    },
    'a server.json with another name': {
      routes: {},
      server: { ...serverFor(pkg), name: 'io.github.someone/mcp' },
      message:
      /server\.json is named io\.github\.someone\/mcp but package\.json has mcpName io\.microlink\/mcp/
    }
  })) {
  test(`fails on ${name}, without a bump output`, async t => {
    const result = await runCheck(t, { routes, manifest, server })

    assert.equal(result.status, 1)
    assert.match(result.stderr, message)
    assert.deepEqual(result.output, [])
    assert.deepEqual(result.sleeps, sleeps)
  })
}

test('any one version in server.json that differs from package.json bumps nothing', async t => {
  const mismatched = [
    { ...serverFor(pkg), version: '1.9.0' },
    { ...serverFor(pkg), packages: [{ version: '1.9.0' }] },
    {
      ...serverFor(pkg),
      packages: [{ version: pkg.version }, { version: '1.9.0' }]
    }
  ]

  for (const server of mismatched) {
    const result = await runCheck(t, { routes: {}, server })

    assert.equal(result.status, 1)
    assert.match(result.stderr, /server\.json lists/)
    assert.deepEqual(result.output, [])
    assert.deepEqual(result.fetched, [])
  }
})

test('polls npm for the default fifteen minute budget when the environment does not shorten it', async t => {
  const { status, stderr, output, sleeps } = await runCheck(t, {
    poll: 'default',
    routes: {
      [GATEWAY_URL]: [gatewayPins('~1.0.0')],
      [NPM_URL]: [{ status: 404 }]
    }
  })

  assert.equal(status, 1)
  assert.match(stderr, /did not appear on npm/)
  assert.deepEqual(output, [])
  assert.deepEqual(sleeps, Array(44).fill('20000'))
})

test('records a skipped bump on stdout when no output file is configured', async t => {
  const { status, stdout, output } = await runCheck(t, {
    githubOutput: false,
    routes: { [GATEWAY_URL]: [gatewayPins('~2.0.0')] }
  })

  assert.equal(status, 0)
  assert.match(stdout, /^bump=false$/m)
  assert.deepEqual(output, [])
})
