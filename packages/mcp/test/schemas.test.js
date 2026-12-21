import test from 'node:test'
import assert from 'node:assert/strict'

import { z } from 'zod'

import {
  audioInputSchema,
  brandInputSchema,
  extractInputSchema,
  functionInputSchema,
  markdownInputSchema,
  metadataInputSchema,
  logoInputSchema,
  pdfInputSchema,
  screenshotInputSchema,
  searchInputSchema,
  textInputSchema,
  htmlInputSchema,
  videoInputSchema
} from '../src/schemas.js'

test('extract schema accepts minimal valid payload', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io'
  })

  assert.equal(result.success, true)
})

test('extract schema rejects unknown top-level keys', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    unknownParam: true
  })

  assert.equal(result.success, false)
  assert.match(
    result.error.issues[0].message,
    /Unrecognized key|unrecognized key/i
  )
})

test('screenshot schema rejects invalid screenshot type', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: {
      type: 'avif'
    }
  })

  assert.equal(result.success, false)
})

test('screenshot schema rejects unknown nested screenshot keys', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: {
      fullPage: true,
      randomExtraKey: 'nope'
    }
  })

  assert.equal(result.success, false)
})

test('screenshot schema accepts boolean toggle', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: true
  })

  assert.equal(result.success, true)
})

test('screenshot schema accepts jpeg quality', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: {
      type: 'jpeg',
      quality: 50
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.screenshot.quality, 50)
})

test('screenshot schema accepts webp', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: {
      type: 'webp',
      quality: 80
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.screenshot.type, 'webp')
})

test('screenshot schema rejects quality outside 0-100', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: {
      quality: 101
    }
  })

  assert.equal(result.success, false)
})

test('screenshot schema coerces string booleans for toggle and nested options', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: {
      fullPage: 'true',
      omitBackground: 'false'
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.screenshot.fullPage, true)
  assert.equal(result.data.screenshot.omitBackground, false)
})

test('screenshot schema coerces string toggle value', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: 'true'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.screenshot, true)
})

test('screenshot schema parses stringified object config', () => {
  const result = screenshotInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: '{"overlay":{"browser":"dark"},"fullPage":"true"}'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.screenshot.overlay.browser, 'dark')
  assert.equal(result.data.screenshot.fullPage, true)
})

test('pdf schema rejects scale values out of allowed range', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: {
      scale: 3
    }
  })

  assert.equal(result.success, false)
})

test('pdf schema accepts boolean toggle', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: true
  })

  assert.equal(result.success, true)
})

test('pdf schema coerces string boolean landscape value', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: {
      landscape: 'true'
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.pdf.landscape, true)
})

test('pdf schema coerces string toggle value', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: 'true'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.pdf, true)
})

test('pdf schema accepts header and footer templates', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: {
      displayHeaderFooter: 'true',
      headerTemplate: '<span class="title"></span>',
      footerTemplate: '<span class="pageNumber"></span>',
      preferCSSPageSize: 'false'
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.pdf.displayHeaderFooter, true)
  assert.equal(result.data.pdf.headerTemplate, '<span class="title"></span>')
  assert.equal(
    result.data.pdf.footerTemplate,
    '<span class="pageNumber"></span>'
  )
  assert.equal(result.data.pdf.preferCSSPageSize, false)
})

test('pdf schema rejects an unknown option', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: {
      header: '<span></span>'
    }
  })

  assert.equal(result.success, false)
})

test('pdf schema parses stringified object config', () => {
  const result = pdfInputSchema.safeParse({
    url: 'https://microlink.io',
    pdf: '{"landscape":"true","margin":{"top":"1cm"}}'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.pdf.landscape, true)
  assert.equal(result.data.pdf.margin.top, '1cm')
})

test('data schema accepts a valid single rule object', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    data: {
      price: { selector: '.price', type: 'number' },
      title: { selector: 'h1', attr: 'text' }
    }
  })

  assert.equal(result.success, true)
})

test('data schema accepts an array of fallback rule objects', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    data: {
      price: [
        { selector: '.price-new', type: 'number' },
        { selector: '.price-old', type: 'number' }
      ]
    }
  })

  assert.equal(result.success, true)
})

test('data schema accepts array selector/selectorAll (union of selectors)', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    data: {
      media: {
        selectorAll: ['video[src]', 'video source[src]'],
        attr: 'src',
        type: 'url'
      }
    }
  })

  assert.equal(result.success, true)
})

test('data schema rejects non-object rule values', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    data: {
      price: 'not-a-rule'
    }
  })

  assert.equal(result.success, false)
})

test('metadata schema accepts minimal valid payload', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io'
  })

  assert.equal(result.success, true)
})

test('metadata schema accepts meta: false to disable extraction', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io',
    meta: false
  })

  assert.equal(result.success, true)
})

test('metadata schema accepts config object with include/exclude fields', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io',
    meta: { logo: true, title: true, image: false }
  })

  assert.equal(result.success, true)
})

test('metadata schema coerces string booleans in config object', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io',
    meta: { logo: 'true', image: 'false' }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.meta.logo, true)
  assert.equal(result.data.meta.image, false)
})

test('metadata schema parses stringified config object', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io',
    meta: '{"title":"true","logo":"false"}'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.meta.title, true)
  assert.equal(result.data.meta.logo, false)
})

test('metadata schema rejects unknown fields in config object', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io',
    meta: { logo: true, unknownField: true }
  })

  assert.equal(result.success, false)
})

test('logo schema accepts minimal valid payload', () => {
  const result = logoInputSchema.safeParse({
    url: 'https://microlink.io'
  })

  assert.equal(result.success, true)
})

test('logo schema accepts square: true', () => {
  const result = logoInputSchema.safeParse({
    url: 'https://microlink.io',
    square: true
  })

  assert.equal(result.success, true)
})

test('logo schema coerces string boolean square', () => {
  const result = logoInputSchema.safeParse({
    url: 'https://microlink.io',
    square: 'true'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.square, true)
})

test('logo schema rejects non-boolean square value', () => {
  const result = logoInputSchema.safeParse({
    url: 'https://microlink.io',
    square: 'yes'
  })

  assert.equal(result.success, false)
})

test('logo schema rejects unknown top-level keys', () => {
  const result = logoInputSchema.safeParse({
    url: 'https://microlink.io',
    square: true,
    unknownParam: 'nope'
  })

  assert.equal(result.success, false)
  assert.match(
    result.error.issues[0].message,
    /Unrecognized key|unrecognized key/i
  )
})

test('brand schema accepts every group as a boolean next to the reused options', () => {
  const result = brandInputSchema.safeParse({
    url: 'https://stripe.com',
    logo: true,
    colors: 'false',
    typography: false,
    layout: 'true',
    components: false,
    colorScheme: 'dark',
    device: 'iPhone 12',
    filter: 'colors'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.colors, false)
  assert.equal(result.data.layout, true)
})

test('brand schema rejects a non-boolean group', () => {
  const result = brandInputSchema.safeParse({
    url: 'https://stripe.com',
    logo: 'icon'
  })

  assert.equal(result.success, false)
  assert.deepEqual(result.error.issues[0].path, ['logo'])
})

test('brand schema rejects a group the API does not have', () => {
  const result = brandInputSchema.safeParse({
    url: 'https://stripe.com',
    fonts: false
  })

  assert.equal(result.success, false)
  assert.match(
    result.error.issues[0].message,
    /Unrecognized key|unrecognized key/i
  )
})

test('extract schema (insights) accepts lighthouse config object', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    insights: {
      lighthouse: {
        output: 'html',
        preset: 'desktop',
        onlyCategories: ['accessibility']
      },
      technologies: true
    }
  })

  assert.equal(result.success, true)
})

test('extract schema (insights) accepts boolean toggle', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    insights: true
  })

  assert.equal(result.success, true)
})

test('extract schema (insights) coerces string booleans in nested settings', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    insights: {
      lighthouse: 'true',
      technologies: 'false'
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.insights.lighthouse, true)
  assert.equal(result.data.insights.technologies, false)
})

test('extract schema (insights) coerces string toggle value', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    insights: 'true'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.insights, true)
})

test('extract schema (insights) parses stringified object config', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    insights: '{"lighthouse":{"output":"html"},"technologies":"false"}'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.insights.lighthouse.output, 'html')
  assert.equal(result.data.insights.technologies, false)
})

test('video schema accepts proxy configuration', () => {
  const result = videoInputSchema.safeParse({
    url: 'https://microlink.io',
    proxy: {
      endpoint: 'https://proxy.example.com'
    }
  })

  assert.equal(result.success, true)
})

test('video schema parses stringified proxy object', () => {
  const result = videoInputSchema.safeParse({
    url: 'https://microlink.io',
    proxy: '{"endpoint":"https://proxy.example.com"}'
  })

  assert.equal(result.success, true)
  assert.equal(typeof result.data.proxy, 'object')
  assert.equal(result.data.proxy.endpoint, 'https://proxy.example.com')
})

test('audio schema accepts proxy configuration', () => {
  const result = audioInputSchema.safeParse({
    url: 'https://microlink.io',
    proxy: 'residential'
  })

  assert.equal(result.success, true)
})

test('extract schema coerces string booleans for boolean attributes', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    adblock: 'true',
    animations: 'false',
    force: 'true',
    javascript: 'false',
    audio: 'true',
    video: 'false',
    palette: 'true',
    pdf: 'true',
    screenshot: 'true',
    insights: 'false',
    viewport: {
      isMobile: 'true',
      hasTouch: 'false',
      isLandscape: 'true'
    }
  })

  assert.equal(result.success, true)
  assert.equal(result.data.adblock, true)
  assert.equal(result.data.animations, false)
  assert.equal(result.data.force, true)
  assert.equal(result.data.javascript, false)
  assert.equal(result.data.audio, true)
  assert.equal(result.data.video, false)
  assert.equal(result.data.palette, true)
  assert.equal(result.data.pdf, true)
  assert.equal(result.data.screenshot, true)
  assert.equal(result.data.insights, false)
  assert.equal(result.data.viewport.isMobile, true)
  assert.equal(result.data.viewport.hasTouch, false)
  assert.equal(result.data.viewport.isLandscape, true)
})

test('extract schema parses stringified object attributes', () => {
  const result = extractInputSchema.safeParse({
    url: 'https://microlink.io',
    screenshot: '{"overlay":{"browser":"dark"}}',
    pdf: '{"landscape":"true"}',
    insights: '{"technologies":"false"}',
    viewport: '{"width":1280,"isMobile":"true"}',
    headers: '{"accept-language":"en-US","x-debug":"true"}',
    data: '{"price":{"selector":".price","type":"number"}}'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.screenshot.overlay.browser, 'dark')
  assert.equal(result.data.pdf.landscape, true)
  assert.equal(result.data.insights.technologies, false)
  assert.equal(result.data.viewport.width, 1280)
  assert.equal(result.data.viewport.isMobile, true)
  assert.equal(result.data.headers['accept-language'], 'en-US')
  assert.equal(result.data.headers['x-debug'], 'true')
  assert.equal(result.data.data.price.selector, '.price')
})

test('markdown schema accepts minimal valid payload', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io'
  })

  assert.equal(result.success, true)
})

test('markdown schema accepts optional apiKey', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    apiKey: 'my-key'
  })

  assert.equal(result.success, true)
})

test('markdown schema accepts shared browser query parameters', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    javascript: true,
    waitUntil: 'networkidle0',
    waitForSelector: 'main',
    cacheKey: 'docs-markdown'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.waitUntil, 'networkidle0')
  assert.equal(result.data.cacheKey, 'docs-markdown')
})

test('markdown schema accepts the trim options', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    exclude: ['nav', 'footer'],
    toc: 'false',
    images: false,
    links: false
  })

  assert.equal(result.success, true)
  assert.deepEqual(result.data.exclude, ['nav', 'footer'])
  assert.equal(result.data.toc, false)
})

test('markdown schema refuses more than 50 exclude selectors', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    exclude: Array.from({ length: 51 }, (_, index) => `.x${index}`)
  })

  assert.equal(result.success, false)
})

test('html and text schemas refuse markdown trim options', () => {
  for (const schema of [htmlInputSchema, textInputSchema]) {
    const result = schema.safeParse({ url: 'https://microlink.io', toc: false })
    assert.equal(result.success, false)
  }
})

test('markdown schema accepts chunk as true or { tokens, overlap }', () => {
  for (const [chunk, expected] of [
    [true, true],
    ['true', true],
    [false, false],
    [
      { tokens: 1024, overlap: 128 },
      { tokens: 1024, overlap: 128 }
    ],
    [{ tokens: '256' }, { tokens: 256 }],
    ['{"overlap":0}', { overlap: 0 }],
    [
      { tokens: 8192, overlap: 1024 },
      { tokens: 8192, overlap: 1024 }
    ]
  ]) {
    const result = markdownInputSchema.safeParse({
      url: 'https://microlink.io',
      chunk
    })
    assert.equal(result.success, true, JSON.stringify(chunk))
    assert.deepEqual(result.data.chunk, expected)
  }
})

test('markdown schema refuses chunk options out of the API bounds', () => {
  for (const chunk of [
    { tokens: 255 },
    { tokens: 8193 },
    { tokens: 512.5 },
    { overlap: -1 },
    { overlap: 1025 },
    { overlap: 300 },
    { tokens: 256, overlap: 129 },
    { tokens: 8192, overlap: 1025 },
    { size: 512 },
    { overlap: null },
    { overlap: false },
    { overlap: [] },
    { overlap: '' },
    { tokens: ' ' },
    { tokens: '1e3x' },
    512
  ]) {
    const result = markdownInputSchema.safeParse({
      url: 'https://microlink.io',
      chunk
    })
    assert.equal(result.success, false, JSON.stringify(chunk))
  }
})

test('markdown schema refuses toc: true with chunk, as the API does', () => {
  const refused = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    chunk: {},
    toc: true
  })
  assert.equal(refused.success, false)
  for (const options of [
    { chunk: true, toc: false },
    { chunk: false, toc: true }
  ]) {
    assert.equal(
      markdownInputSchema.safeParse({ url: 'https://microlink.io', ...options })
        .success,
      true
    )
  }
})

test('html and text schemas refuse chunk', () => {
  for (const schema of [htmlInputSchema, textInputSchema]) {
    assert.equal(
      schema.safeParse({ url: 'https://microlink.io', chunk: true }).success,
      false
    )
  }
})

test('markdown schema rejects top-level data (content helpers overwrite it)', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    data: { custom: { selector: 'h1' } }
  })

  assert.equal(result.success, false)
  assert.match(
    result.error.issues[0].message,
    /Unrecognized key|unrecognized key/i
  )
})

test('markdown schema rejects unknown top-level keys', () => {
  const result = markdownInputSchema.safeParse({
    url: 'https://microlink.io',
    unknownParam: true
  })

  assert.equal(result.success, false)
  assert.match(
    result.error.issues[0].message,
    /Unrecognized key|unrecognized key/i
  )
})

test('function schema accepts code with shared browser options', () => {
  const result = functionInputSchema.safeParse({
    url: 'https://microlink.io',
    code: 'async ({ page }) => page.title()',
    waitUntil: 'domcontentloaded',
    click: '#accept'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.waitUntil, 'domcontentloaded')
  assert.equal(result.data.click, '#accept')
})

test('metadata schema accepts palette and waitUntil', () => {
  const result = metadataInputSchema.safeParse({
    url: 'https://microlink.io',
    palette: true,
    waitUntil: 'load'
  })

  assert.equal(result.success, true)
  assert.equal(result.data.palette, true)
})

test('text schema accepts minimal valid payload', () => {
  const result = textInputSchema.safeParse({
    url: 'https://microlink.io'
  })

  assert.equal(result.success, true)
})

test('text schema accepts optional apiKey', () => {
  const result = textInputSchema.safeParse({
    url: 'https://microlink.io',
    apiKey: 'my-key'
  })

  assert.equal(result.success, true)
})

test('text schema rejects unknown top-level keys', () => {
  const result = textInputSchema.safeParse({
    url: 'https://microlink.io',
    unknownParam: true
  })

  assert.equal(result.success, false)
  assert.match(
    result.error.issues[0].message,
    /Unrecognized key|unrecognized key/i
  )
})

test('screenshot schema documents fullPage for MCP clients', () => {
  const { properties } = z.toJSONSchema(screenshotInputSchema)
  const screenshot = properties.screenshot
  const fullPage =
    screenshot.anyOf?.find(entry => entry.properties?.fullPage)?.properties
      ?.fullPage ?? screenshot.properties?.fullPage

  assert.match(screenshot.description, /fullPage/)
  assert.match(fullPage.description, /full scrollable page/)
})

test('PRO parameters are labeled in the JSON Schema shown to MCP clients', () => {
  const { properties } = z.toJSONSchema(screenshotInputSchema)

  for (const param of [
    'cacheKey',
    'filename',
    'headers',
    'proxy',
    'staleTtl'
  ]) {
    assert.match(
      properties[param].description,
      /PRO: requires a Microlink API key/
    )
  }
})

test('base fields document url and apiKey for MCP clients', () => {
  const { properties } = z.toJSONSchema(metadataInputSchema)

  assert.match(properties.url.description, /Public URL/)
  assert.match(properties.apiKey.description, /PRO API key/)
  assert.match(properties.apiKey.description, /saved by `microlink_login`/)
})

test('search schema documents the required API key', () => {
  const { properties } = z.toJSONSchema(searchInputSchema)

  assert.match(properties.apiKey.description, /Required for this tool/)
  assert.match(properties.apiKey.description, /saved by `microlink_login`/)
})

test('function schema documents the required API key', () => {
  const { properties } = z.toJSONSchema(functionInputSchema)

  assert.match(properties.apiKey.description, /Required for this tool/)
  assert.match(properties.apiKey.description, /saved by `microlink_login`/)
  assert.doesNotMatch(properties.apiKey.description, /free endpoint/)
})

test('proxy names its shapes and makes no CAPTCHA claim', () => {
  const { properties } = z.toJSONSchema(screenshotInputSchema)

  assert.match(properties.proxy.description, /\{ location: 'es' \}/)
  assert.match(
    properties.proxy.description,
    /When unset, Microlink detects antibot protection and picks a proxy/
  )
  assert.doesNotMatch(properties.proxy.description, /CAPTCHA/)
})
