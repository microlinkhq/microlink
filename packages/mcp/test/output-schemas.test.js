import test from 'node:test'
import assert from 'node:assert/strict'

import { z } from 'zod'

import { tools } from '../src/tools/index.js'
import { outputSchemas } from '../src/output-schemas.js'

function captureAll () {
  const registered = {}
  tools({
    registerTool: (name, config, handler) => {
      registered[name] = { config, handler }
    }
  })
  return registered
}

const registered = captureAll()
const toolNames = Object.keys(registered)

function dataSchema (toolName) {
  const { outputSchema } = registered[toolName].config
  assert.ok(outputSchema?.data, `${toolName} declares an output schema`)
  return z.object(outputSchema)
}

test('every tool declares an output schema', () => {
  assert.equal(toolNames.length, Object.keys(outputSchemas).length)
  for (const name of toolNames) dataSchema(name)
})

test('metadata validates a live-shaped payload with null media', () => {
  const schema = dataSchema('microlink_metadata')
  const result = schema.safeParse({
    data: {
      title: 'Example Domain',
      description: null,
      url: 'https://example.com',
      lang: 'en',
      author: null,
      publisher: 'IANA',
      date: '2026-09-12T00:00:00.000Z',
      image: null,
      logo: null
    }
  })
  assert.ok(result.success, result.error?.message)
})

test('logo, video and audio validate a null asset', () => {
  for (const name of ['microlink_logo', 'microlink_video', 'microlink_audio']) {
    const result = dataSchema(name).safeParse({ data: null })
    assert.ok(result.success, `${name}: ${result.error?.message}`)
  }
})

test('brand validates a full design, one without some groups, a filtered one, and null', () => {
  const schema = dataSchema('microlink_brand')
  const full = {
    colorScheme: 'light',
    logo: {
      icon: {
        url: 'https://example.com/favicon.png',
        type: 'png',
        width: 180,
        height: 180
      },
      wordmark: null,
      dark: null
    },
    colors: {
      primary: '#533AFD',
      accent: null,
      palette: [{ hex: '#FFFFFF', usage: 0.59 }],
      variables: { '--accent': '#533AFD' }
    },
    typography: { fonts: [], scale: { h1: null, body: null } },
    layout: { spacing: null, radius: null, shadows: [], maxWidth: 1266 },
    components: { button: null, link: null, input: null, card: null, nav: null }
  }
  for (const data of [
    full,
    { colorScheme: 'dark', colors: full.colors },
    { colors: full.colors },
    null
  ]) {
    const result = schema.safeParse({ data })
    assert.ok(result.success, result.error?.message)
  }
  assert.equal(
    schema.safeParse({ data: { colorScheme: 'sepia' } }).success,
    false
  )
  for (const group of [
    'logo',
    'colors',
    'typography',
    'layout',
    'components'
  ]) {
    assert.equal(
      schema.safeParse({ data: { [group]: 'none' } }).success,
      false,
      group
    )
  }
})

test('asset tools validate a rich asset with extra API fields', () => {
  for (const name of ['microlink_screenshot', 'microlink_pdf']) {
    const result = dataSchema(name).safeParse({
      data: {
        url: 'https://cdn.microlink.io/file.png',
        type: 'png',
        size: 12345,
        size_pretty: '12.3 kB',
        width: 1280,
        height: 800,
        // Forward-compatible field not present in the type definitions.
        palette: ['#fff']
      }
    })
    assert.ok(result.success, `${name}: ${result.error?.message}`)
  }
})

test('content tools validate strings', () => {
  for (const name of [
    'microlink_markdown',
    'microlink_html',
    'microlink_text'
  ]) {
    assert.ok(dataSchema(name).safeParse({ data: '# Hello' }).success)
  }
})

test('markdown validates a chunk list, empty or not', () => {
  const schema = dataSchema('microlink_markdown')
  assert.ok(schema.safeParse({ data: [] }).success)
  assert.ok(
    schema.safeParse({ data: [{ text: '# Hi', tokens: 2, headings: ['Hi'] }] })
      .success
  )
  assert.ok(
    schema.safeParse({
      data: [{ text: '# Hi', tokens: 2, headings: [], offset: 0 }]
    }).success
  )
  const chunk = { text: '# Hi', tokens: 2, headings: ['Hi'] }
  for (const invalid of [
    { text: undefined },
    { text: 1 },
    { tokens: undefined },
    { tokens: '2' },
    { headings: undefined },
    { headings: 'Hi' },
    { headings: [1] }
  ]) {
    assert.equal(
      schema.safeParse({ data: [{ ...chunk, ...invalid }] }).success,
      false,
      JSON.stringify(invalid)
    )
  }
  assert.equal(
    dataSchema('microlink_html').safeParse({ data: [] }).success,
    false
  )
})

test('collection tools validate string arrays', () => {
  for (const name of [
    'microlink_links',
    'microlink_images',
    'microlink_videos',
    'microlink_audios',
    'microlink_emails'
  ]) {
    assert.ok(dataSchema(name).safeParse({ data: [] }).success)
    assert.ok(
      dataSchema(name).safeParse({ data: ['https://example.com/a'] }).success
    )
  }
})

test('embed validates html plus scripts', () => {
  const result = dataSchema('microlink_embed').safeParse({
    data: {
      html: '<iframe></iframe>',
      scripts: ['https://cdn.example.com/x.js']
    }
  })
  assert.ok(result.success, result.error?.message)
})

test('embed validates a null iframe when oEmbed finds nothing', () => {
  assert.ok(dataSchema('microlink_embed').safeParse({ data: null }).success)
})

test('technologies validates an array, lighthouse and extract objects', () => {
  assert.ok(
    dataSchema('microlink_technologies').safeParse({ data: [] }).success
  )
  assert.ok(
    dataSchema('microlink_lighthouse').safeParse({ data: { version: '12' } })
      .success
  )
  assert.ok(
    dataSchema('microlink_lighthouse').safeParse({
      data: '<html><body>report</body></html>'
    }).success
  )
  assert.ok(
    dataSchema('microlink_extract').safeParse({ data: { avatar: 'x' } }).success
  )
})

test('function validates FunctionResult without profiling/logging', () => {
  const result = dataSchema('microlink_function').safeParse({
    data: { isFulfilled: true, value: 42 }
  })
  assert.ok(result.success, result.error?.message)
})

test('search validates web, news and autocomplete projections', () => {
  const schema = dataSchema('microlink_search')
  assert.ok(
    schema.safeParse({
      data: {
        results: [
          { title: 'Coffee', url: 'https://example.com', description: '...' }
        ],
        knowledgeGraph: { title: 'Coffee' },
        peopleAlsoAsk: [{ question: 'What is coffee?' }],
        relatedSearches: [{ query: 'tea' }]
      }
    }).success
  )
  assert.ok(
    schema.safeParse({
      data: {
        results: [
          {
            title: 'News',
            url: 'https://example.com/n',
            description: '...',
            date: '2026-09-12',
            publisher: 'Example'
          }
        ]
      }
    }).success
  )
  assert.ok(
    schema.safeParse({ data: { results: [{ value: 'coffee' }] } }).success
  )
})

test('error results omit success-only structured content', async () => {
  const result = await registered.microlink_metadata.handler(
    { url: 'not-a-url' },
    {}
  )

  assert.equal(result.isError, true)
  assert.equal(result.structuredContent, undefined)
  assert.equal(
    JSON.parse(result.content[0].text).message,
    'Input validation failed.'
  )
})
