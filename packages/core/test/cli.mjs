import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import { spawn } from 'child_process'
import {
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  lstatSync,
  readlinkSync,
  realpathSync,
  symlinkSync,
  readdirSync,
  rmSync
} from 'fs'
import http from 'http'
import path from 'path'
import $ from 'tinyspawn'
import test from 'ava'
import { tempDir } from '../../../test/temp-dir.mjs'

const require = createRequire(import.meta.url)
const run = require('../bin/run')

const bin = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/index.js'
)

test('prints help with no arguments', async t => {
  const { stdout } = await $('node', [bin])
  t.true(stdout.includes('Usage'))
  t.true(stdout.includes('markdown'))
  t.true(stdout.includes('--endpoint'))
  t.true(stdout.includes('buy'))
  t.true(stdout.includes('login'))
  t.true(stdout.includes('logout'))
  t.true(stdout.includes('setup'))
  t.true(stdout.includes('<product> docs'))
})

test('help command matches --help', async t => {
  const { stdout: help } = await $('node', [bin, 'help'])
  const { stdout: flag } = await $('node', [bin, '--help'])
  t.is(help, flag)
})

test('help <product> matches product --help', async t => {
  const { stdout: help } = await $('node', [bin, 'help', 'screenshot'])
  const { stdout: flag } = await $('node', [bin, 'screenshot', '--help'])
  t.is(help, flag)
})

test('prints command help for buy', async t => {
  const { stdout } = await $('node', [bin, 'buy', '--help'])
  t.true(stdout.includes('buy'))
  t.true(stdout.includes('Buy a Microlink API key'))
  t.true(stdout.includes('--plan'))
  t.false(stdout.includes('--email'))
  t.false(stdout.includes('Products'))
})

test('prints command help for login', async t => {
  const { stdout } = await $('node', [bin, 'login', '--help'])
  t.true(stdout.includes('login'))
  t.true(stdout.includes('Save an API key'))
  t.false(stdout.includes('Products'))
})

test('prints command help for logout', async t => {
  const { stdout } = await $('node', [bin, 'logout', '--help'])
  t.true(stdout.includes('logout'))
  t.true(stdout.includes('Remove the saved API key'))
})

test('product help includes the docs usage', async t => {
  const { stdout } = await $('node', [bin, 'markdown', '--help'])
  t.true(stdout.includes('markdown docs'))
  t.true(stdout.includes('print the docs page'))
})

test('prints command help for a product with no url', async t => {
  const { stdout } = await $('node', [bin, 'metadata'])
  t.true(stdout.includes('metadata <url>'))
  t.true(stdout.includes('--palette'))
  t.true(stdout.includes('--waitUntil'))
})

test('prints command help for product --help', async t => {
  const { stdout } = await $('node', [bin, 'screenshot', '--help'])
  t.true(stdout.includes('screenshot <url>'))
  t.true(stdout.includes('--fullPage'))
  t.false(stdout.includes('Products'))
})

test('search help documents html, markdown, limit, and page flags', async t => {
  const { stdout } = await $('node', [bin, 'search', '--help'])
  t.true(stdout.includes('search <query>'))
  t.true(stdout.includes('--html'))
  t.true(stdout.includes('--markdown'))
  t.true(stdout.includes('--limit'))
  t.true(stdout.includes('--page'))
})

test('search help documents the detach flags', async t => {
  const { stdout } = await $('node', [bin, 'search', '--help'])
  t.true(stdout.includes('--detach '))
  t.true(stdout.includes('--detach.webhook <url>'))
})

test('search help documents the date and domain filters', async t => {
  const { stdout } = await $('node', [bin, 'search', '--help'])
  for (const flag of ['--from', '--to', '--include', '--exclude']) {
    t.regex(stdout, new RegExp(`^\\s*${flag}\\s`, 'm'))
  }
})

test('prints command help for --help before the product', async t => {
  const { stdout } = await $('node', [bin, '--help', 'screenshot'])
  t.true(stdout.includes('screenshot <url>'))
  t.true(stdout.includes('--fullPage'))
  t.false(stdout.includes('Products'))
})

test('fails on unknown commands', async t => {
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'nope', 'https://example.com'])
  )
  t.true(error.stderr.includes('Unknown command'))

  const { endpoint, seen } = await listenSuccess(t)
  const lone = await t.throwsAsync(() =>
    $('node', [bin, 'nope', '--endpoint', endpoint])
  )
  t.true(lone.stderr.includes('Unknown command'))
  t.is(seen.header, null)
})

test('fail footer prints FAIL on stderr', async t => {
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'extract', 'https://example.com', '--data', '{'])
  )
  t.true(error.stderr.includes('FAIL'), error.stderr)
  t.true(error.stderr.includes('Invalid --data JSON'), error.stderr)
})

test('url without a product runs metadata', async t => {
  const { stdout, stderr } = await $('node', [bin, 'https://example.com'])
  const payload = JSON.parse(stdout)
  t.is(payload.status, 'success')
  t.truthy(payload.data.title)
  t.truthy(payload.data.url)
  t.false(stdout.includes('SUCCESS'))
  t.true(stderr.includes('SUCCESS'))
})

test('url without protocol is treated as https', async t => {
  const { endpoint } = await listenSuccess(t)
  const encoded = encodeURIComponent('https://example.com')

  const bare = await $('node', [
    bin,
    'example.com',
    '--endpoint',
    endpoint,
    '--trace'
  ])
  t.true(JSON.parse(bare.stdout).request.url.includes(encoded))

  const product = await $('node', [
    bin,
    'metadata',
    'example.com',
    '--endpoint',
    endpoint,
    '--trace'
  ])
  t.true(JSON.parse(product.stdout).request.url.includes(encoded))

  const hostPort = await $('node', [
    bin,
    'localhost:3000',
    '--endpoint',
    endpoint,
    '--trace'
  ])
  t.true(
    JSON.parse(hostPort.stdout).request.url.includes(
      encodeURIComponent('https://localhost:3000')
    )
  )
})

test('trace prints request and response payload', async t => {
  const { stdout, stderr } = await $('node', [
    bin,
    'https://example.com',
    '--trace'
  ])
  const payload = JSON.parse(stdout)
  t.truthy(payload.request.url)
  t.truthy(payload.request.headers)
  t.truthy(payload.response)
  t.false(stderr.includes('SUCCESS'))
})

test('http.header flags go to the HTTP layer', async t => {
  const { stdout } = await $('node', [
    bin,
    'https://example.com',
    '--trace',
    '--http.header.authorization',
    'Bearer test'
  ])
  const payload = JSON.parse(stdout)
  t.is(payload.request.headers.authorization, 'Beare…')
  t.false(payload.request.url.includes('authorization'))
})

test('markdown flags reach the markdown rule', async t => {
  let requestUrl
  const server = http.createServer((req, res) => {
    requestUrl = new URL(req.url, 'http://localhost')
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ status: 'success', data: { markdown: '# Hi' } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  const { stdout } = await $('node', [
    bin,
    'markdown',
    'https://example.com',
    '--endpoint',
    `http://127.0.0.1:${server.address().port}`,
    '--exclude=nav,footer',
    '--no-toc',
    '--no-images',
    '--no-links'
  ])
  t.true(stdout.includes('# Hi'))
  const params = requestUrl.searchParams
  t.is(params.get('data.markdown.attr'), 'markdown')
  t.is(params.get('data.markdown.exclude'), 'nav,footer')
  t.is(params.get('data.markdown.toc'), 'false')
  t.is(params.get('data.markdown.images'), 'false')
  t.is(params.get('data.markdown.links'), 'false')
  t.is(params.get('toc'), null)
})

const serveChunks = async (t, chunks) => {
  const requests = []
  const server = http.createServer((req, res) => {
    requests.push(new URL(req.url, 'http://localhost').searchParams)
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ status: 'success', data: { markdown: chunks } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  return { requests, endpoint: `http://127.0.0.1:${server.address().port}` }
}

test('chunk flags reach the markdown rule and the chunks print as JSON', async t => {
  const chunks = [{ text: '# Hi', tokens: 2, headings: ['Hi'] }]
  const { requests, endpoint } = await serveChunks(t, chunks)
  const markdown = flags =>
    $('node', [bin, 'markdown', 'https://example.com', '--endpoint', endpoint, ...flags])

  const { stdout } = await markdown(['--chunk.tokens=1024', '--chunk.overlap=128'])
  await markdown(['--chunk'])
  await markdown(['--chunk.tokens=256', '--chunk'])

  t.deepEqual(JSON.parse(stdout.slice(stdout.indexOf('{'), stdout.lastIndexOf('}') + 1)).data, chunks)
  const [sized, plain, mixed] = requests
  t.is(sized.get('data.markdown.attr'), 'markdown')
  t.is(sized.get('data.markdown.chunk.tokens'), '1024')
  t.is(sized.get('data.markdown.chunk.overlap'), '128')
  t.is(sized.get('chunk.tokens'), null)
  t.is(plain.get('data.markdown.chunk'), 'true')
  t.is(mixed.get('data.markdown.chunk.tokens'), '256')
  t.is(mixed.get('data.markdown.chunk'), null)
})

const serveBrand = async (t, brand) => {
  const requests = []
  const server = http.createServer((req, res) => {
    requests.push(new URL(req.url, 'http://localhost').searchParams)
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ status: 'success', data: { title: 'Stripe', brand } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  return { requests, endpoint: `http://127.0.0.1:${server.address().port}` }
}

test('brand prints data.brand and turns group flags into brand.<group>', async t => {
  const brand = { colorScheme: 'dark', colors: { primary: '#533AFD' } }
  const { requests, endpoint } = await serveBrand(t, brand)
  const cli = args => $('node', [bin, ...args, '--endpoint', endpoint])

  const { stdout } = await cli(['brand', 'https://stripe.com'])
  await cli(['brand', 'https://stripe.com', '--no-logo', '--no-components', '--colorScheme=dark'])
  await cli(['https://stripe.com', '--brand', '--brand.components=false'])

  t.deepEqual(JSON.parse(stdout.slice(stdout.indexOf('{'), stdout.lastIndexOf('}') + 1)).data, brand)
  const [plain, groups, metadata] = requests
  t.is(plain.get('brand'), 'true')
  t.is(plain.get('meta'), 'false')
  t.is(groups.get('brand.logo'), 'false')
  t.is(groups.get('brand.components'), 'false')
  t.is(groups.get('brand'), null)
  t.is(groups.get('logo'), null)
  t.is(groups.get('colorScheme'), 'dark')
  t.is(metadata.get('brand'), 'true')
  t.is(metadata.get('brand.components'), 'false')
  t.is(metadata.get('meta'), null)
})

const NETWORK_RESPONSES = [
  {
    url: 'https://example.com/api/stock/1',
    status: 200,
    headers: {},
    body: { units: 3 }
  }
]

test('repeating --network sends every pattern and prints the responses', async t => {
  const requests = []
  const server = http.createServer((req, res) => {
    requests.push(new URL(req.url, 'http://localhost').searchParams)
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({ status: 'success', data: { network: NETWORK_RESPONSES } })
    )
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())
  const endpoint = `http://127.0.0.1:${server.address().port}`
  const cli = args => $('node', [bin, ...args, '--endpoint', endpoint])
  const products = 'https://example.com/api/products/*?ids=1,2'
  const stock = 'https://example.com/api/stock/*'

  const { stdout } = await cli([
    'network',
    'https://example.com',
    `--network=${products}`,
    '--network',
    stock,
    '--device=iPhone 11'
  ])
  await cli(['https://example.com', `--network=${stock}`])

  t.deepEqual(
    JSON.parse(stdout.slice(stdout.indexOf('{'), stdout.lastIndexOf('}') + 1))
      .data,
    NETWORK_RESPONSES
  )
  const [network, metadata] = requests
  t.deepEqual(network.getAll('network'), [products, stock])
  t.is(network.get('meta'), 'false')
  t.is(network.get('device'), 'iPhone 11')
  t.deepEqual(metadata.getAll('network'), [stock])
  t.is(metadata.get('meta'), null)
})

test('network without a pattern says which flag is missing', async t => {
  const missing = await t.throwsAsync(() =>
    $('node', [bin, 'network', 'https://example.com'])
  )
  const empty = await t.throwsAsync(() =>
    $('node', [bin, 'network', 'https://example.com', '--network'])
  )
  t.true(missing.stderr.includes('Missing `--network`'))
  t.true(empty.stderr.includes('Missing `--network`'))
})

test('repeating --country sends every country inside the phone rule', async t => {
  let params
  const server = http.createServer((req, res) => {
    params = new URL(req.url, 'http://localhost').searchParams
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({ status: 'success', data: { phones: ['+14155552671'] } })
    )
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => server.close())

  const { stdout } = await $('node', [
    bin,
    'phones',
    'https://example.com',
    '--endpoint',
    `http://127.0.0.1:${server.address().port}`,
    '--country=US',
    '--country',
    'ES'
  ])

  t.true(stdout.includes('+14155552671'))
  t.is(params.get('data.phones.type.0'), 'phone')
  t.is(params.get('data.phones.type.1.country.0'), 'US')
  t.is(params.get('data.phones.type.1.country.1'), 'ES')
  t.false([...params.keys()].some(key => key.startsWith('country')))
})

test('phones help lists `--country` next to the collection flags', async t => {
  const { stdout } = await $('node', [bin, 'phones', '--help'])
  for (const flag of ['selector', 'selectorAll', 'attr', 'type', 'country']) {
    t.regex(stdout, new RegExp(`--${flag} `))
  }
  t.true(stdout.includes('--country=US --country=ES'))
})

test('brand help lists a flag per group', async t => {
  const { stdout } = await $('node', [bin, 'brand', '--help'])
  t.true(stdout.includes('brand <url>'))
  const options = stdout.slice(0, stdout.indexOf('Examples'))
  for (const group of ['logo', 'colors', 'typography', 'layout', 'components']) {
    t.true(options.includes(`--no-${group}`), group)
  }
  const { stdout: metadata } = await $('node', [bin, 'metadata', '--help'])
  t.true(metadata.includes('--brand'))
})

test('markdown help lists the trim flags', async t => {
  const { stdout } = await $('node', [bin, 'markdown', '--help'])
  for (const flag of [
    '--exclude',
    '--no-toc',
    '--no-images',
    '--no-links',
    '--chunk',
    '--chunk.tokens',
    '--chunk.overlap'
  ]) {
    t.true(stdout.includes(flag), flag)
  }
})

test('endpoint is used for the request', async t => {
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'https://example.com', '--endpoint', 'https://127.0.0.1:1'])
  )
  t.true(error.stderr.includes('127.0.0.1:1'))
})

test('trace-full prints request and response payload', async t => {
  const { stdout, stderr } = await $('node', [
    bin,
    'https://example.com',
    '--trace-full'
  ])
  const payload = JSON.parse(stdout)
  t.truthy(payload.request.url)
  t.truthy(payload.response)
  t.false(stderr.includes('SUCCESS'))
})

test('trace rejects search and function', async t => {
  const search = await t.throwsAsync(() =>
    $('node', [bin, 'search', 'coffee', '--trace'])
  )
  t.true(search.stderr.includes('not supported'))
  const run = await t.throwsAsync(() =>
    $('node', [bin, 'function', 'https://example.com', '--trace'])
  )
  t.true(run.stderr.includes('not supported'))
})

test('function without --file fails clearly', async t => {
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'function', 'https://example.com'])
  )
  t.true(error.stderr.includes('Missing `--file`'))
})

test('markdown prints the raw string', async t => {
  const { stdout } = await $('node', [bin, 'markdown', 'https://example.com'])
  t.true(stdout.length > 0)
})

test('links prints an array', async t => {
  const { stdout } = await $('node', [bin, 'links', 'https://microlink.io'])
  t.true(stdout.includes('success'))
  t.true(stdout.includes('http'))
})

test('network failures report the underlying cause', async t => {
  const server = http.createServer((req, res) => res.socket.destroy())
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`

  const error = await t.throwsAsync(() =>
    $('node', [bin, 'https://example.com', '--endpoint', endpoint])
  )

  t.true(error.stderr.includes('ERROR'))
  t.true(error.stderr.includes('other side closed'))
  t.false(error.stderr.includes('Request failed due to a network error'))
})

const runRaw = (args, env) =>
  new Promise(resolve => {
    const child = spawn('node', args, { env: { ...process.env, ...env } })
    let stderr = ''
    child.stderr.on('data', chunk => (stderr += chunk))
    child.on('close', () => resolve(stderr))
  })

const listenProxyNeeded = async t => {
  const server = http.createServer((req, res) => {
    res.statusCode = 403
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        status: 'fail',
        data: {
          url: 'The URL uses antibot protection. Upgrade to a PRO plan.'
        },
        code: 'EPROXYNEEDED',
        more: 'https://microlink.io/eproxyneeded',
        message:
          'The request has been not processed. See the errors above to know why.'
      })
    )
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}

test('4xx errors report the reason and the code from the API', async t => {
  const endpoint = await listenProxyNeeded(t)

  const error = await t.throwsAsync(() =>
    $('node', [bin, 'https://example.com', '--endpoint', endpoint], {
      env: { ...process.env, FORCE_HYPERLINK: '0' }
    })
  )

  t.true(error.stderr.includes('uses antibot protection'))
  t.false(error.stderr.includes('See the errors above'))
  t.true(error.stderr.includes('EPROXYNEEDED (403)'))
  t.true(error.stderr.includes('   more https://microlink.io/eproxyneeded'))
  t.false(error.stderr.includes('\u001b]8;;'))
})

test('a terminal with hyperlinks gets the docs url as a link', async t => {
  const endpoint = await listenProxyNeeded(t)

  const error = await t.throwsAsync(() =>
    $('node', [bin, 'https://example.com', '--endpoint', endpoint], {
      env: { ...process.env, FORCE_HYPERLINK: '1' }
    })
  )

  const url = 'https://microlink.io/eproxyneeded'
  t.true(error.stderr.includes(`\u001b]8;;${url}\u0007${url}\u001b]8;;\u0007`))
})

test('every reason reported by the API is printed, aligned', async t => {
  const server = http.createServer((req, res) => {
    res.statusCode = 422
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        status: 'fail',
        data: {
          url: 'The url is not valid.',
          screenshot: 'The screenshot is not available.'
        },
        code: 'EINVALPARAM',
        message: 'The request has been not processed.'
      })
    )
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`

  const stderr = await runRaw([
    bin,
    'https://example.com',
    '--endpoint',
    endpoint
  ])

  const [first, second] = stderr.split('\n')
  t.is(first, ' FAIL  The url is not valid.')
  t.is(second, '       The screenshot is not available.')
})

const configHome = apiKey => {
  const dir = tempDir('microlink-')
  mkdirSync(path.join(dir, 'microlink'))
  if (apiKey != null) {
    writeFileSync(
      path.join(dir, 'microlink', 'config.json'),
      JSON.stringify({ apiKey })
    )
  }
  const env = { ...process.env, XDG_CONFIG_HOME: dir }
  delete env.MICROLINK_API_KEY
  return { dir, env }
}

const listenSuccess = async t => {
  const seen = { header: null, url: null }
  const server = http.createServer((req, res) => {
    seen.header = req.headers['x-api-key']
    seen.url = new URL(req.url, 'http://localhost').searchParams.get('url')
    res.statusCode = 200
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        status: 'success',
        data: { title: 'Example', url: 'https://example.com', results: [] }
      })
    )
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { endpoint: `http://127.0.0.1:${server.address().port}`, seen }
}

const searchAddress = async (t, ...flags) => {
  const { endpoint, seen } = await listenSuccess(t)
  await $('node', [
    bin,
    'search',
    'web scraping',
    ...flags,
    '--endpoint',
    endpoint
  ])
  return seen.url
}

test('search flags filter by dates and by several domains', async t => {
  const address = await searchAddress(
    t,
    '--from',
    '2026-11-01',
    '--to',
    '2026-11-30',
    '--include',
    'github.com',
    '--include',
    'news.ycombinator.com',
    '--exclude',
    'gist.github.com'
  )

  t.is(
    address,
    'https://microlink.google/web+scraping?from=2026-11-01&to=2026-11-30&include=github.com&include=news.ycombinator.com&exclude=gist.github.com'
  )
})

test('search sends an empty filter flag as empty, so the API refuses it', async t => {
  const flags = ['--from', '--to', '--include', '--exclude']
  t.is(
    await searchAddress(t, ...flags.flatMap(flag => [flag, ''])),
    'https://microlink.google/web+scraping?from=&to=&include=&exclude='
  )
})

test('search footer reports the response size', async t => {
  const body = JSON.stringify({
    status: 'success',
    data: { results: [{ title: 'The Matrix', url: 'https://example.com' }] }
  })
  const bytes = Buffer.byteLength(body)
  const server = http.createServer((req, res) => {
    res.statusCode = 200
    res.setHeader('content-type', 'application/json')
    res.setHeader('content-length', bytes)
    res.end(body)
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`

  const { stdout, stderr } = await $('node', [
    bin,
    'search',
    '--type',
    'images',
    'the matrix',
    '--endpoint',
    endpoint
  ])

  t.true(JSON.parse(stdout).data.results[0].title === 'The Matrix')
  t.true(stderr.includes('SUCCESS'), stderr)
  t.true(stderr.includes(`${bytes} B`), stderr)
  t.false(stderr.includes('0 B'))
})

test('search footer uses x-content-length when content-length is absent', async t => {
  const body = JSON.stringify({
    status: 'success',
    data: { results: [{ title: 'The Matrix', url: 'https://example.com' }] }
  })
  const bytes = Buffer.byteLength(body)
  const server = http.createServer((req, res) => {
    res.statusCode = 200
    res.setHeader('content-type', 'application/json')
    res.setHeader('x-content-length', bytes)
    res.end(body)
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`

  const { stderr } = await $('node', [
    bin,
    'search',
    '--type',
    'images',
    'the matrix',
    '--endpoint',
    endpoint
  ])

  t.true(stderr.includes('SUCCESS'), stderr)
  t.true(stderr.includes(`${bytes} B`), stderr)
  t.false(stderr.includes('0 B'))
})

const listenDashboard = async (t, handler) => {
  const server = http.createServer(handler)
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}

const dashboardEnv = (url, extra = {}) => ({
  ...process.env,
  MICROLINK_DASHBOARD_URL: url,
  MICROLINK_CONNECT_TOKEN: 'tok',
  DEBUG: '',
  XDG_CONFIG_HOME: extra.XDG_CONFIG_HOME ?? configHome().dir,
  ...extra
})

const PLAN = { id: 'pro', limit: 1000, price: 2000, currency: 'usd' }

const json = (res, body, status = 200) => {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

const SESSION = {
  sessionId: 'cs_1',
  checkoutUrl: 'https://checkout.example/pay'
}

const listenCheckout = (t, { state = 'ready', apiKey = 'ml_secret', onCreate } = {}) =>
  listenDashboard(t, (req, res) => {
    if (req.url === '/api/v1/plans') return json(res, { plans: [PLAN] })
    if (req.method === 'POST' && req.url === '/api/v1/checkout/sessions') {
      if (!onCreate) return json(res, SESSION)
      const chunks = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        onCreate(JSON.parse(Buffer.concat(chunks).toString()), req)
        json(res, SESSION)
      })
      return
    }
    if (req.url === '/api/v1/checkout/sessions/cs_1') {
      const body = { state }
      if (state === 'ready' && apiKey) body.apiKey = apiKey
      return json(res, body)
    }
    json(res, {}, 404)
  })

test('buy sends the connect token, not an email', async t => {
  let created
  let authorization
  const { dir } = configHome()
  const url = await listenCheckout(t, {
    onCreate: (body, req) => {
      created = body
      authorization = req.headers.authorization
    }
  })

  const { stdout, stderr } = await $(
    'node',
    [bin, 'buy', '--plan', 'pro'],
    { env: dashboardEnv(url, { XDG_CONFIG_HOME: dir }) }
  )
  t.deepEqual(created, { planId: 'pro', label: 'default' })
  t.is(authorization, 'Bearer tok')
  t.true(stderr.includes('checkout.example/pay'))
  t.is(stdout.trim(), 'ml_secret')
  t.true(stderr.includes('Saved'))
  t.false(stderr.includes('microlink login'))
  t.deepEqual(
    JSON.parse(readFileSync(path.join(dir, 'microlink', 'config.json'), 'utf8')),
    { apiKey: 'ml_secret' }
  )
})

test('buy rejects an unknown plan', async t => {
  const url = await listenCheckout(t)
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'buy', '--plan', 'nope'], {
      env: dashboardEnv(url)
    })
  )
  t.true(error.stderr.includes('Unknown plan'))
})

test('buy completes after checkout is ready', async t => {
  let created
  const { dir } = configHome()
  const url = await listenCheckout(t, {
    onCreate: (body, req) => {
      created = body
      t.true(req.headers['idempotency-key'].length > 0)
    }
  })

  const { stdout, stderr } = await $(
    'node',
    [bin, 'buy', '--plan', 'pro'],
    { env: dashboardEnv(url, { XDG_CONFIG_HOME: dir }) }
  )

  t.deepEqual(created, { planId: 'pro', label: 'default' })
  t.true(stderr.includes('checkout.example/pay'))
  t.is(stdout.trim(), 'ml_secret')
  t.true(stderr.includes('Saved'))
  t.false(stderr.includes('microlink login'))
  t.false(stderr.includes('path=/api/v1/plans'))
})

test('buy falls back to login when ready has no apiKey', async t => {
  const url = await listenCheckout(t, { apiKey: null })
  const { stdout, stderr } = await $(
    'node',
    [bin, 'buy', '--plan', 'pro'],
    { env: dashboardEnv(url) }
  )
  t.is(stdout, '')
  t.true(stderr.includes('microlink login'))
})

test('buy prints dashboard responses when DEBUG=microlink', async t => {
  const url = await listenCheckout(t)
  const { stderr } = await $(
    'node',
    [bin, 'buy', '--plan', 'pro'],
    { env: dashboardEnv(url, { DEBUG: 'microlink' }) }
  )
  t.true(stderr.includes('method=GET'))
  t.true(stderr.includes('path=/api/v1/plans'))
  t.true(stderr.includes('path=/api/v1/checkout/sessions'))
  t.true(stderr.includes('path=/api/v1/checkout/sessions/cs_1'))
  t.true(stderr.includes('status=200'))
  t.true(stderr.includes('state=ready'))
  t.true(stderr.includes('apiKey=ml_secret'))
})

test('buy fails when checkout expires', async t => {
  const url = await listenCheckout(t, { state: 'expired' })
  const error = await t.throwsAsync(() =>
    $('node', [bin, 'buy', '--plan', 'pro'], {
      env: dashboardEnv(url)
    })
  )
  t.true(error.stderr.includes('Checkout expired'))
})

test('logout removes the saved config file', async t => {
  const { dir, env } = configHome('file-key-1')
  const file = path.join(dir, 'microlink', 'config.json')
  t.true(existsSync(file))
  const { stderr } = await $('node', [bin, 'logout'], { env })
  t.true(stderr.includes('Logged out'))
  t.false(existsSync(file))
})

test('logout is a no-op when nothing is saved', async t => {
  const { env } = configHome()
  const { stderr } = await $('node', [bin, 'logout'], { env })
  t.true(stderr.includes('Already logged out'))
})

test('api key resolution is flag over saved login over env, like the MCP server', async t => {
  const { endpoint, seen } = await listenSuccess(t)
  const { env } = configHome('FILEKEY123')

  await $(
    'node',
    [bin, 'https://example.com', '--endpoint', endpoint, '--trace'],
    { env }
  )
  t.is(seen.header, 'FILEKEY123')

  await $(
    'node',
    [bin, 'https://example.com', '--endpoint', endpoint, '--trace'],
    { env: { ...env, MICROLINK_API_KEY: 'ENVKEY1234' } }
  )
  t.is(seen.header, 'FILEKEY123')

  await $(
    'node',
    [
      bin,
      'https://example.com',
      '--endpoint',
      endpoint,
      '--trace',
      '--apiKey',
      'CAMELKEY12'
    ],
    { env: { ...env, MICROLINK_API_KEY: 'ENVKEY1234' } }
  )
  t.is(seen.header, 'CAMELKEY12')

  await $(
    'node',
    [
      bin,
      'https://example.com',
      '--endpoint',
      endpoint,
      '--trace',
      '--api-key',
      'FLAGKEY123'
    ],
    { env: { ...env, MICROLINK_API_KEY: 'ENVKEY1234' } }
  )
  t.is(seen.header, 'FLAGKEY123')

  await $('node', [bin, 'logout'], { env })
  await $(
    'node',
    [bin, 'https://example.com', '--endpoint', endpoint, '--trace'],
    { env: { ...env, MICROLINK_API_KEY: 'ENVKEY1234' } }
  )
  t.is(seen.header, 'ENVKEY1234')
})

test('429 points at microlink login', async t => {
  const server = http.createServer((req, res) => {
    res.statusCode = 429
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        status: 'fail',
        data: { url: 'Rate limit exceeded.' },
        code: 'ERATE',
        message: 'The request has been not processed.'
      })
    )
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`

  const error = await t.throwsAsync(() =>
    $('node', [bin, 'https://example.com', '--endpoint', endpoint])
  )
  t.true(error.stderr.includes('microlink login'))
  t.true(error.stderr.includes('microlink buy'))
})

const memoryHost = (overrides = {}) => {
  const stdout = []
  const stderr = []
  return {
    stdout: { write: chunk => stdout.push(chunk) },
    stderr: { write: chunk => stderr.push(chunk) },
    env: {},
    isTTY: false,
    hasColors: false,
    readApiKey: () => {},
    exit: code => code,
    ...overrides,
    stdoutText: () => stdout.join(''),
    stderrText: () => stderr.join('')
  }
}

test('run buy delegates to the host', async t => {
  const host = memoryHost({
    buy: async opts => {
      t.deepEqual(opts, { plan: 'pro' })
    }
  })
  t.is(await run(['buy', '--plan', 'pro'], host), 0)
})

test('run writes help through the host without exiting the process', async t => {
  const host = memoryHost()
  t.is(await run([], host), 0)
  t.true(host.stdoutText().includes('Usage'))
})

test('run reports unknown commands through the host', async t => {
  const host = memoryHost()
  t.is(await run(['nope'], host), 1)
  t.true(host.stderrText().includes('Unknown command'))
})

test('run <product> docs writes the fetched markdown through the host', async t => {
  const host = memoryHost({
    fetch: url => {
      t.is(url, 'https://microlink.io/docs/sdk/methods/markdown.md')
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve('# markdown\n')
      })
    }
  })
  t.is(await run(['markdown', 'docs'], host), 0)
  t.is(host.stdoutText().trim(), '# markdown')
})

test('run reports missing --file through the host', async t => {
  const host = memoryHost()
  t.is(await run(['function', 'https://example.com'], host), 1)
  t.true(host.stderrText().includes('Missing `--file`'))
})

const skillBody = '---\nname: microlink\n---\n# microlink\n'

const setupHost = (home, overrides = {}) =>
  memoryHost({
    home,
    env: { PATH: '' },
    fetch: async url => {
      if (!url.endsWith('/microlink/SKILL.md')) {
        throw new Error(`unexpected skill url ${url}`)
      }
      return { ok: true, status: 200, text: async () => skillBody }
    },
    ...overrides
  })

test('prints command help for setup', async t => {
  const { stdout } = await $('node', [bin, 'setup', '--help'])
  t.true(stdout.includes('setup'))
  t.true(stdout.includes('Install the Microlink skill and the remote MCP server'))
  t.false(stdout.includes('Products'))
})

test('setup installs the skill and connects detected agents', async t => {
  const home = tempDir('microlink-setup-')
  mkdirSync(path.join(home, '.claude'))
  mkdirSync(path.join(home, '.codex'))
  mkdirSync(path.join(home, '.cursor'))
  mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true })
  const host = setupHost(home)
  t.is(await run(['setup'], host), 0)

  const canonical = path.join(home, '.agents', 'skills', 'microlink', 'SKILL.md')
  t.is(readFileSync(canonical, 'utf8'), skillBody)
  t.true(
    lstatSync(path.join(home, '.agents', 'skills', 'microlink', '.managed-by-microlink')).isFile()
  )

  const claude = path.join(home, '.claude', 'skills', 'microlink')
  t.true(lstatSync(claude).isSymbolicLink())
  t.is(readlinkSync(claude), path.join('..', '..', '.agents', 'skills', 'microlink'))

  const opencode = path.join(home, '.config', 'opencode', 'skills', 'microlink')
  t.true(lstatSync(opencode).isSymbolicLink())

  t.false(existsSync(path.join(home, '.codex', 'skills', 'microlink')))
  t.false(existsSync(path.join(home, '.cursor', 'skills', 'microlink')))

  const stderr = host.stderrText()
  t.true(stderr.includes('Claude Code connected'))
  t.true(stderr.includes('Codex connected'))
  t.true(stderr.includes('Cursor connected'))
  t.true(stderr.includes('OpenCode connected'))
  t.false(stderr.includes('GitHub Copilot'))
  t.true(stderr.includes('then prompt with /microlink.'))
  t.false(stderr.includes('Step 1'))

  const again = setupHost(home, {
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => skillBody.replace('# microlink', '# updated')
    })
  })
  t.is(await run(['setup'], again), 0)
  t.true(readFileSync(canonical, 'utf8').includes('# updated'))
  t.is(readlinkSync(claude), path.join('..', '..', '.agents', 'skills', 'microlink'))
})

test('setup links through a symlinked agent directory', async t => {
  const home = tempDir('microlink-setup-')
  const real = tempDir('microlink-dotfiles-')
  symlinkSync(real, path.join(home, '.claude'))
  const host = setupHost(home)
  t.is(await run(['setup'], host), 0)
  const link = path.join(real, 'skills', 'microlink')
  t.true(lstatSync(link).isSymbolicLink())
  t.is(
    realpathSync(link),
    realpathSync(path.join(home, '.agents', 'skills', 'microlink'))
  )
})

test('setup links an agent found by its binary', async t => {
  const home = tempDir('microlink-setup-')
  const host = setupHost(home, {
    which: name => (name === 'claude' ? '/usr/local/bin/claude' : ''),
    exec: fakeAgents(home)
  })
  t.is(await run(['setup'], host), 0)
  t.true(lstatSync(path.join(home, '.claude', 'skills', 'microlink')).isSymbolicLink())
  t.true(host.stderrText().includes('Claude Code connected'))
  t.false(host.stderrText().includes('Codex connected'))
})

test('setup installs the shared skill when no agent is installed', async t => {
  const home = tempDir('microlink-setup-')
  const host = setupHost(home)
  t.is(await run(['setup'], host), 0)
  t.true(existsSync(path.join(home, '.agents', 'skills', 'microlink', 'SKILL.md')))
  t.true(host.stderrText().includes('No coding agents detected.'))
  t.true(host.stderrText().includes(`To use the MCP server, add ${MCP_URL} as a remote MCP server in your agent.`))
  t.true(host.stderrText().includes('then prompt with /microlink.'))
})

test('setup refuses to overwrite a skill it did not write', async t => {
  const home = tempDir('microlink-setup-')
  const dir = path.join(home, '.agents', 'skills', 'microlink')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'SKILL.md'), 'mine')
  const host = setupHost(home)
  t.is(await run(['setup'], host), 1)
  t.is(readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), 'mine')
  t.true(host.stderrText().includes('was not written by microlink'))
  t.false(host.stderrText().includes('Installed!'))
})

const MCP_URL = 'https://mcp.microlink.io'

const mcp = require('../bin/mcp.js')

const writeServer = (file, section, server) => {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify({ [section]: { microlink: server } }))
}

const claudeGet = url => ({
  code: 0,
  stdout: `microlink:\n  Scope: User config (available in all your projects)\n  Type: http\n  URL: ${url}\n`
})

const fakeAgents = home => {
  let codexServer = null
  let claudeUrl = null
  return (file, args) => {
    if (file === 'claude' && args[1] === 'add') claudeUrl = args.at(-1)
    if (file === 'claude' && args[1] === 'get') {
      return claudeUrl ? claudeGet(claudeUrl) : { code: 1, stdout: '', output: 'No MCP server named "microlink".' }
    }
    if (file === 'gemini') writeServer(path.join(home, '.gemini', 'settings.json'), 'mcpServers', { url: args.at(-1), type: 'http' })
    if (file === 'code') {
      const { type, url } = JSON.parse(args[1])
      writeServer(path.join(mcp.vscodeUserDir({ home, env: {} }), 'mcp.json'), 'servers', { type, url })
    }
    if (file === 'codex' && args[1] === 'add') codexServer = { transport: { type: 'streamable_http', url: args.at(-1) } }
    if (file === 'codex' && args[1] === 'get') {
      return codexServer ? { code: 0, stdout: JSON.stringify(codexServer) } : { code: 1, stdout: '', output: "Error: No MCP server named 'microlink' found." }
    }
    return { code: 0, output: '' }
  }
}

const agentHost = (home, { binaries = [], respond = fakeAgents(home) } = {}) => {
  const calls = []
  const host = setupHost(home, {
    which: name => (binaries.includes(name) ? `/usr/local/bin/${name}` : ''),
    exec: (file, args, options) => {
      calls.push({ file, args, interactive: Boolean(options?.interactive) })
      return respond(file, args)
    }
  })
  return { host, calls }
}

const freshHome = () => tempDir('microlink-setup-')

test('setup adds the remote MCP server to Claude Code and asks to sign in with /mcp', async t => {
  const { host, calls } = agentHost(freshHome(), { binaries: ['claude'] })
  t.is(await run(['setup'], host), 0)
  t.deepEqual(calls, [
    { file: 'claude', args: ['mcp', 'get', 'microlink'], interactive: false },
    {
      file: 'claude',
      args: ['mcp', 'add', '--scope', 'user', '--transport', 'http', 'microlink', MCP_URL],
      interactive: false
    },
    { file: 'claude', args: ['mcp', 'get', 'microlink'], interactive: false }
  ])
  const stderr = host.stderrText()
  t.true(stderr.includes('skill installed, MCP server added'))
  t.true(stderr.includes('Next: run /mcp in Claude Code, pick microlink and sign in'))
})

test('setup leaves a Claude Code server that already points to Microlink alone', async t => {
  const { host, calls } = agentHost(freshHome(), { binaries: ['claude'], respond: () => claudeGet(`${MCP_URL}/`) })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 1)
  t.true(host.stderrText().includes('MCP server already added'))
})

test('setup never replaces a microlink server the person configured another way', async t => {
  const { host, calls } = agentHost(freshHome(), {
    binaries: ['claude'],
    respond: () => ({ code: 0, stdout: 'microlink:\n  Scope: User config (available in all your projects)\n  Type: stdio\n  Command: npx\n' })
  })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 1)
  const stderr = host.stderrText()
  t.true(stderr.includes('MCP server not changed'))
  t.true(stderr.includes('microlink already points to a local command, left as is'))
  t.true(stderr.includes('To switch, claude mcp remove microlink -s user and run'))
})

test('setup adds the Codex server in the foreground so Codex can open the sign-in', async t => {
  const { host, calls } = agentHost(freshHome(), { binaries: ['codex'] })
  t.is(await run(['setup'], host), 0)
  t.deepEqual(calls, [
    { file: 'codex', args: ['mcp', 'get', 'microlink', '--json'], interactive: false },
    { file: 'codex', args: ['mcp', 'add', 'microlink', '--url', MCP_URL], interactive: true },
    { file: 'codex', args: ['mcp', 'get', 'microlink', '--json'], interactive: false }
  ])
  t.true(host.stderrText().includes('codex mcp login microlink'))
})

test('setup reads the Codex server URL from its JSON on stdout, ignoring warnings on stderr', async t => {
  const { host, calls } = agentHost(freshHome(), {
    binaries: ['codex'],
    respond: () => ({ code: 0, stdout: JSON.stringify({ transport: { type: 'streamable_http', url: MCP_URL } }), output: 'WARNING: proceeding, even though we could not create PATH aliases' })
  })
  t.is(await run(['setup'], host), 0)
  t.deepEqual(calls.map(({ args }) => args[1]), ['get'])
  t.true(host.stderrText().includes('MCP server already added'))
})

test('setup fails loudly when an agent refuses the server', async t => {
  const { host } = agentHost(freshHome(), {
    binaries: ['claude'],
    respond: () => ({ code: 1, output: 'permission denied' })
  })
  t.is(await run(['setup'], host), 1)
  const stderr = host.stderrText()
  t.true(stderr.includes('Could not add the MCP server: permission denied'))
  t.true(stderr.includes('Setup incomplete'))
})

test('setup merges Microlink into the Cursor config and keeps the other servers', async t => {
  const home = freshHome()
  const file = path.join(home, '.cursor', 'mcp.json')
  mkdirSync(path.dirname(file))
  writeFileSync(file, JSON.stringify({ mcpServers: { github: { url: 'https://api.githubcopilot.com/mcp/' } }, theme: 'dark' }))
  const { host, calls } = agentHost(home)
  t.is(await run(['setup'], host), 0)
  t.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
    mcpServers: { github: { url: 'https://api.githubcopilot.com/mcp/' }, microlink: { url: MCP_URL } },
    theme: 'dark'
  })
  t.is(calls.length, 0)
  t.true(host.stderrText().includes('Next: sign in when Cursor asks'))

  const again = agentHost(home)
  t.is(await run(['setup'], again.host), 0)
  t.true(again.host.stderrText().includes('MCP server already added'))
})

test('setup stops on a Cursor config it cannot parse and leaves it untouched', async t => {
  const home = freshHome()
  const file = path.join(home, '.cursor', 'mcp.json')
  mkdirSync(path.dirname(file))
  writeFileSync(file, '{ "mcpServers": ')
  const { host } = agentHost(home)
  t.is(await run(['setup'], host), 1)
  t.is(readFileSync(file, 'utf8'), '{ "mcpServers": ')
  t.true(host.stderrText().includes('is not valid JSON'))
})

test('setup adds the server to VS Code with --add-mcp', async t => {
  const { host, calls } = agentHost(freshHome(), { binaries: ['code'] })
  t.is(await run(['setup'], host), 0)
  t.deepEqual(calls, [
    {
      file: 'code',
      args: ['--add-mcp', JSON.stringify({ name: 'microlink', type: 'http', url: MCP_URL })],
      interactive: false
    }
  ])
  const stderr = host.stderrText()
  t.true(stderr.includes('VS Code connected\n  skill installed, MCP server added'))
})

test('setup leaves the Gemini CLI skill to ~/.agents/skills and skips a server it already has', async t => {
  const home = freshHome()
  mkdirSync(path.join(home, '.gemini'))
  writeFileSync(path.join(home, '.gemini', 'settings.json'), JSON.stringify({ mcpServers: { microlink: { url: MCP_URL, type: 'http' } } }))
  const { host, calls } = agentHost(home, { binaries: ['gemini'] })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.false(existsSync(path.join(home, '.gemini', 'skills')))
  t.true(existsSync(path.join(home, '.agents', 'skills', 'microlink', 'SKILL.md')))
  t.true(host.stderrText().includes('Gemini CLI connected\n  skill installed, MCP server already added'))
  t.true(host.stderrText().includes('Next: run /mcp auth microlink in Gemini CLI'))
})

test('setup tells the person how to add the server when it cannot do it', async t => {
  const home = freshHome()
  mkdirSync(path.join(home, '.claude'))
  mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true })
  const { host, calls } = agentHost(home)
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  const stderr = host.stderrText()
  t.true(stderr.includes(`claude is not on PATH, so add ${MCP_URL} as a remote MCP server`))
  t.true(stderr.includes(`OpenCode connected\n  skill installed, MCP server not added\n  Next: add ${MCP_URL} as a remote MCP server`))
})

test('setup reads a Gemini CLI settings file that has comments and trailing commas', async t => {
  const home = freshHome()
  mkdirSync(path.join(home, '.gemini'))
  writeFileSync(
    path.join(home, '.gemini', 'settings.json'),
    `{\n  // mine\n  "mcpServers": { "microlink": { "url": "${MCP_URL}", }, },\n}\n`
  )
  const { host, calls } = agentHost(home, { binaries: ['gemini'] })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.true(host.stderrText().includes('MCP server already added'))
})

test('setup reads the VS Code user mcp.json of this platform', async t => {
  const home = freshHome()
  const userDir = mcp.vscodeUserDir({ home, env: {} })
  mkdirSync(userDir, { recursive: true })
  writeFileSync(
    path.join(userDir, 'mcp.json'),
    `{\n  /* servers */\n  "servers": { "microlink": { "type": "http", "url": "${MCP_URL}" } }\n}\n`
  )
  const { host, calls } = agentHost(home, { binaries: ['code'] })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.true(host.stderrText().includes('MCP server already added'))
})

test('vscodeUserDir follows each platform and its config env', t => {
  const home = '/home/me'
  t.is(
    mcp.vscodeUserDir({ home, env: {}, platform: 'darwin' }),
    path.join(home, 'Library', 'Application Support', 'Code', 'User')
  )
  t.is(
    mcp.vscodeUserDir({ home, env: { APPDATA: '/roaming' }, platform: 'win32' }),
    path.join('/roaming', 'Code', 'User')
  )
  t.is(
    mcp.vscodeUserDir({ home, env: {}, platform: 'win32' }),
    path.join(home, 'AppData', 'Roaming', 'Code', 'User')
  )
  t.is(
    mcp.vscodeUserDir({ home, env: { XDG_CONFIG_HOME: '/xdg' }, platform: 'linux' }),
    path.join('/xdg', 'Code', 'User')
  )
  t.is(
    mcp.vscodeUserDir({ home, env: {}, platform: 'linux' }),
    path.join(home, '.config', 'Code', 'User')
  )
  const portable = freshHome()
  for (const platform of ['darwin', 'win32', 'linux']) {
    t.is(
      mcp.vscodeUserDir({ home, env: { VSCODE_APPDATA: '/data', APPDATA: '/roaming', XDG_CONFIG_HOME: '/xdg' }, platform }),
      path.join('/data', 'Code', 'User')
    )
    t.is(
      mcp.vscodeUserDir({ home, env: { VSCODE_PORTABLE: portable, VSCODE_APPDATA: '/data' }, platform }),
      path.join(portable, 'user-data', 'User')
    )
    t.is(
      mcp.vscodeUserDir({ home, env: { VSCODE_PORTABLE: path.join(portable, 'missing'), VSCODE_APPDATA: '/data' }, platform }),
      path.join('/data', 'Code', 'User')
    )
  }
})

test('vscodeUserDir finds a portable install from the code binary, like VS Code does', t => {
  const root = realpathSync(freshHome())
  const linuxBin = path.join(root, 'VSCode-linux-x64', 'bin', 'code')
  mkdirSync(path.dirname(linuxBin), { recursive: true })
  writeFileSync(linuxBin, '')
  t.is(mcp.vscodeUserDir({ home: root, env: {}, platform: 'linux', codePath: linuxBin }), path.join(root, '.config', 'Code', 'User'))
  mkdirSync(path.join(root, 'VSCode-linux-x64', 'data'))
  t.is(
    mcp.vscodeUserDir({ home: root, env: {}, platform: 'linux', codePath: linuxBin }),
    path.join(root, 'VSCode-linux-x64', 'data', 'user-data', 'User')
  )
  t.is(
    mcp.vscodeUserDir({ home: root, env: {}, platform: 'win32', codePath: linuxBin }),
    path.join(root, 'VSCode-linux-x64', 'data', 'user-data', 'User')
  )

  const macBin = path.join(root, 'Apps', 'Visual Studio Code.app', 'Contents', 'Resources', 'app', 'bin', 'code')
  mkdirSync(path.dirname(macBin), { recursive: true })
  writeFileSync(macBin, '')
  const link = path.join(root, 'brew', 'code')
  mkdirSync(path.dirname(link))
  symlinkSync(macBin, link)
  const macDefault = path.join(root, 'Library', 'Application Support', 'Code', 'User')
  t.is(mcp.vscodeUserDir({ home: root, env: {}, platform: 'darwin', codePath: link }), macDefault)
  mkdirSync(path.join(root, 'Apps', 'code-portable-data'))
  t.is(
    mcp.vscodeUserDir({ home: root, env: {}, platform: 'darwin', codePath: link }),
    path.join(root, 'Apps', 'code-portable-data', 'user-data', 'User')
  )
  t.is(mcp.vscodeUserDir({ home: root, env: {}, platform: 'darwin', codePath: path.join(root, 'nowhere', 'code') }), macDefault)
})

test('setup reads the portable VS Code mcp.json next to the code binary', async t => {
  const home = realpathSync(freshHome())
  const mac = process.platform === 'darwin'
  const bin = mac
    ? path.join(home, 'Visual Studio Code.app', 'Contents', 'Resources', 'app', 'bin', 'code')
    : path.join(home, 'VSCode', 'bin', 'code')
  mkdirSync(path.dirname(bin), { recursive: true })
  writeFileSync(bin, '')
  const portable = mac ? path.join(home, 'code-portable-data') : path.join(home, 'VSCode', 'data')
  writeServer(path.join(portable, 'user-data', 'User', 'mcp.json'), 'servers', { type: 'http', url: MCP_URL })
  const { host, calls } = agentHost(home)
  host.which = name => (name === 'code' ? bin : '')
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.true(host.stderrText().includes('VS Code connected\n  skill installed, MCP server already added'))
})

test('spawnArgs quotes the file and every argument for cmd.exe only on Windows', t => {
  const args = ['--add-mcp', '{"name":"microlink"}', 'dir\\', 'a\\"b']
  t.deepEqual(mcp.spawnArgs('C:\\Program Files\\nodejs\\node.exe', args, 'win32'), {
    file: '"C:\\Program Files\\nodejs\\node.exe"',
    args: ['"--add-mcp"', '"{\\"name\\":\\"microlink\\"}"', '"dir\\\\"', '"a\\\\\\"b"'],
    shell: true
  })
  t.deepEqual(mcp.spawnArgs('code', args, 'linux'), { file: 'code', args, shell: false })
  t.deepEqual(mcp.spawnArgs('code', args, 'darwin'), { file: 'code', args, shell: false })
})

test('exec passes a JSON argument through unchanged and reports a missing binary', t => {
  const json = JSON.stringify({ name: 'microlink', type: 'http', url: MCP_URL })
  const ok = mcp.exec(process.execPath, ['-e', 'process.stdout.write(process.argv[1])', json], { env: process.env })
  t.deepEqual(ok, { code: 0, stdout: json, output: json })
  t.deepEqual(
    mcp.exec(process.execPath, ['-e', 'process.stdout.write("out"); process.stderr.write("err")'], { env: process.env }),
    { code: 0, stdout: 'out', output: 'outerr' }
  )
  t.deepEqual(
    mcp.exec(process.execPath, ['-e', 'process.stdout.write("shown")'], { env: process.env, interactive: true }),
    { code: 0, stdout: '', output: '' }
  )
  const cwd = realpathSync(freshHome())
  t.is(mcp.exec(process.execPath, ['-e', 'process.stdout.write(process.cwd())'], { env: process.env, cwd }).stdout, cwd)
  const missing = mcp.exec('microlink-no-such-binary', [], { env: process.env })
  t.not(missing.code, 0)
  if (process.platform !== 'win32') t.true(missing.output.includes('ENOENT'))
})

test('setup reports a failed add that printed nothing without a dangling colon', async t => {
  const { host } = agentHost(freshHome(), {
    binaries: ['codex'],
    respond: () => ({ code: 1, output: '' })
  })
  t.is(await run(['setup'], host), 1)
  t.true(host.stderrText().includes('Could not add the MCP server\n'))
})

test('setup names a Codex stdio server a local command and keeps it', async t => {
  const { host, calls } = agentHost(freshHome(), {
    binaries: ['codex'],
    respond: () => ({ code: 0, stdout: JSON.stringify({ transport: { type: 'stdio', command: 'npx' } }) })
  })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 1)
  t.true(host.stderrText().includes('microlink already points to a local command, left as is. To switch, codex mcp remove microlink'))
})

test('setup keeps a Codex server whose details it cannot parse', async t => {
  const { host, calls } = agentHost(freshHome(), {
    binaries: ['codex'],
    respond: () => ({ code: 0, stdout: 'microlink\n  enabled: true\n' })
  })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 1)
  t.true(host.stderrText().includes('microlink already points to a server setup cannot read, left as is'))
})

test('setup keeps a Codex server whose JSON has no transport', async t => {
  const { host, calls } = agentHost(freshHome(), {
    binaries: ['codex'],
    respond: () => ({ code: 0, stdout: JSON.stringify({ name: 'microlink' }) })
  })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 1)
  t.true(host.stderrText().includes('microlink already points to a server setup cannot read, left as is'))
})

test('setup keeps the comments of a Cursor config it edits', async t => {
  const home = freshHome()
  const file = path.join(home, '.cursor', 'mcp.json')
  mkdirSync(path.dirname(file))
  writeFileSync(file, '{\n  // personal servers\n  "mcpServers": {\n    "github": { "url": "https://api.githubcopilot.com/mcp/" },\n  },\n}\n')
  const { host } = agentHost(home)
  t.is(await run(['setup'], host), 0)
  const text = readFileSync(file, 'utf8')
  t.true(text.includes('// personal servers'))
  t.true(text.includes(`"microlink": {\n      "url": "${MCP_URL}"\n    }`))
})

test('setup writes a Cursor config that is empty or missing', async t => {
  const empty = freshHome()
  mkdirSync(path.join(empty, '.cursor'))
  writeFileSync(path.join(empty, '.cursor', 'mcp.json'), '  \n')
  const missing = freshHome()
  mkdirSync(path.join(missing, '.cursor'))
  for (const home of [empty, missing]) {
    const { host } = agentHost(home)
    t.is(await run(['setup'], host), 0)
    t.is(
      readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8'),
      `${JSON.stringify({ mcpServers: { microlink: { url: MCP_URL } } }, null, 2)}\n`
    )
  }
})

test('setup refuses a Cursor config that is not a JSON object of servers', async t => {
  for (const text of ['[]', 'null', '{ "mcpServers": "github" }', '{ "mcpServers": [] }']) {
    const home = freshHome()
    const file = path.join(home, '.cursor', 'mcp.json')
    mkdirSync(path.dirname(file))
    writeFileSync(file, text)
    const { host } = agentHost(home)
    t.is(await run(['setup'], host), 1, text)
    t.is(readFileSync(file, 'utf8'), text)
    t.true(host.stderrText().includes('is not valid JSON'), text)
  }
})

test('setup reads a Gemini CLI server saved with httpUrl', async t => {
  const home = freshHome()
  mkdirSync(path.join(home, '.gemini'))
  writeFileSync(path.join(home, '.gemini', 'settings.json'), JSON.stringify({ mcpServers: { microlink: { httpUrl: MCP_URL } } }))
  const { host, calls } = agentHost(home, { binaries: ['gemini'] })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.true(host.stderrText().includes('MCP server already added'))
})

test('setup creates the Cursor config when only the cursor binary is found', async t => {
  const home = freshHome()
  const { host } = agentHost(home, { binaries: ['cursor'] })
  t.is(await run(['setup'], host), 0)
  t.deepEqual(JSON.parse(readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8')), {
    mcpServers: { microlink: { url: MCP_URL } }
  })
})

test('setup runs agent commands with the environment it was given', async t => {
  const envs = []
  const host = setupHost(freshHome(), {
    env: { PATH: '', CODEX_HOME: '/custom/codex' },
    which: name => (name === 'codex' ? '/usr/local/bin/codex' : ''),
    exec: (file, args, options) => {
      envs.push(options.env)
      return { code: 0, stdout: JSON.stringify({ transport: { url: MCP_URL } }) }
    }
  })
  t.is(await run(['setup'], host), 0)
  t.deepEqual(envs, [{ PATH: '', CODEX_HOME: '/custom/codex' }])
})

test('setup finds VS Code by its user directory and says how to add the server without code on PATH', async t => {
  const home = freshHome()
  mkdirSync(mcp.vscodeUserDir({ home, env: {} }), { recursive: true })
  const { host, calls } = agentHost(home)
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.true(host.stderrText().includes(`VS Code connected\n  skill installed, MCP server not added\n  Next: code is not on PATH, so add ${MCP_URL} as a remote MCP server`))
})

test('setup fails when an agent exits 0 without saving the server', async t => {
  for (const binary of ['claude', 'codex', 'gemini', 'code']) {
    const { host } = agentHost(freshHome(), {
      binaries: [binary],
      respond: (file, args) => ({ code: args[1] === 'get' ? 1 : 0, output: '' })
    })
    t.is(await run(['setup'], host), 1, binary)
    t.true(host.stderrText().includes('Could not add the MCP server: the agent reported success but did not save it'), binary)
  }
})

test('setup asks Claude Code for the server from an empty directory so only user scope answers', async t => {
  const cwds = []
  const host = setupHost(freshHome(), {
    which: name => (name === 'claude' ? '/usr/local/bin/claude' : ''),
    exec: (file, args, options) => {
      cwds.push(options.cwd)
      t.deepEqual(readdirSync(options.cwd), [])
      t.false(path.resolve(options.cwd).startsWith(process.cwd()))
      return claudeGet(MCP_URL)
    }
  })
  t.is(await run(['setup'], host), 0)
  t.is(cwds.length, 1)
  t.false(existsSync(cwds[0]))
})

test('setup follows GEMINI_CLI_HOME for the settings and the skill', async t => {
  const home = freshHome()
  const geminiHome = path.join(home, 'gemini-home')
  writeServer(path.join(geminiHome, '.gemini', 'settings.json'), 'mcpServers', { url: MCP_URL, type: 'http' })
  writeServer(path.join(home, '.gemini', 'settings.json'), 'mcpServers', { command: 'npx' })
  const { host, calls } = agentHost(home, { binaries: ['gemini'] })
  host.env = { PATH: '', GEMINI_CLI_HOME: geminiHome }
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 0)
  t.true(host.stderrText().includes('Gemini CLI connected\n  skill installed, MCP server already added'))
  t.true(lstatSync(path.join(geminiHome, '.agents', 'skills', 'microlink')).isSymbolicLink())
  t.true(existsSync(path.join(geminiHome, '.agents', 'skills', 'microlink', 'SKILL.md')))
})

test('setup keeps an existing entry whose URL is empty in every config it reads', async t => {
  const entry = { url: '', headers: { 'X-Custom': 'keep' } }
  const cases = [
    { binaries: [], file: home => path.join(home, '.cursor', 'mcp.json'), section: 'mcpServers' },
    { binaries: ['gemini'], file: home => path.join(home, '.gemini', 'settings.json'), section: 'mcpServers' },
    { binaries: ['code'], file: home => path.join(mcp.vscodeUserDir({ home, env: {} }), 'mcp.json'), section: 'servers' }
  ]
  for (const { binaries, file, section } of cases) {
    const home = freshHome()
    writeServer(file(home), section, entry)
    const before = readFileSync(file(home), 'utf8')
    const { host, calls } = agentHost(home, { binaries })
    t.is(await run(['setup'], host), 0, file(home))
    t.is(calls.length, 0, file(home))
    t.is(readFileSync(file(home), 'utf8'), before, file(home))
    t.true(host.stderrText().includes('microlink already points to an entry without a URL, left as is'), file(home))
  }
})

test('setup keeps a Codex entry whose URL is empty', async t => {
  const { host, calls } = agentHost(freshHome(), {
    binaries: ['codex'],
    respond: () => ({ code: 0, stdout: JSON.stringify({ transport: { type: 'streamable_http', url: '' } }) })
  })
  t.is(await run(['setup'], host), 0)
  t.is(calls.length, 1)
  t.true(host.stderrText().includes('microlink already points to an entry without a URL, left as is'))
})

test('setup reports a Claude Code http entry with an empty URL without reading the next line', async t => {
  const { host } = agentHost(freshHome(), {
    binaries: ['claude'],
    respond: () => ({ code: 0, stdout: 'microlink:\n  Type: http\n  URL: \n\nTo remove this server, run: claude mcp remove microlink -s user\n' })
  })
  t.is(await run(['setup'], host), 0)
  t.true(host.stderrText().includes('microlink already points to an entry without a URL, left as is'))
})

test('setup passes Claude Code an absolute CLAUDE_CONFIG_DIR, since the lookup runs elsewhere', async t => {
  const envs = []
  let added = false
  const configDir = path.join('.tmp', `claude-config-${process.pid}-${Date.now()}`)
  t.teardown(() => rmSync(configDir, { recursive: true, force: true }))
  const host = setupHost(freshHome(), {
    env: { PATH: '', CLAUDE_CONFIG_DIR: configDir },
    which: name => (name === 'claude' ? '/usr/local/bin/claude' : ''),
    exec: (file, args, options) => {
      envs.push(options.env.CLAUDE_CONFIG_DIR)
      if (args[1] === 'add') added = true
      return args[1] === 'get' && !added ? { code: 1, stdout: '' } : added ? claudeGet(MCP_URL) : { code: 0, stdout: '' }
    }
  })
  t.is(await run(['setup'], host), 0)
  t.false(path.isAbsolute(configDir))
  t.deepEqual(envs, Array(3).fill(path.resolve(configDir)))
})

test('setup reports a config path it cannot read', async t => {
  const home = freshHome()
  mkdirSync(path.join(home, '.gemini', 'settings.json'), { recursive: true })
  const { host } = agentHost(home, { binaries: ['gemini'] })
  t.is(await run(['setup'], host), 1)
  t.true(host.stderrText().includes('EISDIR'))
})

test('setup rejects extra arguments', async t => {
  const host = memoryHost()
  t.is(await run(['setup', 'claude'], host), 1)
  t.true(host.stderrText().includes('does not take arguments'))
})

test('run unsubscribes interrupt after the request finishes', async t => {
  const { endpoint } = await listenSuccess(t)
  let listeners = 0
  const host = memoryHost({
    hasColors: true,
    onInterrupt () {
      listeners++
      return () => listeners--
    }
  })
  t.is(await run(['https://example.com', '--endpoint', endpoint], host), 0)
  t.is(listeners, 0)
  t.is(await run(['https://example.com', '--endpoint', endpoint], host), 0)
  t.is(listeners, 0)
})

test('--detach waits for the result of a detached request', async t => {
  const seen = []
  const server = http.createServer((req, res) => {
    seen.push(new URL(req.url, 'http://localhost').searchParams.get('detach'))
    res.setHeader('content-type', 'application/json')
    if (seen.length < 3) {
      res.statusCode = 202
      res.setHeader('retry-after', '0.01')
      return res.end(JSON.stringify({ status: 'pending' }))
    }
    res.statusCode = 200
    res.end(
      JSON.stringify({
        status: 'success',
        data: { screenshot: { url: 'https://example.com/shot.png' } }
      })
    )
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`

  const { stdout } = await $('node', [
    bin,
    'screenshot',
    'https://example.com',
    '--detach',
    '--endpoint',
    endpoint
  ])
  t.deepEqual(JSON.parse(stdout), {
    status: 'success',
    data: { url: 'https://example.com/shot.png' }
  })
  t.deepEqual(seen, ['true', 'true', 'true'])
})

const listenQueued = async t => {
  const seen = []
  const server = http.createServer((req, res) => {
    seen.push(new URL(req.url, 'http://localhost').searchParams)
    res.setHeader('content-type', 'application/json')
    res.statusCode = 202
    res.setHeader('retry-after', '0.01')
    res.end(JSON.stringify({ status: 'pending' }))
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { seen, endpoint: `http://127.0.0.1:${server.address().port}` }
}

const WEBHOOK_COMMANDS = {
  screenshot: () => ['screenshot', 'https://example.com'],
  search: () => ['search', 'web scraping', '--from=2026-11-01'],
  function: () => {
    const file = path.join(tempDir('mql-'), 'fn.js')
    writeFileSync(file, '() => 1')
    return ['function', 'https://example.com', '--file', file]
  }
}

for (const [command, args] of Object.entries(WEBHOOK_COMMANDS)) {
  test(`${command} --detach.webhook queues the request once and prints it as pending`, async t => {
    const { seen, endpoint } = await listenQueued(t)
    const webhook = 'https://example.com/microlink'

    const { stdout, stderr } = await $('node', [
      bin,
      ...args(),
      `--detach.webhook=${webhook}`,
      '--endpoint',
      endpoint
    ])
    t.deepEqual(JSON.parse(stdout), { status: 'pending' })
    t.regex(stderr, /PENDING/)
    t.is(seen.length, 1)
    t.is(seen[0].get('detach.webhook'), webhook)
    t.false(seen[0].has('detach'))
  })
}

for (const [command, args] of Object.entries(WEBHOOK_COMMANDS)) {
  test(`${command} --detach.webhook sends again what the API could not queue`, async t => {
    const refusals = 5
    let requests = 0
    const server = http.createServer((req, res) => {
      requests++
      const isQueued = requests > refusals
      res.setHeader('content-type', 'application/json')
      res.setHeader('retry-after', '0.01')
      res.statusCode = isQueued ? 202 : 503
      res.end(
        JSON.stringify(
          isQueued
            ? { status: 'pending' }
            : { status: 'error', code: 'EDETACHQUEUE', message: 'Not queued' }
        )
      )
    })
    t.teardown(() => new Promise(resolve => server.close(resolve)))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))

    const { stdout } = await $('node', [
      bin,
      ...args(),
      '--detach.webhook=https://example.com/microlink',
      '--endpoint',
      `http://127.0.0.1:${server.address().port}`
    ])
    t.deepEqual(JSON.parse(stdout), { status: 'pending' })
    t.is(requests, refusals + 1)
  })
}

test('--detach is a flag: it never takes the url, and --detach=false is off', async t => {
  const { endpoint } = await listenSuccess(t)
  const before = await $('node', [
    bin,
    'metadata',
    '--detach',
    'https://example.com',
    '--endpoint',
    endpoint,
    '--trace'
  ])
  const on = new URL(JSON.parse(before.stdout).request.url)
  t.is(on.searchParams.get('url'), 'https://example.com')
  t.is(on.searchParams.get('detach'), 'true')

  const off = await $('node', [
    bin,
    'metadata',
    'https://example.com',
    '--detach=false',
    '--endpoint',
    endpoint,
    '--trace'
  ])
  t.is(
    new URL(JSON.parse(off.stdout).request.url).searchParams.get('detach'),
    'false'
  )
})

test('a 2xx page that is not JSON prints its status and an excerpt', async t => {
  const page = `<html>${'a'.repeat(5_000)}</html>`
  const server = http.createServer((req, res) => res.end(page))
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  await new Promise(resolve => server.listen(0, resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`
  const { stderr, exitCode } = await $('node', [bin, 'https://example.com', '--endpoint', endpoint]).catch(error => error)
  t.not(exitCode, 0)
  t.true(stderr.includes('EFATALCLIENT (200)'))
  t.true(stderr.includes(`${page.slice(0, 1_000)}…`))
  t.false(stderr.includes(page.slice(0, 1_001)))
})

for (const statusCode of [200, 501]) {
  test(`a ${statusCode} page that echoes the credentials prints none of them`, async t => {
    const server = http.createServer((req, res) => {
      res.statusCode = statusCode
      res.end(`<html>${JSON.stringify(req.headers)} ${req.url}</html>`)
    })
    t.teardown(() => new Promise(resolve => server.close(resolve)))
    await new Promise(resolve => server.listen(0, resolve))
    const { stderr, stdout, exitCode } = await $('node', [
      bin,
      'https://example.com',
      '--api-key',
      'ml_key_0001',
      '-H',
      'authorization: Bearer tok_auth_0002',
      '-H',
      'cookie: session=sess_cook_0004',
      '-H',
      'x-api-header-x-auth-token: tok_fwd_0005',
      '--endpoint',
      `http://127.0.0.1:${server.address().port}`
    ]).catch(error => error)
    t.not(exitCode, 0)
    t.true(stderr.includes('[redacted]'))
    for (const secret of [
      'ml_key_0001',
      'tok_auth_0002',
      'sess_cook_0004',
      'tok_fwd_0005'
    ]) {
      t.false(`${stdout}${stderr}`.includes(secret), secret)
    }
  })
}

const REFUSED_REQUEST_SECRETS = [
  'ml_key_0001',
  'ml_query_0002',
  'pass_prox_0003',
  'sess_query_0004',
  'tok_query_0005',
  'pass_site_0006'
]

for (const [name, toDetail] of Object.entries({
  refuses: () => 'The `proxy` is not valid.',
  'refuses and echoes': req =>
    `${decodeURIComponent(req.url)} ${req.headers['x-api-key']}`
})) {
  test(`a JSON error that ${name} a request prints none of its credentials`, async t => {
    const server = http.createServer((req, res) => {
      const detail = toDetail(req)
      res.writeHead(400, {
        'content-type': 'application/json',
        'x-request-id': encodeURIComponent(detail)
      })
      res.end(
        JSON.stringify({
          status: 'fail',
          code: 'EINVALQUERY',
          message: detail,
          data: { proxy: detail }
        })
      )
    })
    t.teardown(() => new Promise(resolve => server.close(resolve)))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { stderr, stdout, exitCode } = await $('node', [
      bin,
      'https://someone:pass_site_0006@example.com',
      '--api-key',
      'ml_key_0001',
      '--apikey',
      'ml_query_0002',
      '--proxy',
      'http://customer:pass_prox_0003@proxy.test:8080',
      '--headers.cookie',
      'session=sess_query_0004',
      '--headers.authorization',
      'Bearer tok_query_0005',
      '--endpoint',
      `http://127.0.0.1:${server.address().port}`
    ]).catch(error => error)
    t.not(exitCode, 0)
    t.true(stderr.includes('EINVALQUERY (400)'))
    t.true(stderr.includes('headers.cookie='))
    for (const secret of REFUSED_REQUEST_SECRETS) {
      t.false(`${stdout}${stderr}`.includes(secret), secret)
    }
  })
}
