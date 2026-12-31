import { createRequire } from 'module'
import test from 'ava'

const require = createRequire(import.meta.url)
const proxyquire = require('proxyquire')

const DATA = {
  title: 'Example Domain',
  markdown: '# Example',
  html: '<h1>Example</h1>',
  emails: ['hello@example.com', 'sales@example.com'],
  phones: ['+14155552671', '+34912345678'],
  text: 'Example',
  logo: { url: 'https://example.com/logo.png', type: 'png' },
  screenshot: { url: 'https://example.com/shot.png', width: 1280 },
  pdf: { url: 'https://example.com/file.pdf', type: 'pdf' },
  brand: { colorScheme: 'light', colors: { primary: '#533AFD' } },
  iframe: { html: '<iframe></iframe>', scripts: [] },
  insights: { technologies: ['react'], lighthouse: { performance: 1 } },
  network: [
    {
      url: 'https://example.com/api/stock/1',
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { units: 3 }
    }
  ],
  sitemap: {
    total: 1,
    pages: [{ url: 'https://example.com/', lastmod: null }],
    cursor: null,
    errors: []
  },
  links: ['https://example.com/'],
  images: ['https://example.com/image.png'],
  video: { url: 'https://example.com/video.mp4', type: 'mp4' },
  audio: { url: 'https://example.com/audio.mp3', type: 'mp3' },
  videos: ['https://example.com/video.mp4'],
  audios: ['https://example.com/audio.mp3'],
  avatar: { url: 'https://example.com/avatar.png' },
  function: { isFulfilled: true, value: 1 }
}

const setup = ({ detachedAnswer = { status: 'success', data: DATA } } = {}) => {
  const calls = []
  const mqlStub = (url, mqlOpts, gotOpts) => {
    calls.push({ url, mqlOpts, gotOpts })
    return Promise.resolve({ status: 'success', data: DATA })
  }
  const apiUrlCalls = []
  mqlStub.getApiUrl = (url, opts = {}, gotOpts = {}) => {
    apiUrlCalls.push({ url, mqlOpts: opts, gotOpts })
    const host = opts.apiKey ? 'pro' : 'api'
    return [
      `https://${host}.microlink.io/?url=${url}`,
      { responseType: 'json', headers: gotOpts.headers ?? {} }
    ]
  }
  mqlStub.detached = (url, mqlOpts, gotOpts) => {
    calls.push({ url, mqlOpts, gotOpts, detached: true })
    return Promise.resolve(detachedAnswer)
  }
  mqlStub.MicrolinkError = class MicrolinkError extends Error {}

  const fnStub = { compress: code => Promise.resolve(`compressed:${code}`) }

  const googleCalls = []
  const googleStub = ctx => {
    const last = { response: { headers: { 'content-length': '128' } } }
    const fn = (query, opts) => {
      googleCalls.push({ ctx, query, opts })
      last.response = { headers: { 'content-length': '128' } }
      return Promise.resolve({
        results: [],
        next: () => {
          last.response = { headers: { 'content-length': '256' } }
          return Promise.resolve({ results: [] })
        }
      })
    }
    Object.defineProperty(fn, 'last', { value: last })
    return fn
  }

  const create = proxyquire('../src/index.js', {
    '@microlink/mql': mqlStub,
    '@microlink/function': fnStub,
    '@microlink/google': googleStub
  })

  return { create, calls, googleCalls, apiUrlCalls }
}

const URL = 'https://example.com'

test('markdown sets the data rule and unwraps the field', async t => {
  const { create, calls } = setup()
  const result = await create().markdown(URL)
  t.is(result, '# Example')
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    data: { markdown: { attr: 'markdown' } }
  })
  t.is(calls[0].gotOpts, undefined)
})

test('html/text share the content preset', async t => {
  const { create, calls } = setup()
  const client = create()
  t.is(await client.html(URL), DATA.html)
  t.is(await client.text(URL), DATA.text)
  t.deepEqual(calls[0].mqlOpts.data, { html: { attr: 'html' } })
  t.deepEqual(calls[1].mqlOpts.data, { text: { attr: 'text' } })
})

test('content sub-options nest into the rule', async t => {
  const { create, calls } = setup()
  await create().markdown(URL, { selector: 'article' })
  t.deepEqual(calls[0].mqlOpts.data, {
    markdown: { attr: 'markdown', selector: 'article' }
  })
})

test('markdown options nest into the rule, not the query', async t => {
  const { create, calls } = setup()
  await create().markdown(URL, {
    selector: 'main',
    exclude: ['nav', 'footer'],
    toc: false,
    images: false,
    links: false
  })
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    data: {
      markdown: {
        attr: 'markdown',
        selector: 'main',
        exclude: ['nav', 'footer'],
        toc: false,
        images: false,
        links: false
      }
    }
  })
})

test('html/text keep markdown option names at the top level', async t => {
  const { create, calls } = setup()
  await create().html(URL, { toc: false })
  t.deepEqual(calls[0].mqlOpts, {
    toc: false,
    meta: false,
    data: { html: { attr: 'html' } }
  })
})

test('markdown chunk nests into the rule, not the query', async t => {
  const { create, calls } = setup()
  await create().markdown(URL, { chunk: { tokens: 1024, overlap: 128 }, toc: false })
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    data: {
      markdown: {
        attr: 'markdown',
        chunk: { tokens: 1024, overlap: 128 },
        toc: false
      }
    }
  })
})

test('dotted chunk keys build the chunk object, whatever their order', async t => {
  const { create, calls } = setup()
  await create().markdown(URL, { 'chunk.tokens': 1024, chunk: true, 'chunk.overlap': 128 })
  await create().markdown(URL, { chunk: true, 'chunk.tokens': 256 })
  await create().markdown(URL, { chunk: true })
  t.deepEqual(
    calls.map(({ mqlOpts }) => mqlOpts.data.markdown.chunk),
    [{ tokens: 1024, overlap: 128 }, { tokens: 256 }, true]
  )
})

test('chunk settings from an object and dotted keys merge, whatever their order', async t => {
  const { create, calls } = setup()
  await create().markdown(URL, { 'chunk.tokens': 2048, chunk: { overlap: 512 } })
  await create().markdown(URL, { chunk: { overlap: 512 }, 'chunk.tokens': 2048 })
  t.deepEqual(
    calls.map(({ mqlOpts }) => mqlOpts.data.markdown.chunk),
    [{ tokens: 2048, overlap: 512 }, { tokens: 2048, overlap: 512 }]
  )
})

test('a call overrides the client chunk settings without changing them', async t => {
  const { create, calls } = setup()
  const defaults = { tokens: 1024, overlap: 128 }
  const client = create({ chunk: defaults })
  await client.markdown(URL, { 'chunk.overlap': 0 })
  await client.markdown(URL, { chunk: { overlap: 64 } })
  await client.markdown(URL, { chunk: true })
  await client.markdown(URL)
  t.deepEqual(defaults, { tokens: 1024, overlap: 128 })
  t.deepEqual(
    calls.map(({ mqlOpts }) => mqlOpts.data.markdown.chunk),
    [
      { tokens: 1024, overlap: 0 },
      { tokens: 1024, overlap: 64 },
      { tokens: 1024, overlap: 128 },
      { tokens: 1024, overlap: 128 }
    ]
  )
})

test('an empty chunk object asks for the default chunks', async t => {
  const { create, calls } = setup()
  await create().markdown(URL, { chunk: {} })
  await create({ chunk: {} }).markdown(URL)
  await create({ chunk: {} }).markdown(URL, { chunk: true })
  await create().markdown(URL, { chunk: { tokens: 1024 } })
  await create().markdown(URL, { chunk: { tokens: undefined } })
  await create().markdown(URL, { 'chunk.tokens': undefined })
  await create().markdown(URL, { chunk: true, 'chunk.overlap': undefined })
  await create().markdown(URL, { chunk: { tokens: undefined, overlap: 0 } })
  await create().markdown(URL, { 'chunk.tokens': null })
  await create().markdown(URL, { 'chunk.custom': undefined })
  await create().markdown(URL, { 'chunk.custom.leaf': undefined })
  await create().markdown(URL, { chunk: { custom: { leaf: null } } })
  await create().markdown(URL, { chunk: { tokens: null, overlap: undefined } })
  t.deepEqual(
    calls.map(({ mqlOpts }) => mqlOpts.data.markdown.chunk),
    [true, true, true, { tokens: 1024 }, true, true, true, { overlap: 0 }, true, true, true, true, true]
  )
})

test('an undefined option keeps the setting it would override', async t => {
  const { create, calls } = setup()
  const client = create({ chunk: { tokens: 1024, overlap: 128 }, selector: 'main' })
  await client.markdown(URL, { chunk: { tokens: undefined } })
  await client.markdown(URL, { chunk: undefined, selector: undefined })
  await create().markdown(URL, { 'chunk.tokens': 1024, chunk: undefined })
  await create({ overlay: { browser: 'dark' } }).screenshot(URL, { overlay: undefined })
  const [partial, unset, dotted, screenshot] = calls.map(({ mqlOpts }) => mqlOpts)
  t.deepEqual(partial.data.markdown.chunk, { tokens: 1024, overlap: 128 })
  t.deepEqual(unset.data.markdown, {
    attr: 'markdown',
    chunk: { tokens: 1024, overlap: 128 },
    selector: 'main'
  })
  t.deepEqual(dotted.data.markdown.chunk, { tokens: 1024 })
  t.deepEqual(screenshot.screenshot, { overlay: { browser: 'dark' } })
})

test('the request never holds the caller chunk object', async t => {
  const { create, calls } = setup()
  const chunk = { tokens: 1024 }
  await create().markdown(URL, { chunk })
  t.deepEqual(calls[0].mqlOpts.data.markdown.chunk, chunk)
  t.not(calls[0].mqlOpts.data.markdown.chunk, chunk)
})

test('`chunk: false` on a call turns off the client chunk settings', async t => {
  const { create, calls } = setup()
  await create({ chunk: true, 'chunk.tokens': 1024 }).markdown(URL, { chunk: false, toc: true })
  t.deepEqual(calls[0].mqlOpts.data.markdown, { attr: 'markdown', chunk: false, toc: true })
})

test('a dotted key never writes to a prototype', async t => {
  for (const segment of ['__proto__', 'constructor', 'prototype']) {
    const { create, calls } = setup()
    await create().markdown(URL, { [`chunk.${segment}.polluted`]: true })
    t.is({}.polluted, undefined, segment)
    t.deepEqual(calls[0].mqlOpts.data.markdown, { attr: 'markdown' }, segment)
  }
})

test('a chunk object never carries a prototype key', async t => {
  for (const segment of ['__proto__', 'constructor', 'prototype']) {
    const { create, calls } = setup()
    const chunk = JSON.parse(`{"${segment}": {"polluted": true}, "tokens": 1024}`)
    await create().markdown(URL, { chunk })
    const sent = calls[0].mqlOpts.data.markdown.chunk
    t.is({}.polluted, undefined, segment)
    t.deepEqual(sent, { tokens: 1024 }, segment)
    t.false('polluted' in sent, segment)
  }
})

test('a null nested option is sent as is', async t => {
  const { create, calls } = setup()
  await create({ chunk: { tokens: 1024 } }).markdown(URL, { chunk: null })
  t.is(calls[0].mqlOpts.data.markdown.chunk, null)
})

test('dotted keys and client objects merge into any nested option', async t => {
  const { create, calls } = setup()
  await create().screenshot(URL, { 'overlay.browser': 'dark' })
  await create({ overlay: { browser: 'dark' } }).screenshot(URL, {
    overlay: { background: '#fff' }
  })
  t.deepEqual(calls[0].mqlOpts.screenshot, { overlay: { browser: 'dark' } })
  t.deepEqual(calls[1].mqlOpts.screenshot, {
    overlay: { browser: 'dark', background: '#fff' }
  })
})

test('client markdown defaults stay off every other product', async t => {
  const { create, calls } = setup()
  const client = create({
    chunk: true,
    'chunk.tokens': 1024,
    toc: false,
    exclude: 'nav',
    images: false,
    links: false,
    selector: 'main'
  })
  await client.html(URL)
  await client.screenshot(URL)
  await client.metadata(URL)
  await client.markdown(URL)
  const [html, screenshot, metadata, markdown] = calls.map(({ mqlOpts }) => mqlOpts)
  t.deepEqual(html, { meta: false, data: { html: { attr: 'html', selector: 'main' } } })
  t.deepEqual(screenshot, { selector: 'main', meta: false, screenshot: true })
  t.is(metadata.chunk, undefined)
  t.is(metadata['chunk.tokens'], undefined)
  t.is(metadata.toc, undefined)
  t.deepEqual(markdown.data.markdown, {
    attr: 'markdown',
    chunk: { tokens: 1024 },
    toc: false,
    exclude: 'nav',
    images: false,
    links: false,
    selector: 'main'
  })
})

test('a dotted key for an option the product does not nest stays in the query', async t => {
  const { create, calls } = setup()
  await create().html(URL, { 'chunk.tokens': 1024 })
  t.deepEqual(calls[0].mqlOpts, {
    'chunk.tokens': 1024,
    meta: false,
    data: { html: { attr: 'html' } }
  })
})

test('markdown answers the chunk list as the API sends it', async t => {
  const chunks = [{ text: '# Example', tokens: 3, headings: ['Example'] }]
  const mql = (url, mqlOpts) => Promise.resolve({ status: 'success', data: { markdown: chunks } })
  mql.getApiUrl = url => [url, {}]
  const create = proxyquire('../src/index.js', { '@microlink/mql': mql })
  t.deepEqual(await create().markdown(URL, { chunk: true }), chunks)
})

test('headers are routed to the HTTP layer, never the query string', async t => {
  const { create, calls } = setup()
  const headers = { 'x-api-header-cookie': 'auth=1' }
  await create().markdown(URL, { headers })
  t.deepEqual(calls[0].gotOpts, { headers })
  t.false('headers' in calls[0].mqlOpts)
})

test('screenshot routes nested vs top-level keys', async t => {
  const { create, calls } = setup()
  const result = await create().screenshot(URL, {
    fullPage: true,
    device: 'iPhone 11'
  })
  t.deepEqual(result, DATA.screenshot)
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    device: 'iPhone 11',
    screenshot: { fullPage: true }
  })
})

test('screenshot without sub-options sends `screenshot: true`', async t => {
  const { create, calls } = setup()
  await create().screenshot(URL)
  t.is(calls[0].mqlOpts.screenshot, true)
})

test('pdf nests its capability keys', async t => {
  const { create, calls } = setup()
  const result = await create().pdf(URL, { format: 'A4' })
  t.deepEqual(result, DATA.pdf)
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    pdf: { format: 'A4' }
  })
})

test('pdf nests header and footer templates', async t => {
  const { create, calls } = setup()
  await create().pdf(URL, {
    displayHeaderFooter: true,
    headerTemplate: '<span class="title"></span>',
    footerTemplate: '<span class="pageNumber"></span>',
    preferCSSPageSize: true,
    device: 'iPhone 11'
  })
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    device: 'iPhone 11',
    pdf: {
      displayHeaderFooter: true,
      headerTemplate: '<span class="title"></span>',
      footerTemplate: '<span class="pageNumber"></span>',
      preferCSSPageSize: true
    }
  })
})

test('brand without groups sends `brand: true` and unwraps data.brand', async t => {
  const { create, calls } = setup()
  t.deepEqual(await create().brand(URL), DATA.brand)
  t.deepEqual(calls[0].mqlOpts, { meta: false, brand: true })
})

test('brand nests its groups and keeps the reused options top-level', async t => {
  const { create, calls } = setup()
  await create().brand(URL, {
    logo: false,
    components: false,
    colorScheme: 'dark',
    device: 'iPhone 11',
    filter: 'brand.colors'
  })
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    colorScheme: 'dark',
    device: 'iPhone 11',
    filter: 'brand.colors',
    brand: { logo: false, components: false }
  })
})

test('every brand group nests under brand', async t => {
  for (const group of ['logo', 'colors', 'typography', 'layout', 'components']) {
    const { create, calls } = setup()
    await create().brand(URL, { [group]: false })
    t.deepEqual(calls[0].mqlOpts.brand, { [group]: false }, group)
    t.false(group in calls[0].mqlOpts, group)
  }
})

test('screenshot and pdf nest their own key in nested and dotted form', async t => {
  const { create, calls } = setup()
  await create().screenshot(URL, { screenshot: { element: '#hero' } })
  await create().screenshot(URL, { 'screenshot.element': '#hero' })
  await create().pdf(URL, { pdf: { format: 'A4' } })
  await create().pdf(URL, { 'pdf.format': 'A4' })
  const [nestedShot, dottedShot, nestedPdf, dottedPdf] = calls.map(({ mqlOpts }) => mqlOpts)
  t.deepEqual(nestedShot.screenshot, { element: '#hero' })
  t.deepEqual(dottedShot.screenshot, { element: '#hero' })
  t.false('screenshot.element' in dottedShot)
  t.deepEqual(nestedPdf.pdf, { format: 'A4' })
  t.deepEqual(dottedPdf.pdf, { format: 'A4' })
  t.false('pdf.format' in dottedPdf)
})

test('brand merges client groups with the call groups', async t => {
  const { create, calls } = setup()
  await create({ layout: false }).brand(URL, { components: false })
  t.deepEqual(calls[0].mqlOpts.brand, { layout: false, components: false })
})

test('brand keeps groups passed as a nested brand object', async t => {
  const { create, calls } = setup()
  await create().brand(URL, { brand: { logo: false } })
  await create({ brand: { logo: false } }).brand(URL)
  await create({ brand: { logo: false } }).brand(URL, { layout: false })
  await create().brand(URL, { brand: true })
  const [call, client, merged, plain] = calls.map(({ mqlOpts }) => mqlOpts.brand)
  t.deepEqual(call, { logo: false })
  t.deepEqual(client, { logo: false })
  t.deepEqual(merged, { logo: false, layout: false })
  t.is(plain, true)
})

test('brand call settings win over client settings in every form', async t => {
  const { create, calls } = setup()
  await create({ logo: true }).brand(URL, { brand: { logo: false } })
  await create({ brand: { logo: false } }).brand(URL, { brand: { layout: false } })
  await create({ brand: { logo: false } }).brand(URL, { brand: undefined })
  await create({ 'brand.logo': true }).brand(URL, { 'brand.logo': false })
  t.deepEqual(
    calls.map(({ mqlOpts }) => mqlOpts.brand),
    [{ logo: false }, { logo: false, layout: false }, { logo: false }, { logo: false }]
  )
  t.false('brand.logo' in calls[3].mqlOpts)
})

test('a nested or dotted brand key never writes to a prototype', async t => {
  for (const segment of ['__proto__', 'constructor', 'prototype']) {
    const { create, calls } = setup()
    await create().brand(URL, { [`brand.${segment}.polluted`]: true })
    await create().brand(URL, { brand: JSON.parse(`{"${segment}": {"polluted": true}}`) })
    t.is({}.polluted, undefined, segment)
    t.deepEqual(calls.map(({ mqlOpts }) => mqlOpts.brand), [true, true], segment)
  }
})

test('brand answers null when the page is not HTML', async t => {
  const mql = () => Promise.resolve({ status: 'success', data: { brand: null } })
  mql.getApiUrl = url => [url, {}]
  const create = proxyquire('../src/index.js', { '@microlink/mql': mql })
  t.is(await create().brand(URL), null)
})

test('brand groups reach the query string as brand.<group>', async t => {
  const { create, calls } = setup()
  await create().brand(URL, { logo: false, colorScheme: 'dark' })
  const [apiUrl] = require('@microlink/mql').getApiUrl(URL, calls[0].mqlOpts)
  const params = new globalThis.URL(apiUrl).searchParams
  t.is(params.get('brand.logo'), 'false')
  t.is(params.get('brand'), null)
  t.is(params.get('colorScheme'), 'dark')
  t.is(params.get('meta'), 'false')
})

test('metadata returns the full data object', async t => {
  const { create, calls } = setup()
  const result = await create().metadata(URL)
  t.deepEqual(result, DATA)
  t.false('meta' in calls[0].mqlOpts)
})

test('logo unwraps data.logo and supports `square`', async t => {
  const { create, calls } = setup()
  const client = create()
  t.deepEqual(await client.logo(URL), DATA.logo)
  t.is(calls[0].mqlOpts.meta, true)
  await client.logo(URL, { square: true })
  t.deepEqual(calls[1].mqlOpts.meta, { logo: { square: true } })
})

test('embed uses the iframe param and unwraps data.iframe', async t => {
  const { create, calls } = setup()
  const client = create()
  t.deepEqual(await client.embed(URL), DATA.iframe)
  t.deepEqual(calls[0].mqlOpts, { meta: false, iframe: true })
  await client.embed(URL, { maxWidth: 500 })
  t.deepEqual(calls[1].mqlOpts.iframe, { maxWidth: 500 })
})

test('technologies disables lighthouse and unwraps the array', async t => {
  const { create, calls } = setup()
  const result = await create().technologies(URL)
  t.deepEqual(result, ['react'])
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    insights: { technologies: true, lighthouse: false }
  })
})

test('lighthouse disables technologies and unwraps the report', async t => {
  const { create, calls } = setup()
  const result = await create().lighthouse(URL, {
    onlyCategories: ['performance']
  })
  t.deepEqual(result, { performance: 1 })
  t.deepEqual(calls[0].mqlOpts.insights, {
    technologies: false,
    lighthouse: { onlyCategories: ['performance'] }
  })
})

test('network asks for the responses only and unwraps them', async t => {
  const { create, calls } = setup()
  const patterns = ['https://example.com/api/a/*', 'https://example.com/api/b/*']
  const responses = await create({ apiKey: 'secret' }).network(URL, patterns, {
    meta: true,
    device: 'iPhone 11'
  })
  t.deepEqual(responses, DATA.network)
  t.deepEqual(calls[0].mqlOpts, {
    apiKey: 'secret',
    device: 'iPhone 11',
    meta: false,
    network: patterns
  })
})

test('network without patterns sends an empty list, so the API can refuse it', async t => {
  const { create, calls } = setup()
  await create({ network: 'https://example.com/other/*' }).network(URL)
  t.deepEqual(calls[0].mqlOpts.network, [])
})

test('network patterns win over the ones set on the client', async t => {
  const { create, calls } = setup()
  await create({ network: 'https://example.com/other/*' }).network(
    URL,
    'https://example.com/api/*'
  )
  t.is(calls[0].mqlOpts.network, 'https://example.com/api/*')
})

test('video/audio detect the primary media and unwrap the field', async t => {
  const { create, calls } = setup()
  const client = create()
  t.deepEqual(await client.video(URL), DATA.video)
  t.deepEqual(calls[0].mqlOpts, { meta: false, video: true })
  t.deepEqual(await client.audio(URL), DATA.audio)
  t.deepEqual(calls[1].mqlOpts, { meta: false, audio: true })
})

test('emails uses the `email` type rule over the page html', async t => {
  const { create, calls } = setup()
  const emails = await create().emails(URL)
  t.deepEqual(emails, ['hello@example.com', 'sales@example.com'])
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    data: { emails: { selector: 'html', attr: 'html', type: 'email' } }
  })
})

test('phones uses the `phone` type rule over the body', async t => {
  const { create, calls } = setup()
  t.deepEqual(await create().phones(URL), DATA.phones)
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    data: { phones: { selector: 'body', type: 'phone' } }
  })
})

test('phones sends `country` inside the rule, never on its own', async t => {
  const { create, calls } = setup()
  const client = create({ country: 'FR' })
  await client.phones(URL, { country: 'US', selector: 'footer' })
  await client.phones(URL, { country: ['US', 'ES'] })
  await client.phones(URL)
  t.deepEqual(calls[0].mqlOpts, {
    meta: false,
    data: {
      phones: { selector: 'footer', type: ['phone', { country: 'US' }] }
    }
  })
  t.deepEqual(calls[1].mqlOpts, {
    meta: false,
    data: {
      phones: { selector: 'body', type: ['phone', { country: ['US', 'ES'] }] }
    }
  })
  t.deepEqual(calls[2].mqlOpts.data.phones.type, ['phone', { country: 'FR' }])
})

test('phones without a `country` value sends the plain `phone` type', async t => {
  const { create, calls } = setup()
  await create({ country: 'FR' }).phones(URL, { country: null })
  await create().phones(URL, { country: undefined })
  for (const { mqlOpts } of calls) {
    t.deepEqual(mqlOpts.data.phones, { selector: 'body', type: 'phone' })
  }
})

test('phones takes the collection options, and `country` replaces `type`', async t => {
  const { create, calls } = setup()
  const options = { selectorAll: 'a', attr: 'href', type: 'string' }
  await create().phones(URL, options)
  await create().phones(URL, { ...options, country: 'US' })
  const [withoutCountry, withCountry] = calls.map(({ mqlOpts }) => mqlOpts)
  t.deepEqual(withoutCountry, {
    meta: false,
    data: { phones: { selector: 'body', ...options } }
  })
  t.deepEqual(withCountry, {
    meta: false,
    data: {
      phones: {
        selector: 'body',
        ...options,
        type: ['phone', { country: 'US' }]
      }
    }
  })
})

test('collections resolve to an empty array when nothing matches', async t => {
  const nothing = { emails: null, phones: null, links: null }
  for (const data of [nothing, {}]) {
    const mqlStub = () => Promise.resolve({ status: 'success', data })
    const create = proxyquire('../src/index.js', { '@microlink/mql': mqlStub })
    t.deepEqual(await create().emails(URL), [])
    t.deepEqual(await create().phones(URL), [])
    t.deepEqual(await create().links(URL), [])
  }
})

test('collections set the right default rules', async t => {
  const { create, calls } = setup()
  const client = create()
  t.deepEqual(await client.links(URL), DATA.links)
  t.deepEqual(await client.images(URL), DATA.images)
  t.deepEqual(await client.videos(URL), DATA.videos)
  t.deepEqual(await client.audios(URL), DATA.audios)
  t.deepEqual(calls[0].mqlOpts.data, {
    links: { selectorAll: 'a', attr: 'href', type: 'url' }
  })
  t.deepEqual(calls[1].mqlOpts.data, {
    images: { selectorAll: 'img', attr: 'src', type: 'url' }
  })
  t.deepEqual(calls[2].mqlOpts.data, {
    videos: {
      selectorAll: ['video[src]', 'video source[src]'],
      attr: 'src',
      type: 'url'
    }
  })
  t.deepEqual(calls[3].mqlOpts.data, {
    audios: {
      selectorAll: ['audio[src]', 'audio source[src]'],
      attr: 'src',
      type: 'url'
    }
  })
})

test('collection sub-options override the default rule', async t => {
  const { create, calls } = setup()
  await create().links(URL, { selectorAll: 'nav a' })
  t.deepEqual(calls[0].mqlOpts.data, {
    links: { selectorAll: 'nav a', attr: 'href', type: 'url' }
  })
})

test('extract passes the rules verbatim and returns the full data', async t => {
  const { create, calls } = setup()
  const rules = { avatar: { selector: 'img', attr: 'src', type: 'image' } }
  const result = await create().extract(URL, rules)
  t.deepEqual(result, DATA)
  t.deepEqual(calls[0].mqlOpts, { meta: false, data: rules })
})

test('extract defaults meta to false but an explicit meta wins', async t => {
  const { create, calls } = setup()
  const rules = { avatar: { selector: 'img', attr: 'src', type: 'image' } }
  await create().extract(URL, rules, { meta: true })
  t.deepEqual(calls[0].mqlOpts, { meta: true, data: rules })
})

test('extract passes a meta config object verbatim', async t => {
  const { create, calls } = setup()
  const rules = { avatar: { selector: 'img', attr: 'src', type: 'image' } }
  await create().extract(URL, rules, { meta: { logo: true } })
  t.deepEqual(calls[0].mqlOpts, { meta: { logo: true }, data: rules })
})

test('factory context is threaded into every call', async t => {
  const { create, calls } = setup()
  await create({ apiKey: 'secret' }).markdown(URL)
  t.is(calls[0].mqlOpts.apiKey, 'secret')
})

test('per-call options override the factory context', async t => {
  const { create, calls } = setup()
  await create({ apiKey: 'secret' }).markdown(URL, { apiKey: 'override' })
  t.is(calls[0].mqlOpts.apiKey, 'override')
})

test('function runs remote code with routed options', async t => {
  const { create, calls } = setup()
  const client = create({ apiKey: 'secret' })
  const code = '({ page }) => page.title()'
  const result = await client.function(URL, code, {
    headers: { 'x-foo': 'bar' }
  })
  t.deepEqual(result, DATA.function)
  t.deepEqual(calls[0].mqlOpts, {
    function: `compressed:${code}`,
    meta: false,
    apiKey: 'secret'
  })
  t.deepEqual(calls[0].gotOpts, { headers: { 'x-foo': 'bar' } })
})

test('function sends meta: false unless the call asks for metadata', async t => {
  const { create, calls } = setup()
  await create().function(URL, () => 1, { meta: true })
  t.true(calls[0].mqlOpts.meta)
})

test('search delegates to @microlink/google with the routed options', async t => {
  const { create, googleCalls } = setup()
  const client = create({ apiKey: 'secret', headers: { 'x-foo': 'bar' } })
  await client.search('coffee', { limit: 3, html: true, markdown: true })
  t.is(googleCalls[0].query, 'coffee')
  t.deepEqual(googleCalls[0].opts, {
    apiKey: 'secret',
    limit: 3,
    html: true,
    markdown: true,
    headers: { 'x-foo': 'bar' }
  })
  t.is(client.last.response.headers['content-length'], '128')
})

test('search forwards per-call headers and signal to @microlink/google', async t => {
  const { create, googleCalls } = setup()
  const { signal } = new AbortController()
  const headers = { 'x-microlink-tool': 'search' }
  await create().search('coffee', { headers, signal })
  t.is(googleCalls[0].opts.headers, headers)
  t.is(googleCalls[0].opts.signal, signal)
})

test('search next() keeps last.response in sync', async t => {
  const { create } = setup()
  const client = create()
  const page = await client.search('coffee')
  t.is(client.last.response.headers['content-length'], '128')
  await page.next()
  t.is(client.last.response.headers['content-length'], '256')
})

test('request sends the options verbatim and resolves the full payload', async t => {
  const { create, calls } = setup()
  const options = { iframe: true, palette: true, meta: true }
  const result = await create().request(URL, options)
  t.deepEqual(calls[0].mqlOpts, options)
  t.deepEqual(result, { status: 'success', data: DATA })
})

test('request threads the factory context and routes headers', async t => {
  const { create, calls } = setup()
  const headers = { 'x-api-header-cookie': 'auth=1' }
  await create({ apiKey: 'secret' }).request(URL, { screenshot: true, headers })
  t.deepEqual(calls[0].mqlOpts, { apiKey: 'secret', screenshot: true })
  t.deepEqual(calls[0].gotOpts, { headers })
})

test('apiUrl resolves the URL a request would call', t => {
  const { create, apiUrlCalls } = setup()
  t.is(
    create().apiUrl(URL, { screenshot: true }),
    `https://api.microlink.io/?url=${URL}`
  )
  t.deepEqual(apiUrlCalls[0].mqlOpts, { screenshot: true })
  t.is(
    create({ apiKey: 'secret' }).apiUrl(URL),
    `https://pro.microlink.io/?url=${URL}`
  )
})

test('request and apiUrl are not products', t => {
  const { create } = setup()
  const client = create()
  t.false(Object.keys(client).includes('request'))
  t.false(Object.keys(client).includes('apiUrl'))
  t.is(typeof client.request, 'function')
  t.is(typeof client.apiUrl, 'function')
})

test('MicrolinkError is re-exported', async t => {
  const { create } = setup()
  t.is(typeof create.MicrolinkError, 'function')
})

const PRODUCT_CALLS = {
  metadata: (client, options) => client.metadata(URL, options),
  logo: (client, options) => client.logo(URL, options),
  markdown: (client, options) => client.markdown(URL, options),
  html: (client, options) => client.html(URL, options),
  text: (client, options) => client.text(URL, options),
  video: (client, options) => client.video(URL, options),
  audio: (client, options) => client.audio(URL, options),
  links: (client, options) => client.links(URL, options),
  images: (client, options) => client.images(URL, options),
  videos: (client, options) => client.videos(URL, options),
  audios: (client, options) => client.audios(URL, options),
  emails: (client, options) => client.emails(URL, options),
  phones: (client, options) => client.phones(URL, options),
  extract: (client, options) =>
    client.extract(URL, { title: { selector: 'title' } }, options),
  screenshot: (client, options) => client.screenshot(URL, options),
  pdf: (client, options) => client.pdf(URL, options),
  brand: (client, options) => client.brand(URL, options),
  embed: (client, options) => client.embed(URL, options),
  network: (client, options) =>
    client.network(URL, 'https://example.com/api/*', options),
  sitemap: (client, options) => client.sitemap(URL, options),
  technologies: (client, options) => client.technologies(URL, options),
  lighthouse: (client, options) => client.lighthouse(URL, options),
  function: (client, options) => client.function(URL, () => 1, options),
  request: (client, options) => client.request(URL, options)
}

const PRODUCTS_WITH_THEIR_OWN_WAIT = ['search', 'crawl']

test('every product that calls the API covers detach', t => {
  const { create } = setup()
  const client = create()
  const products = Object.keys(client).filter(
    name => !PRODUCTS_WITH_THEIR_OWN_WAIT.includes(name)
  )
  t.deepEqual(
    [...products, 'request'].sort(),
    Object.keys(PRODUCT_CALLS).sort()
  )
})

for (const [name, call] of Object.entries(PRODUCT_CALLS)) {
  test(`${name} with detach waits for the detached result`, async t => {
    const { create, calls } = setup()
    await call(create(), { detach: true })
    t.is(calls.length, 1)
    t.true(calls[0].detached)
    t.true(calls[0].mqlOpts.detach)
  })
}

const WEBHOOK = { webhook: 'https://example.com/microlink' }

const QUEUED = { status: 'pending', response: { statusCode: 202 } }

for (const [name, call] of Object.entries(PRODUCT_CALLS)) {
  if (name === 'request') continue
  test(`${name} with a webhook resolves undefined once queued, the outcome goes to the webhook`, async t => {
    const { create, calls } = setup({ detachedAnswer: QUEUED })
    t.is(await call(create(), { detach: WEBHOOK }), undefined)
    t.true(calls[0].detached)
    t.deepEqual(calls[0].mqlOpts.detach, WEBHOOK)
  })
}

test('request with a webhook resolves with the queued answer itself', async t => {
  const { create } = setup({ detachedAnswer: QUEUED })
  t.is(await create().request(URL, { detach: WEBHOOK }), QUEUED)
})

test('a webhook request answered at once resolves with the value, since no webhook follows', async t => {
  const { create } = setup()
  t.deepEqual(await create().screenshot(URL, { detach: WEBHOOK }), DATA.screenshot)
  t.deepEqual(await create().links(URL, { detach: WEBHOOK }), DATA.links)
})

test('detach set on the client applies to every call', async t => {
  const { create, calls } = setup()
  await create({ detach: true }).screenshot(URL)
  t.true(calls[0].detached)
})

test('a call without detach is sent once', async t => {
  const { create, calls } = setup()
  await create().screenshot(URL)
  await create().screenshot(URL, { detach: false })
  t.is(calls[0].detached, undefined)
  t.is(calls[1].detached, undefined)
})

test('search does not read the markdown exclude of the factory as domains', async t => {
  const { create, googleCalls } = setup()
  await create({ exclude: 'nav' }).search('hello')
  await create({ exclude: 'nav' }).search('hello', { exclude: 'dev.to' })
  t.false('exclude' in googleCalls[0].opts)
  t.is(googleCalls[1].opts.exclude, 'dev.to')
})

test('search takes detach from the call, or else from the client', async t => {
  const { create, googleCalls } = setup()
  const microlink = create({ detach: true })
  const detach = { webhook: 'https://example.com/microlink' }
  await microlink.search('hello', { type: 'news' })
  await microlink.search('hello', { detach })
  t.deepEqual(googleCalls.map(({ ctx, opts }) => ({ ...ctx, ...opts }.detach)), [
    true,
    detach
  ])
})

test('signal is routed to the HTTP layer, never the query string', async t => {
  const { create, calls } = setup()
  const { signal } = new AbortController()
  await create().screenshot(URL, { detach: true, signal })
  await create({ signal }).function(URL, () => 1)
  t.is(calls[0].gotOpts.signal, signal)
  t.false('signal' in calls[0].mqlOpts)
  t.is(calls[1].gotOpts.signal, signal)
  t.false('signal' in calls[1].mqlOpts)
})

test('fetch is routed to the HTTP layer, never the query string', async t => {
  const { create, calls } = setup()
  const fetch = () => {}
  await create().metadata(URL, { fetch })
  await create({ fetch }).screenshot(URL, { detach: true })
  await create({ fetch }).function(URL, () => 1)
  for (const call of calls) {
    t.is(call.gotOpts.fetch, fetch)
    t.false('fetch' in call.mqlOpts)
  }
  t.is(calls.length, 3)
})

test('search forwards fetch to @microlink/google', async t => {
  const { create, googleCalls } = setup()
  const fetch = () => {}
  await create({ fetch }).search('coffee')
  t.is(googleCalls[0].opts.fetch, fetch)
})

test('headers and signal both reach the HTTP layer', async t => {
  const { create, calls } = setup()
  const headers = { 'x-api-header-cookie': 'auth=1' }
  const { signal } = new AbortController()
  await create().screenshot(URL, { headers, signal })
  t.deepEqual(calls[0].gotOpts.headers, headers)
  t.is(calls[0].gotOpts.signal, signal)
  t.false('headers' in calls[0].mqlOpts)
  t.false('signal' in calls[0].mqlOpts)
})

const searchResults = page => [
  {
    url: `https://example.com/page-${page}`,
    title: `Result ${page}`,
    description: `Snippet ${page}`
  }
]

const searchFetch = () => {
  const requests = []
  const fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init)
    requests.push(request)
    const target = new globalThis.URL(
      new globalThis.URL(request.url).searchParams.get('url')
    )
    const data =
      target.hostname === 'microlink.google'
        ? { results: searchResults(target.searchParams.get('page') ?? '1') }
        : { markdown: `# ${target.href}`, content: `<p>${target.href}</p>` }
    return new Response(JSON.stringify({ status: 'success', data }), {
      headers: { 'content-type': 'application/json; charset=utf-8' }
    })
  }
  return { requests, fetch }
}

test.serial('search sends every request through the injected fetch', async t => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async input => {
    throw new Error(`global fetch called for ${input?.url ?? input}`)
  }
  t.teardown(() => {
    globalThis.fetch = originalFetch
  })
  const create = require('../src/index.js')
  const { requests, fetch } = searchFetch()

  const page = await create().search('coffee', { fetch })
  const [result] = page.results
  const markdown = await result.markdown()
  const html = await result.html()
  const nextPage = await page.next()

  t.is(markdown, '# https://example.com/page-1')
  t.is(html, '<p>https://example.com/page-1</p>')
  t.is(nextPage.results[0].title, 'Result 2')
  const targets = requests.map(
    request => new globalThis.URL(request.url).searchParams.get('url')
  )
  t.deepEqual(targets, [
    'https://microlink.google/coffee',
    'https://example.com/page-1',
    'https://example.com/page-1',
    'https://microlink.google/coffee?page=2'
  ])
  for (const request of requests) {
    const params = [...new globalThis.URL(request.url).searchParams.keys()]
    t.false(
      params.some(name => name.toLowerCase().includes('fetch')),
      request.url
    )
  }
})
