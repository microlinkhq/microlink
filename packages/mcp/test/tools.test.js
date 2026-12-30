import test from 'node:test'
import assert from 'node:assert/strict'

import { z } from 'zod'

import { metadata } from '../src/tools/metadata.js'
import { brand } from '../src/tools/brand.js'
import { markdown } from '../src/tools/markdown.js'
import { screenshot } from '../src/tools/screenshot.js'
import { pdf } from '../src/tools/pdf.js'
import { lighthouse } from '../src/tools/lighthouse.js'
import { extract } from '../src/tools/extract.js'
import { PRODUCT_RULE } from '../src/product-rule.js'
import { search } from '../src/tools/search.js'
import { fn } from '../src/tools/function.js'
import { signIn } from '../src/tools/login.js'
import { tools } from '../src/tools/index.js'

// Capture the handler each tool registers so we can invoke it directly, then
// stub `fetch` to inspect the request the tool builds via the microlink.io
// library and the tool result it returns.
function captureTool (registerTool) {
  const handlers = {}
  registerTool({
    registerTool: (name, _config, handler) => {
      handlers[name] = handler
    }
  })
  return handlers
}

function withStubbedRequest (t, run, { data = {}, status = 200 } = {}) {
  const originalFetch = globalThis.fetch
  const originalEnvKey = process.env.MICROLINK_API_KEY

  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnvKey === undefined) delete process.env.MICROLINK_API_KEY
    else process.env.MICROLINK_API_KEY = originalEnvKey
  })

  delete process.env.MICROLINK_API_KEY

  let requestUrl
  globalThis.fetch = async input => {
    requestUrl = new URL(input instanceof Request ? input.url : input)
    const body =
      status === 200
        ? { status: 'success', data }
        : { status: 'fail', code: 'ETEST', message: 'boom' }
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    })
  }

  return run(() => requestUrl)
}

test('microlink_metadata forwards `meta: false` and returns the data object', async t => {
  const handlers = captureTool(metadata)
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_metadata(
        { url: 'https://example.com', meta: false },
        {}
      )
      assert.equal(getUrl().searchParams.get('meta'), 'false')
      assert.deepEqual(res.structuredContent.data, { title: 'Example' })
      assert.ok(!res.isError)
    },
    { data: { title: 'Example' } }
  )
})

test('microlink_brand sends `brand=true` and returns data.brand', async t => {
  const handlers = captureTool(brand)
  const design = { colorScheme: 'light', colors: { primary: '#533AFD' } }
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_brand(
        { url: 'https://stripe.com' },
        {}
      )
      assert.equal(getUrl().searchParams.get('brand'), 'true')
      assert.equal(getUrl().searchParams.get('meta'), 'false')
      assert.deepEqual(res.structuredContent.data, design)
      assert.ok(!res.isError)
    },
    { data: { brand: design } }
  )
})

test('microlink_brand maps each group to brand.<group>', async t => {
  const handlers = captureTool(brand)
  await withStubbedRequest(t, async getUrl => {
    await handlers.microlink_brand(
      {
        url: 'https://stripe.com',
        logo: false,
        components: 'false',
        colorScheme: 'dark'
      },
      {}
    )
    const params = getUrl().searchParams
    assert.equal(params.get('brand.logo'), 'false')
    assert.equal(params.get('brand.components'), 'false')
    assert.equal(params.get('brand'), null)
    assert.equal(params.get('logo'), null)
    assert.equal(params.get('colorScheme'), 'dark')
  })
})

const PRODUCT_PARAM = 'data.product.evaluate'

test('microlink_extract with `product` runs the product rule next to the caller rules', async t => {
  const product = {
    name: 'Coffee',
    sku: 'C1',
    offers: { price: 50, priceCurrency: 'EUR' },
    numbers: ['only 55 €']
  }
  const handlers = captureTool(extract)
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_extract(
        {
          url: 'https://example.com',
          product: true,
          data: { title: { selector: 'h1' } }
        },
        {}
      )
      const params = getUrl().searchParams
      assert.equal(params.get(PRODUCT_PARAM), PRODUCT_RULE)
      assert.equal(params.get('data.title.selector'), 'h1')
      assert.equal(params.has('product'), false)
      assert.deepEqual(res.structuredContent.data.product, {
        name: 'Coffee',
        sku: 'C1',
        offers: {
          price: 50,
          priceCurrency: 'EUR',
          shownOnPage: false,
          priceWithVat: 55
        }
      })
    },
    { data: { product, title: 'Coffee' } }
  )
})

test('microlink_extract returns `product: null` on a page without one', async t => {
  const handlers = captureTool(extract)
  await withStubbedRequest(
    t,
    async () => {
      const res = await handlers.microlink_extract(
        { url: 'https://example.com', product: 'true' },
        {}
      )
      assert.equal(res.isError, false)
      assert.deepEqual(res.structuredContent.data, { product: null })
    },
    { data: { product: null } }
  )
})

test('microlink_extract `product` replaces a caller rule of that name', async t => {
  const handlers = captureTool(extract)
  await withStubbedRequest(t, async getUrl => {
    await handlers.microlink_extract(
      {
        url: 'https://example.com',
        product: true,
        data: { product: { selector: '.price' } }
      },
      {}
    )
    const params = getUrl().searchParams
    assert.equal(params.get(PRODUCT_PARAM), PRODUCT_RULE)
    assert.equal(params.has('data.product.selector'), false)
  })
})

test('microlink_extract with `product` leaves a null result alone', async t => {
  const handlers = captureTool(extract)
  await withStubbedRequest(
    t,
    async () => {
      const res = await handlers.microlink_extract(
        { url: 'https://example.com', product: true },
        {}
      )
      assert.equal(res.isError, false)
      assert.equal(res.structuredContent.data, null)
    },
    { data: null }
  )
})

test('microlink_extract without data sends no rules', async t => {
  const handlers = captureTool(extract)
  await withStubbedRequest(t, async getUrl => {
    const res = await handlers.microlink_extract(
      { url: 'https://example.com' },
      {}
    )
    assert.equal(res.isError, false)
    const params = getUrl().searchParams
    assert.equal(
      [...params.keys()].some(key => key.startsWith('data.')),
      false
    )
  })
})

test('microlink_extract without `product` sends only the caller rules', async t => {
  const handlers = captureTool(extract)
  await withStubbedRequest(t, async getUrl => {
    for (const product of [undefined, false]) {
      await handlers.microlink_extract(
        {
          url: 'https://example.com',
          product,
          data: { product: { selector: '.price' } }
        },
        {}
      )
      const params = getUrl().searchParams
      assert.equal(params.has(PRODUCT_PARAM), false)
      assert.equal(params.has('product'), false)
      assert.equal(params.get('data.product.selector'), '.price')
    }
  })
})

test('microlink_brand returns null when the URL is not HTML', async t => {
  const handlers = captureTool(brand)
  await withStubbedRequest(
    t,
    async () => {
      const res = await handlers.microlink_brand(
        { url: 'https://example.com/file.pdf' },
        {}
      )
      assert.ok(!res.isError)
      assert.equal(res.structuredContent.data, null)
    },
    { data: { brand: null } }
  )
})

test('microlink_markdown scopes to `selector` and returns a string', async t => {
  const handlers = captureTool(markdown)
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_markdown(
        { url: 'https://example.com', selector: 'article' },
        {}
      )
      assert.equal(
        getUrl().searchParams.get('data.markdown.selector'),
        'article'
      )
      assert.equal(getUrl().searchParams.get('data.markdown.attr'), 'markdown')
      assert.equal(res.structuredContent.data, '# Hello')
    },
    { data: { markdown: '# Hello' } }
  )
})

test('microlink_markdown sends the trim options on the markdown rule', async t => {
  const handlers = captureTool(markdown)
  await withStubbedRequest(
    t,
    async getUrl => {
      await handlers.microlink_markdown(
        {
          url: 'https://example.com',
          exclude: 'nav',
          toc: false,
          images: false,
          links: false
        },
        {}
      )
      const q = getUrl().searchParams
      assert.equal(q.get('data.markdown.exclude'), 'nav')
      assert.equal(q.get('data.markdown.toc'), 'false')
      assert.equal(q.get('data.markdown.images'), 'false')
      assert.equal(q.get('data.markdown.links'), 'false')
      assert.equal(q.get('toc'), null)
      assert.equal(q.get('images'), null)
    },
    { data: { markdown: '# Hello' } }
  )
})

test('microlink_markdown sends chunk on the markdown rule and returns the chunks', async t => {
  const handlers = captureTool(markdown)
  const chunks = [{ text: '# Hello', tokens: 2, headings: ['Hello'] }]
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_markdown(
        { url: 'https://example.com', chunk: { tokens: 1024, overlap: 128 } },
        {}
      )
      const q = getUrl().searchParams
      assert.equal(q.get('data.markdown.chunk.tokens'), '1024')
      assert.equal(q.get('data.markdown.chunk.overlap'), '128')
      assert.equal(q.get('chunk.tokens'), null)
      assert.deepEqual(res.structuredContent.data, chunks)
      assert.ok(!res.isError)
    },
    { data: { markdown: chunks } }
  )
})

test('microlink_markdown sends `chunk: true` as is', async t => {
  const handlers = captureTool(markdown)
  await withStubbedRequest(
    t,
    async getUrl => {
      await handlers.microlink_markdown(
        { url: 'https://example.com', chunk: 'true' },
        {}
      )
      assert.equal(getUrl().searchParams.get('data.markdown.chunk'), 'true')
    },
    { data: { markdown: [] } }
  )
})

test('microlink_markdown sends an empty chunk object as `chunk: true`', async t => {
  const handlers = captureTool(markdown)
  await withStubbedRequest(
    t,
    async getUrl => {
      await handlers.microlink_markdown(
        { url: 'https://example.com', chunk: {} },
        {}
      )
      assert.equal(getUrl().searchParams.get('data.markdown.chunk'), 'true')
    },
    { data: { markdown: [] } }
  )
})

test('microlink_markdown refuses `toc: true` with chunk before any request', async t => {
  const handlers = captureTool(markdown)
  await withStubbedRequest(t, async getUrl => {
    const res = await handlers.microlink_markdown(
      { url: 'https://example.com', chunk: true, toc: true },
      {}
    )
    assert.equal(res.isError, true)
    assert.equal(getUrl(), undefined)
  })
})

test('microlink_markdown forwards waitUntil and javascript', async t => {
  const handlers = captureTool(markdown)
  await withStubbedRequest(
    t,
    async getUrl => {
      await handlers.microlink_markdown(
        {
          url: 'https://example.com',
          javascript: true,
          waitUntil: 'networkidle0'
        },
        {}
      )
      const q = getUrl().searchParams
      assert.equal(q.get('javascript'), 'true')
      assert.equal(q.get('waitUntil'), 'networkidle0')
    },
    { data: { markdown: '# Hello' } }
  )
})

test('microlink_screenshot nests config (animated) and keeps device top-level', async t => {
  const handlers = captureTool(screenshot)
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_screenshot(
        {
          url: 'https://example.com',
          screenshot: { animated: true, fullPage: true },
          device: 'iPhone 11'
        },
        {}
      )
      const q = getUrl().searchParams
      assert.equal(q.get('screenshot.animated'), 'true')
      assert.equal(q.get('screenshot.fullPage'), 'true')
      assert.equal(q.get('device'), 'iPhone 11')
      assert.equal(q.get('meta'), 'false')
      assert.equal(res.structuredContent.data.url, 'https://cdn/x.png')
    },
    { data: { screenshot: { url: 'https://cdn/x.png', type: 'png' } } }
  )
})

test('microlink_screenshot nests quality under screenshot', async t => {
  const handlers = captureTool(screenshot)
  await withStubbedRequest(
    t,
    async getUrl => {
      await handlers.microlink_screenshot(
        {
          url: 'https://example.com',
          screenshot: { type: 'jpeg', quality: 50 }
        },
        {}
      )
      const q = getUrl().searchParams
      assert.equal(q.get('screenshot.type'), 'jpeg')
      assert.equal(q.get('screenshot.quality'), '50')
      assert.equal(q.get('quality'), null)
    },
    { data: { screenshot: { url: 'https://cdn/x.jpg', type: 'jpeg' } } }
  )
})

test('microlink_pdf nests config', async t => {
  const handlers = captureTool(pdf)
  await withStubbedRequest(t, async getUrl => {
    await handlers.microlink_pdf(
      { url: 'https://example.com', pdf: { format: 'A4' } },
      {}
    )
    assert.equal(getUrl().searchParams.get('pdf.format'), 'A4')
  })
})

test('microlink_lighthouse scopes insights', async t => {
  const lhHandlers = captureTool(lighthouse)
  await withStubbedRequest(t, async getUrl => {
    await lhHandlers.microlink_lighthouse({ url: 'https://example.com' }, {})
    assert.equal(getUrl().searchParams.get('insights.lighthouse'), 'true')
    assert.equal(getUrl().searchParams.get('insights.technologies'), 'false')
  })
})

test('microlink_search builds a Google query request', async t => {
  const handlers = captureTool(search)
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_search(
        { query: 'lotus elise', limit: 5 },
        {}
      )
      const target = getUrl().searchParams.get('url')
      assert.match(target, /microlink\.google/)
      assert.match(target, /lotus\+elise/)
      assert.ok(Array.isArray(res.structuredContent.data.results))
    },
    { data: { results: [] } }
  )
})

test('microlink_function sends the function param and returns its value', async t => {
  const handlers = captureTool(fn)
  await withStubbedRequest(
    t,
    async getUrl => {
      const res = await handlers.microlink_function(
        { url: 'https://example.com', code: '() => 42' },
        {}
      )
      assert.ok(getUrl().searchParams.get('function'))
      assert.equal(res.structuredContent.data.value, 42)
    },
    { data: { function: { isFulfilled: true, value: 42 } } }
  )
})

test('every tool declares a human-friendly title', () => {
  const configs = {}
  tools({
    registerTool: (name, config) => {
      configs[name] = config
    }
  })
  for (const [name, config] of Object.entries(configs)) {
    assert.ok(
      typeof config.title === 'string' && config.title.length > 0,
      `${name} has a title`
    )
    assert.equal(
      config.annotations.title,
      config.title,
      `${name} repeats its title in annotations.title`
    )
  }
})

test('every product tool links its API docs; account and site tools have none', () => {
  const productTools = [
    'metadata',
    'brand',
    'markdown',
    'extract',
    'screenshot',
    'pdf',
    'lighthouse',
    'search',
    'sitemap',
    'crawl',
    'function'
  ]
  for (const hints of ['local', 'remote']) {
    const configs = {}
    tools(
      {
        registerTool: (name, config) => {
          configs[name] = config
        }
      },
      { hints }
    )
    const docsOf = {
      ...Object.fromEntries(productTools.map(product => [product, product])),
      load_metrics: 'function',
      seo: 'function',
      x: 'function',
      amazon: 'extract',
      ...Object.fromEntries(
        [
          'facebook',
          'github',
          'instagram',
          'linkedin',
          'spotify',
          'substack',
          'tiktok',
          'youtube'
        ].map(site => [site, 'metadata'])
      )
    }
    for (const [tool, product] of Object.entries(docsOf)) {
      assert.ok(
        configs[`microlink_${tool}`].description.endsWith(
          ` Docs: https://microlink.io/docs/sdk/methods/${product}`
        ),
        `microlink_${tool} links its docs with ${hints} hints`
      )
    }
    const toolsWithoutDocs = Object.keys(configs).filter(
      name => !Object.hasOwn(docsOf, name.replace(/^microlink_/, ''))
    )
    assert.deepEqual(toolsWithoutDocs.sort(), [
      'microlink_create_checkout_session',
      'microlink_docs',
      'microlink_get_checkout_session',
      'microlink_list_plans',
      'microlink_login'
    ])
    for (const name of toolsWithoutDocs) {
      assert.doesNotMatch(
        configs[name].description,
        /Docs: https:/,
        `${name} does not link product docs with ${hints} hints`
      )
    }
  }
})

test('product tool descriptions name the job, not every parameter', () => {
  const configs = {}
  tools({
    registerTool: (name, config) => {
      configs[name] = config
    }
  })

  assert.doesNotMatch(configs.microlink_screenshot.description, /fullPage/)
  assert.doesNotMatch(configs.microlink_pdf.description, /pageRanges/)
  assert.doesNotMatch(configs.microlink_extract.description, /selectorAll/)
  assert.match(
    configs.microlink_extract.description,
    /a catch with a binding such as `catch \(err\) \{`/
  )
  assert.match(
    configs.microlink_extract.description,
    /With `product: true`, returns `product`: the name, sku and offers/
  )
  assert.match(
    configs.microlink_extract.description,
    /`phones` \(set `country` to also find local numbers\)/
  )
  assert.doesNotMatch(
    JSON.stringify(configs.microlink_extract),
    /querySelectorAll/
  )
})

test('errors are surfaced as MCP isError with code/message', async t => {
  const handlers = captureTool(metadata)
  await withStubbedRequest(
    t,
    async () => {
      const res = await handlers.microlink_metadata(
        { url: 'https://example.com' },
        {}
      )
      assert.equal(res.isError, true)
      assert.equal(res.structuredContent, undefined)
      assert.ok(JSON.parse(res.content[0].text).message)
    },
    { status: 400 }
  )
})

const describeTool = (tool, settings) => {
  let description
  tool(
    {
      registerTool: (name, config) => {
        description = config.description
      }
    },
    settings
  )
  return description
}

test('search and function say to call them before signing in', () => {
  for (const tool of [search, fn]) {
    const local = describeTool(tool, { hints: 'local' })
    assert.match(
      local,
      /Call it first, without signing in: it uses the API key of `apiKey`, a saved login, or MICROLINK_API_KEY, and you cannot see whether one is saved/
    )
    assert.match(
      local,
      /Only when it answers that the key is missing or invalid, call `microlink_login`/
    )
    for (const settings of [
      { hints: 'remote' },
      { hints: 'local', headerApiKey: false }
    ]) {
      assert.doesNotMatch(describeTool(tool, settings), /microlink_login/)
    }
  }
  assert.match(
    describeTool(search, { hints: 'local' }),
    /or the checkout tools \(to buy a plan\)/
  )
})

test('microlink_login says when to sign in, and what needs a key first', () => {
  const local = describeTool(signIn, { hints: 'local' })
  assert.match(
    local,
    /after a tool answers that its API key is missing or invalid \(`EAUTH`\), when the free daily quota is spent and the human already has a key, or when the human asks to sign in/
  )
  assert.match(local, /`network` in `microlink_extract`/)
  assert.match(
    local,
    /never call this before trying them, since a key may be saved already and you cannot see it/
  )
})

test('microlink_function says it needs an API key, and how to get one', () => {
  const describe = settings => describeTool(fn, settings)

  const local = describe({ hints: 'local' })
  assert.match(
    local,
    /sign up for a free key, which works, at https:\/\/dashboard\.microlink\.io\/signup/
  )

  const explicit = describe({ hints: 'local', headerApiKey: false })
  assert.match(
    explicit,
    /Requires an API key passed as `apiKey`; the free one works/
  )
  assert.match(explicit, /does not read a saved login/)

  assert.match(
    describe({ hints: 'remote' }),
    /Runs on the API keys of the signed-in Microlink account/
  )
})

test('tools declare read-only annotations; microlink_function is the exception', () => {
  const configs = {}
  const capture = registerTool => {
    registerTool({
      registerTool: (name, config) => {
        configs[name] = config
      }
    })
  }
  capture(metadata)
  capture(screenshot)
  capture(fn)

  assert.deepEqual(configs.microlink_metadata.annotations, {
    title: 'Metadata',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: true
  })
  assert.deepEqual(configs.microlink_screenshot.annotations, {
    title: 'Screenshot',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: true
  })
  assert.deepEqual(configs.microlink_function.annotations, {
    title: 'Function',
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: true
  })
})

test('invalid input returns an MCP error without success-only structuredContent', async t => {
  const handlers = captureTool(metadata)

  const res = await handlers.microlink_metadata({}, {})

  assert.equal(res.isError, true)
  assert.equal(res.structuredContent, undefined)
  const error = JSON.parse(res.content[0].text)
  assert.equal(error.message, 'Input validation failed.')
  assert.ok(Array.isArray(error.issues))
})

function withDetachedApi (t, answers) {
  const originalFetch = globalThis.fetch
  const originalEnvKey = process.env.MICROLINK_API_KEY
  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnvKey === undefined) delete process.env.MICROLINK_API_KEY
    else process.env.MICROLINK_API_KEY = originalEnvKey
  })
  delete process.env.MICROLINK_API_KEY

  const requests = []
  globalThis.fetch = async input => {
    requests.push(new URL(input instanceof Request ? input.url : input))
    const [status, body] =
      answers[Math.min(requests.length, answers.length) - 1]
    return new Response(JSON.stringify(body), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'retry-after': '0.01'
      }
    })
  }
  return requests
}

const PENDING = [202, { status: 'pending' }]

test('every API tool accepts detach, except the site tools', () => {
  const schemas = {}
  tools({
    registerTool: (name, config) => {
      schemas[name] = config.inputSchema
    }
  })
  const input = { url: 'https://example.com', detach: true }
  const acceptsDetach = schema =>
    schema.safeParse(input).success ||
    schema.safeParse({ ...input, code: '() => 42' }).success
  const apiTools = Object.keys(schemas).filter(name =>
    acceptsDetach(schemas[name])
  )
  assert.deepEqual(apiTools.sort(), [
    'microlink_brand',
    'microlink_extract',
    'microlink_function',
    'microlink_lighthouse',
    'microlink_load_metrics',
    'microlink_markdown',
    'microlink_metadata',
    'microlink_pdf',
    'microlink_screenshot'
  ])
})

const regexesOf = (schema, io) => {
  const regexes = []
  z.toJSONSchema(schema instanceof z.ZodType ? schema : z.object(schema), {
    io,
    unrepresentable: 'any',
    override: ({ zodSchema }) => {
      const { checks = [], pattern } = zodSchema.def
      const patterns = [pattern, ...checks.map(check => check._zod.def.pattern)]
      regexes.push(...patterns.filter(Boolean))
    }
  })
  return regexes
}

const flaggedPatternsOf = register => {
  const flagged = []
  register({
    registerTool: (name, { inputSchema, outputSchema }) => {
      const published = { input: inputSchema, output: outputSchema }
      for (const [io, schema] of Object.entries(published)) {
        for (const regex of regexesOf(schema, io)) {
          if (regex.flags) flagged.push(`${name} ${io}: ${regex}`)
        }
      }
    }
  })
  return flagged
}

test('no tool publishes a pattern that needs a flag, which JSON Schema drops', () => {
  const flagged = z.string().regex(/^[a-z]$/i)
  const probe = server =>
    server.registerTool('probe', {
      inputSchema: z.object({
        code: flagged,
        email: z.email({ pattern: /^a@b$/i })
      }),
      outputSchema: { code: z.string().pipe(flagged) }
    })
  assert.deepEqual(flaggedPatternsOf(probe), [
    'probe input: /^a@b$/i',
    'probe input: /^[a-z]$/i',
    'probe output: /^[a-z]$/i'
  ])

  assert.deepEqual(flaggedPatternsOf(tools), [])
})

test('microlink_screenshot with detach waits for the result', async t => {
  const handlers = captureTool(screenshot)
  const shot = { url: 'https://example.com/shot.png' }
  const requests = withDetachedApi(t, [
    PENDING,
    PENDING,
    [200, { status: 'success', data: { screenshot: shot } }]
  ])
  const res = await handlers.microlink_screenshot(
    { url: 'https://example.com', detach: 'true' },
    {}
  )
  assert.ok(!res.isError)
  assert.deepEqual(res.structuredContent.data, shot)
  assert.equal(requests.length, 3)
  for (const url of requests) {
    assert.equal(url.searchParams.get('detach'), 'true')
  }
})

test('microlink_function with detach waits for the result', async t => {
  const handlers = captureTool(fn)
  const requests = withDetachedApi(t, [
    PENDING,
    [
      200,
      {
        status: 'success',
        data: { function: { isFulfilled: true, value: 42 } }
      }
    ]
  ])
  const res = await handlers.microlink_function(
    { url: 'https://example.com', code: '() => 42', detach: true },
    {}
  )
  assert.equal(res.structuredContent.data.value, 42)
  assert.equal(requests.length, 2)
})

test('a detached request that fails returns its error', async t => {
  const handlers = captureTool(screenshot)
  withDetachedApi(t, [
    PENDING,
    [424, { status: 'fail', code: 'EUNREACHABLE', message: 'unreachable' }]
  ])
  const res = await handlers.microlink_screenshot(
    { url: 'https://example.com', detach: true },
    {}
  )
  assert.ok(res.isError)
  assert.equal(JSON.parse(res.content[0].text).code, 'EUNREACHABLE')
})

test('a detached wait stops when the MCP request is cancelled', async t => {
  const handlers = captureTool(screenshot)
  const requests = withDetachedApi(t, [[202, { status: 'pending' }]])
  const controller = new AbortController()
  setTimeout(() => controller.abort(new Error('cancelled')), 100)
  const res = await handlers.microlink_screenshot(
    { url: 'https://example.com', detach: true },
    { signal: controller.signal }
  )
  assert.ok(res.isError)
  assert.ok(requests.length < 20, `${requests.length}`)
})
