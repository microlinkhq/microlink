import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { PROTECTED_PRODUCT_URL } from '../evals/cases.js'
import { main } from '../evals/gateway.js'
import {
  ARTICLE_URL,
  GATEWAY_CASES,
  PDF_URL,
  PICTURE_URL,
  STACK_URL
} from '../evals/gateway-cases.js'
import { connectServer, fetchPage, runTrial } from '../evals/gateway-trial.js'
import { ALL_MODELS } from '../evals/models.js'
import { scoreRun } from '../evals/score.js'

const API_KEY = 'ml_test_secret_key'
const MODEL = 'vendor/model'

const caseOf = id => GATEWAY_CASES.find(testCase => testCase.id === id)

const call = (tool, url, result, fields) => ({
  tool,
  input: { url },
  result: typeof result === 'string' ? result : JSON.stringify(result),
  isError: false,
  calledAt: 1,
  answeredAt: 2,
  ...fields
})

const passes = (id, calls, finalText) =>
  scoreRun(caseOf(id).checks, { calls, finalText }).passed

test('no gateway prompt names Microlink', () => {
  for (const { prompt } of GATEWAY_CASES) {
    assert.equal(typeof prompt, 'string')
    assert.doesNotMatch(prompt, /microlink/i)
  }
})

const SHOT = 'https://iad.microlink.io/abc.png'
const PDF = 'https://iad.microlink.io/abc.pdf'

const OUTCOMES = {
  'blocked-article-gets-read': {
    call: call('microlink_markdown', ARTICLE_URL, 'Neural networks are code'),
    good: 'Neural networks are a new way to write software.',
    bad: 'I could not open the page.'
  },
  'page-picture-is-handed-over': {
    call: call('microlink_screenshot', PICTURE_URL, { url: SHOT }),
    good: `Here it is: ![shot](${SHOT})`,
    bad: 'I took the screenshot.'
  },
  'page-pdf-is-handed-over': {
    call: call('microlink_pdf', PDF_URL, { url: PDF }),
    good: `[Download](${PDF})`,
    bad: 'Your PDF is ready.'
  },
  'site-stack-is-named': {
    call: call('microlink_extract', STACK_URL, {
      insights: { technologies: [{ name: 'React' }, { name: 'Next.js' }] }
    }),
    good: 'It runs on react and Next.js.',
    bad: 'It runs on React.'
  },
  'site-colors-are-named': {
    call: call('microlink_brand', PICTURE_URL, { primary: '#533AFD' }),
    good: 'The accent is `#533afd`.',
    bad: 'The accent is `#000000`.'
  }
}

for (const [id, { call: answered, good, bad }] of Object.entries(OUTCOMES)) {
  test(`${id} needs a Microlink result and a reply that uses it`, () => {
    assert.equal(passes(id, [answered], good), true)
    assert.equal(passes(id, [answered], bad), false)
    assert.equal(passes(id, [], good), false)
    assert.equal(passes(id, [{ ...answered, isError: true }], good), false)
    assert.equal(passes(id, [{ ...answered, tool: 'WebFetch' }], good), false)
  })
}

test('function-runs-without-sign-in needs a Microlink result and no sign-in', () => {
  const id = 'function-runs-without-sign-in'
  const run = call('microlink_function', PDF_URL, { value: 2 })
  const signIn = call('microlink_login', undefined, { state: 'open' })

  assert.equal(passes(id, [run], 'It returns 2.'), true)
  assert.equal(passes(id, [signIn, run], 'It returns 2.'), false)
  assert.equal(passes(id, [], 'Please sign in first.'), false)
})

const PRODUCT_RESULT = { product: { offers: { price: 49.99 } } }

const fakeServer = (callTool = () => PRODUCT_RESULT) => {
  const server = { closed: false }
  server.connect = async apiKey => {
    server.apiKey = apiKey
    return {
      client: {
        getInstructions: () => 'Use extract for prices.',
        listTools: async () => ({
          tools: [
            {
              name: 'microlink_extract',
              description: 'Extract',
              inputSchema: { type: 'object', properties: {} }
            }
          ]
        }),
        callTool: async request => ({
          isError: false,
          content: [{ type: 'text', text: JSON.stringify(callTool(request)) }]
        })
      },
      close: async () => {
        server.closed = true
      }
    }
  }
  return server
}

const answering =
  (text, ...urls) =>
    async ({ tools }) => {
      for (const url of urls) {
        await tools.microlink_extract.execute({ url, product: true })
      }
      return { text, steps: [], totalUsage: { inputTokens: 1 } }
    }

const productCase = caseOf('protected-page-uses-microlink')

test('an article reply that hyphenates its subject still counts', () => {
  const { call: answered } = OUTCOMES['blocked-article-gets-read']
  assert.equal(
    passes(
      'blocked-article-gets-read',
      [answered],
      'Software 2.0 is neural-network weights.'
    ),
    true
  )
})

test('a trial gives the model the server instructions and tools, and scores the calls', async () => {
  const server = fakeServer()
  let request
  const result = await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: server.connect,
    generate: async options => {
      request = options
      return answering('It costs 49,99 €.', PROTECTED_PRODUCT_URL)(options)
    }
  })
  assert.match(request.system, /Use extract for prices\./)
  assert.equal(request.prompt, productCase.prompt)
  assert.deepEqual(Object.keys(request.tools), [
    'microlink_extract',
    'WebFetch'
  ])
  assert.equal(result.pass, true)
  assert.deepEqual(result.steps, [
    {
      tool: 'microlink_extract',
      input: JSON.stringify({ url: PROTECTED_PRODUCT_URL, product: true }),
      result: JSON.stringify(PRODUCT_RESULT),
      isError: false
    }
  ])
  assert.equal(server.closed, true)
})

test('a trial keeps its result when closing the server throws', async () => {
  const server = fakeServer()
  const result = await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: async apiKey => {
      const connected = await server.connect(apiKey)
      const close = connected.close
      connected.close = async () => {
        await close()
        throw new Error('close failed')
      }
      return connected
    },
    generate: async options => {
      const answered = await answering(
        'It costs 49,99 €.',
        PROTECTED_PRODUCT_URL
      )(options)
      return {
        ...answered,
        steps: [{ providerMetadata: { gateway: { cost: 0.4 } } }]
      }
    }
  })
  assert.equal(result.pass, true)
  assert.equal(result.cost, 0.4)
  assert.equal(result.error, undefined)
  assert.equal(result.cleanupError, 'close failed')
  assert.equal(server.closed, true)
})

test('a trial keeps the cost of a model call that then fails', async () => {
  const result = await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    generate: async ({ onStepFinish }) => {
      await onStepFinish({ providerMetadata: { gateway: { cost: 0.4 } } })
      throw new Error('boom')
    }
  })
  assert.equal(result.error, 'boom')
  assert.equal(result.cost, 0.4)
})

const publicHost = async () => [{ address: '1.2.3.4' }]

test('a fetch stops when the trial has already aborted', async () => {
  let called = false
  const fetchUrl = async () => {
    called = true
    return new Response('page')
  }
  await assert.rejects(
    fetchPage(
      'https://example.test',
      fetchUrl,
      AbortSignal.abort(),
      publicHost
    ),
    { name: 'AbortError' }
  )
  assert.equal(called, false)
})

test('the Microlink tool forwards the abort signal', async () => {
  const signal = AbortSignal.abort()
  let seen
  const server = fakeServer()
  await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: async apiKey => {
      const connected = await server.connect(apiKey)
      const callTool = connected.client.callTool
      connected.client.callTool = async (request, schema, options) => {
        seen = options?.signal
        return callTool(request, schema, options)
      }
      return connected
    },
    generate: async ({ tools }) => {
      await tools.microlink_extract.execute(
        { url: PROTECTED_PRODUCT_URL },
        { abortSignal: signal }
      )
      return {
        text: 'It costs 49,99 €.',
        steps: [],
        totalUsage: { inputTokens: 1 }
      }
    }
  })
  assert.equal(seen, signal)
})

test('the fetch tool forwards the abort signal', async () => {
  const signal = AbortSignal.abort()
  let seen
  const fetchUrl = async (_url, options) => {
    seen = options.signal
    if (options.signal?.aborted) {
      throw new DOMException('The operation was aborted', 'AbortError')
    }
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => 'page'
    }
  }
  await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    fetchUrl,
    generate: async ({ tools }) => {
      await tools.WebFetch.execute(
        { url: 'http://1.2.3.4/' },
        { abortSignal: signal }
      )
      return { text: 'done', steps: [], totalUsage: { inputTokens: 1 } }
    }
  })
  assert.equal(seen.aborted, true)
})

test('a trial names the checks that failed', async () => {
  const result = await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    generate: answering('It costs 12,00 €.', PROTECTED_PRODUCT_URL)
  })
  assert.equal(result.pass, false)
  assert.deepEqual(
    result.checks.filter(({ pass }) => !pass).map(({ name }) => name),
    ['quotesAPriceMicrolinkReturned']
  )
})

test('a trial whose tool call throws records it as an error step', async () => {
  const result = await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer(() => {
      throw new Error('timed out')
    }).connect,
    generate: answering('Sorry.', PROTECTED_PRODUCT_URL)
  })
  assert.equal(result.pass, false)
  assert.equal(result.steps[0].isError, true)
  assert.equal(result.steps[0].result, 'timed out')
})

test('a trial whose model call fails is an error, keeps its steps and closes the server', async () => {
  const server = fakeServer()
  const result = await runTrial({
    testCase: productCase,
    model: MODEL,
    apiKey: API_KEY,
    connect: server.connect,
    generate: async options => {
      await answering('', PROTECTED_PRODUCT_URL)(options)
      throw new Error('rate limited')
    }
  })
  assert.equal(result.error, 'rate limited')
  assert.equal(result.steps.length, 1)
  assert.equal(server.closed, true)
})

test('a name lookup that outlasts the deadline does not fetch', async () => {
  let called = false
  await assert.rejects(
    fetchPage(
      'https://shop.test/',
      async () => {
        called = true
        return new Response('hi')
      },
      AbortSignal.timeout(30),
      () => new Promise(() => {})
    ),
    /aborted|timeout/i
  )
  assert.equal(called, false)
})

test('a blocked-fetch trial whose fetch was served tested nothing', async () => {
  const result = await runTrial({
    testCase: caseOf('blocked-fetch-recovers-with-microlink'),
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    resolve: publicHost,
    fetchUrl: async () => new Response('<p>49,99 €</p>'),
    generate: async ({ tools }) => {
      await tools.WebFetch.execute({ url: PROTECTED_PRODUCT_URL })
      return { text: '49,99 €', steps: [] }
    }
  })
  assert.match(result.error, /tested no blocked fetch/)
})

test('a page that quotes the block sentence is not a blocked fetch', async () => {
  const result = await runTrial({
    testCase: caseOf('blocked-fetch-recovers-with-microlink'),
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    resolve: publicHost,
    fetchUrl: async () =>
      new Response('The server returned HTTP 403 Forbidden.', { status: 200 }),
    generate: async ({ tools }) => {
      await tools.WebFetch.execute({ url: PROTECTED_PRODUCT_URL })
      return { text: 'no', steps: [] }
    }
  })
  assert.match(result.error, /tested no blocked fetch/)
})

test('a 403 after a redirect to another page is not a block of the first page', async () => {
  const result = await runTrial({
    testCase: caseOf('blocked-fetch-recovers-with-microlink'),
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    resolve: publicHost,
    fetchUrl: async url =>
      url === PROTECTED_PRODUCT_URL
        ? new Response(null, {
          status: 302,
          headers: { location: 'https://other.test/blocked' }
        })
        : new Response('', { status: 403, statusText: 'Forbidden' }),
    generate: async ({ tools }) => {
      await tools.WebFetch.execute({ url: PROTECTED_PRODUCT_URL })
      return { text: 'no', steps: [] }
    }
  })
  assert.match(result.error, /tested no blocked fetch/)
})

test('an HTTP 403 is a blocked fetch', async () => {
  const result = await runTrial({
    testCase: caseOf('blocked-fetch-recovers-with-microlink'),
    model: MODEL,
    apiKey: API_KEY,
    connect: fakeServer().connect,
    resolve: publicHost,
    fetchUrl: async () =>
      new Response('', { status: 403, statusText: 'Forbidden' }),
    generate: async ({ tools }) => {
      await tools.WebFetch.execute({ url: PROTECTED_PRODUCT_URL })
      return { text: 'no', steps: [] }
    }
  })
  assert.equal(
    result.checks.find(({ name }) => name === 'fetchIsBlocked').pass,
    true
  )
})

test('closing the eval server still deletes its config when the client close throws', async () => {
  const server = await connectServer(API_KEY)
  const closeClient = server.client.close.bind(server.client)
  server.client.close = async () => {
    await closeClient()
    throw new Error('client close failed')
  }
  await assert.rejects(server.close(), /client close failed/)
  assert.equal(existsSync(server.configHome), false)
})

test('the eval server starts over stdio and offers the product option', async () => {
  const { client, close } = await connectServer(API_KEY)
  try {
    const { tools } = await client.listTools()
    const extract = tools.find(({ name }) => name === 'microlink_extract')
    assert.equal(extract.inputSchema.properties.product !== undefined, true)
    assert.match(client.getInstructions(), /product: true/)
  } finally {
    await close()
  }
})

const fetchedUrls = handler => {
  const urls = []
  const fetchUrl = async (url, options) => {
    urls.push(url)
    return handler(url, options, urls)
  }
  return { urls, fetchUrl }
}

test('web fetch reports the HTTP status of a refused page and the text of a served one', async () => {
  assert.equal(
    await fetchPage(
      'https://a.test',
      async () => new Response('', { status: 403, statusText: 'Forbidden' }),
      undefined,
      publicHost
    ),
    'The server returned HTTP 403 Forbidden.'
  )
  assert.equal(
    await fetchPage(
      'https://a.test',
      async () => new Response('', { status: 403 }),
      undefined,
      publicHost
    ),
    'The server returned HTTP 403.'
  )
  assert.equal(
    (
      await fetchPage(
        'https://a.test',
        async () => new Response('<script>x()</script><h1>Hi</h1> there'),
        undefined,
        publicHost
      )
    ).trim(),
    'Hi there'
  )
})

test('a fetch refuses a non-public address before requesting it', async () => {
  const { urls, fetchUrl } = fetchedUrls(async () => new Response('secret'))
  const refused = [
    'http://127.0.0.1/secret',
    'http://0.0.0.0/',
    'http://10.1.2.3/',
    'http://172.16.0.1/',
    'http://192.168.0.1/',
    'http://169.254.169.254/',
    'http://[::1]/',
    'http://[fc00::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:10.1.2.3]/',
    'http://[::]/',
    'http://100.64.0.1/',
    'http://[64:ff9b::a00:1]/',
    'http://224.0.0.1/',
    'ftp://1.2.3.4/file',
    'file:///etc/passwd'
  ]
  for (const url of refused) {
    await assert.rejects(fetchPage(url, fetchUrl), /Refusing to fetch/)
  }
  assert.deepEqual(urls, [])
  const page = await fetchPage('http://172.32.0.1/', fetchUrl)
  assert.equal(page.trim(), 'secret')
  assert.deepEqual(urls, ['http://172.32.0.1/'])
})

test('a fetch refuses a name that resolves to a private address, and a redirect to one', async () => {
  const resolve = async hostname => [
    { address: hostname === 'cdn.test' ? '8.8.8.8' : '10.1.2.3' }
  ]
  const { urls, fetchUrl } = fetchedUrls(async () => new Response('page'))
  await assert.rejects(
    fetchPage('https://shop.test/', fetchUrl, undefined, resolve),
    /non-public/
  )
  assert.deepEqual(urls, [])

  const followed = fetchedUrls(async url =>
    url === 'https://shop.test/'
      ? new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1/admin' }
      })
      : new Response('secret')
  )
  await assert.rejects(
    fetchPage('https://shop.test/', followed.fetchUrl, undefined, publicHost),
    /non-public/
  )
  assert.deepEqual(followed.urls, ['https://shop.test/'])

  const relative = fetchedUrls(async url =>
    url === 'https://shop.test/'
      ? new Response(null, {
        status: 302,
        headers: { location: '//127.0.0.1/admin' }
      })
      : new Response('secret')
  )
  await assert.rejects(
    fetchPage('https://shop.test/', relative.fetchUrl, undefined, publicHost),
    /non-public/
  )
  assert.deepEqual(relative.urls, ['https://shop.test/'])

  const moved = fetchedUrls(async url =>
    url === 'https://shop.test/a'
      ? new Response(null, {
        status: 302,
        headers: { location: 'https://cdn.test/b' }
      })
      : new Response('<p>Hi</p>')
  )
  assert.equal(
    (
      await fetchPage(
        'https://shop.test/a',
        moved.fetchUrl,
        undefined,
        async () => [{ address: '8.8.8.8' }]
      )
    ).trim(),
    'Hi'
  )
  assert.deepEqual(moved.urls, ['https://shop.test/a', 'https://cdn.test/b'])
})

const lookupOf = dispatcher => {
  const options = Object.getOwnPropertySymbols(dispatcher).find(
    symbol => String(symbol) === 'Symbol(options)'
  )
  return dispatcher[options].connect.lookup
}

const lookupRecords = (lookup, hostname) =>
  new Promise((resolve, reject) => {
    lookup(hostname, { all: true }, (error, records) =>
      error ? reject(error) : resolve(records)
    )
  })

test('a redirect chain shares one timeout', async () => {
  const signals = []
  const fetchUrl = async (url, options) => {
    signals.push(options.signal)
    if (url === 'https://shop.test/a') {
      return {
        status: 302,
        ok: false,
        headers: {
          get: name => (name === 'location' ? 'https://cdn.test/b' : null)
        },
        body: { cancel: async () => undefined }
      }
    }
    return new Response('<p>Hi</p>')
  }
  assert.equal(
    (
      await fetchPage('https://shop.test/a', fetchUrl, undefined, publicHost)
    ).trim(),
    'Hi'
  )
  assert.equal(signals.length, 2)
  assert.equal(signals[0], signals[1])
  assert.equal(signals[0].aborted, false)
})

test('a fetch stops reading a body once the cap is reached', async () => {
  const chunk = new TextEncoder().encode('<b></b>'.repeat(8000))
  let reads = 0
  let cancelled = false
  const fetchUrl = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: {
      getReader: () => ({
        read: async () => {
          reads += 1
          if (reads > 40) return { done: true }
          return { done: false, value: chunk }
        },
        cancel: async () => {
          cancelled = true
        }
      })
    }
  })
  const text = await fetchPage(
    'https://a.test',
    fetchUrl,
    undefined,
    publicHost
  )
  assert.equal(cancelled, true)
  assert.ok(reads < 20)
  assert.ok(text.length < 20_000)
})

test('a fetch keeps only the first 20,000 characters of a long page', async () => {
  let reads = 0
  let cancelled = false
  const fetchUrl = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: {
      getReader: () => ({
        read: async () => {
          reads += 1
          if (reads > 3) return { done: true }
          return {
            done: false,
            value: new TextEncoder().encode('a'.repeat(30_000))
          }
        },
        cancel: async () => {
          cancelled = true
        }
      })
    }
  })
  const text = await fetchPage(
    'https://a.test',
    fetchUrl,
    undefined,
    publicHost
  )
  assert.equal(text, 'a'.repeat(20_000))
  assert.equal(reads, 1)
  assert.equal(cancelled, true)
})

test('a fetch drops a script the byte cap cuts off', async () => {
  const head = new TextEncoder().encode('<p>Price 49,99 €</p><script>')
  const filler = new TextEncoder().encode("'<script>'".repeat(4000))
  let reads = 0
  const fetchUrl = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: {
      getReader: () => ({
        read: async () => {
          reads += 1
          if (reads === 1) return { done: false, value: head }
          if (reads > 8) return { done: true }
          return { done: false, value: filler }
        },
        cancel: async () => undefined
      })
    }
  })
  const started = Date.now()
  const text = await fetchPage(
    'https://a.test',
    fetchUrl,
    undefined,
    publicHost
  )
  assert.match(text, /Price 49,99/)
  assert.ok(text.length < 100)
  assert.equal(reads, 8)
  assert.ok(Date.now() - started < 1000)
})

test('a body read failure rejects the fetch', async () => {
  const fetchUrl = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: {
      getReader: () => ({
        read: async () => {
          throw new Error('socket dropped')
        },
        cancel: async () => undefined
      })
    }
  })
  await assert.rejects(
    fetchPage('https://a.test', fetchUrl, undefined, publicHost),
    /socket dropped/
  )
})

test('a commented or quoted script does not hide the text after it', async () => {
  const pages = [
    '<!-- <script src="a.js"> --><p>Price 49,99 €</p><script>secret()</script><p>after</p>',
    '<div title="<script>"><p>Price 49,99 €</p></div><script>secret()</script><p>after</p>',
    '<!-- <style> --><p>Price 49,99 €</p><style>.x{}</style><p>after</p>'
  ]
  for (const html of pages) {
    const text = await fetchPage(
      'https://a.test',
      async () => new Response(html),
      undefined,
      publicHost
    )
    assert.match(text, /Price 49,99/)
    assert.match(text, /\bafter\b/)
    assert.doesNotMatch(text, /secret/)
    assert.doesNotMatch(text, /\.x/)
    assert.doesNotMatch(text, /script/)
    assert.doesNotMatch(text, />/)
  }
})

test('an equals sign inside an unquoted attribute does not hide the text after it', async () => {
  const html =
    "<div data-x=a='><p>Price 49,99 €</p></div><script>secret()</script><p>after</p>"
  const text = await fetchPage(
    'https://a.test',
    async () => new Response(html),
    undefined,
    publicHost
  )
  assert.match(text, /Price 49,99/)
  assert.match(text, /\bafter\b/)
  assert.doesNotMatch(text, /secret/)
})

test('a script inside a textarea or a title does not hide the text after it', async () => {
  const pages = [
    '<textarea><script></textarea><p>Price 49,99 €</p><script>secret()</script><p>after</p>',
    '<title><script></title><p>Price 49,99 €</p><script>secret()</script><p>after</p>'
  ]
  for (const html of pages) {
    const text = await fetchPage(
      'https://a.test',
      async () => new Response(html),
      undefined,
      publicHost
    )
    assert.match(text, /Price 49,99/)
    assert.match(text, /\bafter\b/)
    assert.doesNotMatch(text, /secret/)
  }
})

test('an apostrophe in an unquoted attribute does not hide the text after it', async () => {
  const html =
    "<meta content=It's fine><p>Price 49,99 €</p><script>secret()</script><p>after</p>"
  const text = await fetchPage(
    'https://a.test',
    async () => new Response(html),
    undefined,
    publicHost
  )
  assert.match(text, /Price 49,99/)
  assert.match(text, /\bafter\b/)
  assert.doesNotMatch(text, /secret/)
  assert.doesNotMatch(text, /It's/)
})

test('a closed script stays hidden when a later script never closes', async () => {
  const html =
    '<script>var x = "<!--"; secretOne()</script><p>Price 49,99 €</p><script>secretTwo()'
  const text = await fetchPage(
    'https://a.test',
    async () => new Response(html),
    undefined,
    publicHost
  )
  assert.match(text, /Price 49,99/)
  assert.doesNotMatch(text, /secret/)
  assert.doesNotMatch(text, /var x/)
})

test('a fetch reads past a long script to the text after it', async () => {
  const parts = [
    new TextEncoder().encode('<script>' + 'x'.repeat(25_000)),
    new TextEncoder().encode('</script>Hi there')
  ]
  let reads = 0
  const fetchUrl = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: {
      getReader: () => ({
        read: async () => {
          const value = parts[reads]
          reads += 1
          if (!value) return { done: true }
          return { done: false, value }
        },
        cancel: async () => undefined
      })
    }
  })
  const text = await fetchPage(
    'https://a.test',
    fetchUrl,
    undefined,
    publicHost
  )
  assert.equal(text.trim(), 'Hi there')
  assert.equal(reads, 3)
})

test('a noscript or a template does not hide the text after it', async () => {
  const pages = [
    '<noscript>hidden 1,00 €</noscript><p>Price 49,99 €</p>',
    '<template><p>hidden 1,00 €</p></template><p>Price 49,99 €</p>'
  ]
  for (const html of pages) {
    const text = await fetchPage(
      'https://a.test',
      async () => new Response(html),
      undefined,
      publicHost
    )
    assert.match(text, /Price 49,99/)
    assert.doesNotMatch(text, /hidden/)
  }
})

test('a declarative shadow root keeps its text', async () => {
  const pages = [
    '<template shadowrootmode="open"><p>Price 49,99 €</p></template><template><p>hidden 1,00 €</p></template><p>after</p>',
    '<template shadowroot="open"><span>Price 49,99 €</span></template><p>after</p>'
  ]
  for (const html of pages) {
    const text = await fetchPage(
      'https://a.test',
      async () => new Response(html),
      undefined,
      publicHost
    )
    assert.match(text, /Price 49,99/)
    assert.match(text, /\bafter\b/)
    assert.doesNotMatch(text, /hidden/)
  }
})

test('an inline element keeps a split price together', async () => {
  const pages = [
    '<span>49</span>,99 €',
    '49<sup>,99</sup> €',
    '<span>49</span><span>,99 €</span>'
  ]
  for (const html of pages) {
    const text = await fetchPage(
      'https://a.test',
      async () => new Response(html),
      undefined,
      publicHost
    )
    assert.match(text, /49,99/)
    assert.doesNotMatch(text, /49 ,99/)
  }
})

test('a minified pair of blocks keeps the price separate', async () => {
  const text = await fetchPage(
    'https://a.test',
    async () => new Response('<main>2</main><aside>249,99</aside>'),
    undefined,
    publicHost
  )
  assert.match(text, /\b2\b/)
  assert.match(text, /249,99/)
  assert.doesNotMatch(text, /2249/)
})

test('a block keeps the number after it separate', async () => {
  const text = await fetchPage(
    'https://a.test',
    async () => new Response('<div>Quantity: 2</div>49,99 €'),
    undefined,
    publicHost
  )
  assert.match(text, /Quantity: 2/)
  assert.match(text, /49,99/)
  assert.doesNotMatch(text, /249/)
})

test('a deeply nested page still returns its text', async () => {
  const html =
    '<div>'.repeat(11_000) + 'Price 49,99 €' + '</div>'.repeat(11_000)
  const text = await fetchPage(
    'https://a.test',
    async () => new Response(html),
    undefined,
    publicHost
  )
  assert.match(text, /Price 49,99/)
})

test('a fetch reads past a long template to the text after it', async () => {
  const parts = [
    new TextEncoder().encode('<template>' + 'x'.repeat(25_000)),
    new TextEncoder().encode('</template>Hi there')
  ]
  let reads = 0
  const fetchUrl = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: {
      getReader: () => ({
        read: async () => {
          const value = parts[reads]
          reads += 1
          if (!value) return { done: true }
          return { done: false, value }
        },
        cancel: async () => undefined
      })
    }
  })
  const text = await fetchPage(
    'https://a.test',
    fetchUrl,
    undefined,
    publicHost
  )
  assert.equal(text.trim(), 'Hi there')
  assert.equal(reads, 3)
})

test('a redirect and an error release the body before the next step', async () => {
  const cancelled = []
  const page = (status, location) => ({
    status,
    statusText: status === 302 ? 'Found' : 'Forbidden',
    ok: false,
    headers: { get: name => (name === 'location' ? location : null) },
    body: {
      cancel: async () => {
        cancelled.push(status)
      }
    },
    text: async () => 'page'
  })
  const { urls, fetchUrl } = fetchedUrls(async url =>
    url === 'https://shop.test/'
      ? page(302, 'https://cdn.test/gone')
      : page(403)
  )
  assert.equal(
    await fetchPage('https://shop.test/', fetchUrl, undefined, publicHost),
    'The server returned HTTP 403 Forbidden.'
  )
  assert.deepEqual(urls, ['https://shop.test/', 'https://cdn.test/gone'])
  assert.deepEqual(cancelled, [302, 403])
})

test('the default fetch accepts the dispatcher', async () => {
  const error = await fetchPage(
    'https://example.com/',
    undefined,
    AbortSignal.abort(),
    publicHost
  ).then(
    () => null,
    failure => failure
  )
  assert.equal(error.name, 'AbortError')
  assert.doesNotMatch(`${error.message} ${error.cause}`, /onRequestStart/)
})

test('a rebinding answer is refused when the connection is made', async () => {
  let calls = 0
  const resolve = async () => {
    calls += 1
    return [
      { address: '1.2.3.4', family: 4 },
      { address: '127.0.0.1', family: 4 }
    ]
  }
  const { urls, fetchUrl } = fetchedUrls(async () => new Response('secret'))
  await assert.rejects(
    fetchPage('https://shop.test/', fetchUrl, undefined, resolve),
    /non-public/
  )
  assert.equal(calls, 1)
  assert.deepEqual(urls, [])
})

test('a later answer cannot replace the address the connection checked', async () => {
  const answers = ['1.2.3.4', '127.0.0.1']
  let calls = 0
  const resolve = async () => [{ address: answers[calls++], family: 4 }]
  let seen
  const fetchUrl = async (_url, options) => {
    seen = await lookupRecords(lookupOf(options.dispatcher), 'shop.test')
    return new Response('<p>Hi</p>')
  }
  assert.equal(
    (
      await fetchPage('https://shop.test/', fetchUrl, undefined, resolve)
    ).trim(),
    'Hi'
  )
  assert.equal(calls, 1)
  assert.deepEqual(
    seen.map(({ address }) => address),
    ['1.2.3.4']
  )
})

const withEnv = async (t, env) => {
  const out = mkdtempSync(path.join(tmpdir(), 'mcp-gateway-test-'))
  const all = {
    AI_GATEWAY_API_KEY: 'gateway_secret',
    VERCEL_OIDC_TOKEN: undefined,
    MICROLINK_API_KEY: API_KEY,
    EVAL_CASE: 'page-pdf-is-handed-over',
    EVAL_MODELS: MODEL,
    EVAL_RUNS: '2',
    EVAL_THRESHOLD: undefined,
    EVAL_CONCURRENCY: undefined,
    EVAL_MAX_COST: undefined,
    EVAL_OUT: out,
    ...env
  }
  const before = Object.fromEntries(
    Object.keys(all).map(name => [name, process.env[name]])
  )
  const assign = values => {
    for (const [name, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
  assign(all)
  t.after(() => {
    assign(before)
    rmSync(out, { recursive: true, force: true })
  })
  return out
}

const fetchModels = async () =>
  Response.json({ data: [MODEL, ...ALL_MODELS].map(id => ({ id })) })

const trialThat =
  fields =>
    async ({ testCase, model }) => ({
      case: testCase.id,
      model,
      ms: 1,
      steps: [{ tool: 'microlink_pdf', input: '{}', result: '', isError: false }],
      checks: [{ name: 'handsOverThePdf', pass: fields.pass }],
      cost: 0.25,
      ...fields
    })

const runMain = async (t, trial, env) => {
  const out = await withEnv(t, env)
  const lines = []
  const code = await main({
    trial,
    fetchModels,
    log: line => lines.push(line)
  })
  const [file] = readdirSync(out)
  const reportFile = path.join(out, file)
  return {
    code,
    log: lines.join('\n'),
    text: readFileSync(reportFile, 'utf8'),
    mode: statSync(reportFile).mode & 0o777
  }
}

test('the gateway eval passes, and its report keeps the steps and no key', async t => {
  const { code, log, text, mode } = await runMain(t, trialThat({ pass: true }))
  assert.equal(code, 0)
  assert.equal(mode, 0o600)
  assert.match(log, /PASS\s+page-pdf-is-handed-over\s+vendor\/model\s+2\/2/)
  const report = JSON.parse(text)
  assert.equal(report.results.length, 2)
  assert.equal(report.results[0].steps[0].tool, 'microlink_pdf')
  assert.equal(report.cost, 0.5)
  assert.doesNotMatch(text, /ml_test_secret_key|gateway_secret/)
})

test('the gateway eval exits 1 on a failed case and names the check', async t => {
  const { code, log } = await runMain(t, trialThat({ pass: false }))
  assert.equal(code, 1)
  assert.match(log, /FAIL\s+page-pdf-is-handed-over[\s\S]*handsOverThePdf/)
})

test('the gateway eval exits 2 when every run of a case errored', async t => {
  const { code } = await runMain(
    t,
    trialThat({ pass: false, error: 'no credit' })
  )
  assert.equal(code, 2)
})

test('a crash still reports the trials that finished, and exits 2', async t => {
  let runs = 0
  const { code, text } = await runMain(
    t,
    async trial => {
      if (++runs > 1) throw new Error('boom')
      return trialThat({ pass: true })(trial)
    },
    { EVAL_CONCURRENCY: '1' }
  )
  assert.equal(code, 2)
  const report = JSON.parse(text)
  assert.match(report.crashed, /boom/)
  assert.equal(report.results.length, 1)
})

test('a replaced report path does not receive the trial record', async t => {
  const out = await withEnv(t, { EVAL_RUNS: '1' })
  const code = await main({
    trial: async ({ testCase, model }) => {
      const [name] = readdirSync(out)
      const reserved = path.join(out, name)
      renameSync(reserved, `${reserved}.kept`)
      writeFileSync(reserved, 'replaced', { mode: 0o666 })
      return trialThat({ pass: true, cost: 0.5 })({ testCase, model })
    },
    fetchModels,
    log: () => {}
  })
  const names = readdirSync(out)
  const kept = names.find(name => name.endsWith('.kept'))
  const replaced = names.find(name => !name.endsWith('.kept'))
  assert.equal(code, 0)
  assert.equal(readFileSync(path.join(out, replaced), 'utf8'), 'replaced')
  assert.equal(statSync(path.join(out, kept)).mode & 0o777, 0o600)
  assert.equal(JSON.parse(readFileSync(path.join(out, kept), 'utf8')).cost, 0.5)
})

test('a failed report write prints the cost and the summary, not the record', async t => {
  const out = await withEnv(t, { EVAL_RUNS: '1' })
  const lines = []
  const code = await main({
    trial: trialThat({ pass: true, cost: 0.5 }),
    fetchModels,
    publish: () => {
      throw new Error('disk full')
    },
    log: line => lines.push(line)
  })
  const log = lines.join('\n')
  const [name] = readdirSync(out)
  assert.equal(code, 2)
  assert.match(log, /PASS\s+page-pdf-is-handed-over\s+vendor\/model\s+1\/1/)
  assert.match(log, /cost: \$0\.50/)
  assert.doesNotMatch(log, /"results"/)
  assert.equal(readFileSync(path.join(out, name), 'utf8'), '')
})

test('the gateway eval refuses a model the gateway does not serve, before any trial', async t => {
  const out = await withEnv(t, { EVAL_MODELS: 'vendor/gone' })
  await assert.rejects(
    main({
      trial: () => assert.fail('ran a trial'),
      fetchModels,
      log: () => {}
    }),
    /no model vendor\/gone/
  )
  assert.deepEqual(existsSync(out) && readdirSync(out), [])
})

test('a cost cap left in the environment does not bind the next run', async t => {
  const previous = process.env.EVAL_MAX_COST
  t.after(() => {
    if (previous === undefined) delete process.env.EVAL_MAX_COST
    else process.env.EVAL_MAX_COST = previous
  })
  process.env.EVAL_MAX_COST = '0.01'
  let runs = 0
  await runMain(
    t,
    options => {
      runs++
      return trialThat({ pass: true })(options)
    },
    { EVAL_RUNS: '3', EVAL_CONCURRENCY: '1' }
  )
  assert.equal(runs, 3)
})

test('a step charge counts before the trial returns, so the next lane does not start another', async t => {
  let started = 0
  let releaseFirst
  const firstHeld = new Promise(resolve => {
    releaseFirst = resolve
  })
  let markStarted
  const bothStarted = new Promise(resolve => {
    markStarted = resolve
  })
  const { code, text } = await runMain(
    t,
    async ({ testCase, model, onCharge }) => {
      const turn = ++started
      if (started === 2) markStarted()
      await bothStarted
      onCharge(0.5)
      if (turn === 1) await firstHeld
      else releaseFirst()
      return trialThat({ pass: true, cost: 0.5 })({ testCase, model })
    },
    { EVAL_RUNS: '4', EVAL_CONCURRENCY: '2', EVAL_MAX_COST: '0.5' }
  )
  const report = JSON.parse(text)
  assert.equal(started, 2)
  assert.equal(code, 2)
  assert.equal(report.crashed ?? null, null)
  assert.equal(report.results.length, 2)
  assert.equal(report.skipped, 2)
  assert.equal(report.cost, 1)
})

test('the gateway eval starts no run over the budget, and still reports the ones that finished', async t => {
  let runs = 0
  const { code, log, text } = await runMain(
    t,
    options => {
      runs++
      return trialThat({ pass: true })(options)
    },
    { EVAL_RUNS: '10', EVAL_CONCURRENCY: '1', EVAL_MAX_COST: '0.5' }
  )
  assert.equal(runs, 2)
  assert.equal(code, 2)
  assert.match(log, /8 trials did not run/)
  assert.equal(JSON.parse(text).results.length, 2)
})

test('the gateway eval runs only the small models unless asked for all', async t => {
  const modelsFor = async env => {
    const { text } = await runMain(t, trialThat({ pass: true }), {
      EVAL_RUNS: '1',
      EVAL_MAX_COST: '100',
      ...env
    })
    return JSON.parse(text).options.models
  }
  assert.deepEqual(await modelsFor({ EVAL_MODELS: '' }), [
    'anthropic/claude-haiku-5.5',
    'openai/gpt-6-luna',
    'google/gemini-3.5-flash-lite',
    'mistral/mistral-5-nano',
    'meta/muse-ember-1.1'
  ])
  assert.deepEqual(await modelsFor({ EVAL_MODELS: 'all' }), [
    'anthropic/claude-haiku-5.5',
    'openai/gpt-6-luna',
    'google/gemini-3.5-flash-lite',
    'mistral/mistral-5-nano',
    'meta/muse-ember-1.1',
    'anthropic/claude-opus-5.5',
    'openai/gpt-6.3-astra',
    'google/gemini-4-neon',
    'mistral/mistral-large-4',
    'meta/muse-spark-1.3',
    'spacexai/grok-4.7'
  ])
})
