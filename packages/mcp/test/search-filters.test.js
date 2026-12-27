import test from 'node:test'
import assert from 'node:assert/strict'

import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { createMicrolinkServer } from '../src/index.js'

const FILTERS = ['from', 'to', 'include', 'exclude']

const RESULT = {
  title: 'Web scraping',
  url: 'https://github.com/topics/web-scraping',
  description: '',
  date: '2026-11-04T00:00:00.000Z'
}

async function connect (t, results = [RESULT]) {
  const requests = []
  const server = createMicrolinkServer({
    fetch: async input => {
      requests.push(new URL(input instanceof Request ? input.url : input))
      return Response.json({ status: 'success', data: { results } })
    }
  })
  const client = new Client({ name: 'search-filters-test', version: '1.0.0' })
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ])
  t.after(() => client.close())

  const { tools } = await client.listTools()
  const { inputSchema, outputSchema } = tools.find(
    ({ name }) => name === 'microlink_search'
  )
  return {
    resultProperties:
      outputSchema.properties.data.properties.results.items.properties,
    properties: inputSchema.properties,
    isPublished: new AjvJsonSchemaValidator().getValidator(inputSchema),
    search: async filters => {
      const result = await client.callTool({
        name: 'microlink_search',
        arguments: { query: 'web scraping', apiKey: 'key', ...filters }
      })
      const [request] = requests.splice(0)
      return {
        result,
        sent: request && new URL(request.searchParams.get('url')).searchParams
      }
    }
  }
}

const examplesOf = description =>
  description.match(/\[[^\]]*\]|"[^"]+"/g).map(text => JSON.parse(text))

test('every example of a filter fits the published schema and reaches the API', async t => {
  const { properties, isPublished, search } = await connect(t)

  for (const name of FILTERS) {
    const examples = examplesOf(properties[name].description)
    assert.ok(examples.length > 0, name)
    for (const example of examples) {
      const { valid, errorMessage } = isPublished({
        query: 'web scraping',
        [name]: example
      })
      assert.ok(valid, `${name}: ${errorMessage}`)

      const { result, sent } = await search({ [name]: example })
      assert.equal(result.isError, false, result.content[0].text)
      assert.deepEqual(sent.getAll(name), [example].flat())
    }
  }
})

test('the filters travel together, and a result keeps its date', async t => {
  const { search } = await connect(t)
  const { result, sent } = await search({
    from: '2026-11-01',
    to: '2026-11-30',
    include: '["github.com", "news.ycombinator.com"]',
    exclude: 'gist.github.com'
  })

  assert.equal(
    sent.toString(),
    'from=2026-11-01&to=2026-11-30&include=github.com&include=news.ycombinator.com&exclude=gist.github.com'
  )
  const [{ date }] = result.structuredContent.data.results
  assert.equal(date, '2026-11-04T00:00:00.000Z')
})

test('the output schema lists the date of a result, which may be missing or null', async t => {
  const { date, ...undated } = RESULT
  const results = [RESULT, undated, { ...undated, date: null }]
  const { resultProperties, search } = await connect(t, results)

  assert.ok(resultProperties.date)
  const { result } = await search({})
  assert.equal(result.isError, false, result.content[0].text)
  assert.deepEqual(
    JSON.parse(JSON.stringify(result.structuredContent.data.results)),
    results
  )
})

test('10 domains in one list are accepted', async t => {
  const { isPublished, search } = await connect(t)
  const include = Array.from({ length: 10 }, (_, index) => `site${index}.com`)

  assert.ok(isPublished({ query: 'web scraping', include }).valid)
  const { sent } = await search({ include })
  assert.deepEqual(sent.getAll('include'), include)
})

test('each filter says which search types take it', async t => {
  const { properties } = await connect(t)
  for (const name of ['from', 'to']) {
    assert.match(
      properties[name].description,
      /search, news, videos and images/
    )
  }
  for (const name of ['include', 'exclude']) {
    assert.match(properties[name].description, /search, videos and images/)
  }
})

for (const [label, filters] of Object.entries({
  'a date in another format': { from: '11/01/2026' },
  'a date without zeros': { to: '2026-11-1' },
  'a date with a time': { from: '2026-11-01T00:00:00Z' },
  'a date after other text': { to: 'until 2026-11-30' },
  'an empty domain': { include: '' },
  'an empty domain in a list': { exclude: [''] },
  'an empty list of domains': { exclude: [] },
  'more than 10 domains': {
    include: Array.from({ length: 11 }, (_, index) => `site${index}.com`)
  }
})) {
  test(`${label} is refused by the published schema and before any request`, async t => {
    const { isPublished, search } = await connect(t)
    assert.equal(
      isPublished({ query: 'web scraping', ...filters }).valid,
      false
    )
    const { result, sent } = await search(filters)
    assert.equal(result.isError, true)
    assert.equal(sent, undefined)
  })
}
