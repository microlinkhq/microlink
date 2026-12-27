import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { MAX_TEXT_RESULT_LENGTH } from '../src/fit-result.js'
import { createMicrolinkServer } from '../src/index.js'

const STORIES = {
  selectorAll: '.athing',
  attr: {
    title: { selector: '.titleline > a', attr: 'text' },
    href: { selector: '.titleline > a', attr: 'href', type: 'url' }
  }
}

async function connect (t, data = {}, warnings) {
  const requests = []
  const server = createMicrolinkServer({
    fetch: async input => {
      requests.push(new URL(input instanceof Request ? input.url : input))
      return Response.json({ status: 'success', data, warnings })
    }
  })
  const client = new Client({ name: 'data-rules-test', version: '1.0.0' })
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ])
  t.after(() => client.close())
  return {
    client,
    requests,
    extract: data =>
      client.callTool({
        name: 'microlink_extract',
        arguments: { url: 'https://news.ycombinator.com', data }
      })
  }
}

const rulesSent = ([request]) =>
  Object.fromEntries(
    [...request.searchParams].filter(([name]) => name.startsWith('data.'))
  )

test('a client gets a list of objects from nested rules in `attr`', async t => {
  const stories = [{ title: 'Show HN', href: 'https://example.com/post' }]
  const { extract, requests } = await connect(t, { stories })

  const result = await extract({ stories: STORIES })

  assert.deepEqual(result.structuredContent.data, { stories })
  assert.deepEqual(rulesSent(requests), {
    'data.stories.selectorAll': '.athing',
    'data.stories.attr.title.selector': '.titleline > a',
    'data.stories.attr.title.attr': 'text',
    'data.stories.attr.href.selector': '.titleline > a',
    'data.stories.attr.href.attr': 'href',
    'data.stories.attr.href.type': 'url'
  })
})

const ACCEPTED = {
  'a list in `attr`': {
    rule: { selector: 'a', attr: ['title', 'href'] },
    sent: {
      'data.field.selector': 'a',
      'data.field.attr.0': 'title',
      'data.field.attr.1': 'href'
    }
  },
  'a type with a text option': {
    rule: { selector: '.price', type: ['number', ','] },
    sent: {
      'data.field.selector': '.price',
      'data.field.type.0': 'number',
      'data.field.type.1': ','
    }
  },
  'a type with an object option': {
    rule: { selector: 'a', type: ['video', { ext: 'mp4' }] },
    sent: {
      'data.field.selector': 'a',
      'data.field.type.0': 'video',
      'data.field.type.1.ext': 'mp4'
    }
  },
  'a type with no option': {
    rule: { selector: '.price', type: ['number'] },
    sent: { 'data.field.selector': '.price', 'data.field.type.0': 'number' }
  },
  'a whole-page rule with no selector': {
    rule: { attr: 'markdown' },
    sent: { 'data.field.attr': 'markdown' }
  },
  'a whole-page rule with a list in `attr`': {
    rule: { attr: ['markdown'] },
    sent: { 'data.field.attr.0': 'markdown' }
  },
  'a whole-page rule that reads JSON': {
    rule: { attr: 'json' },
    sent: { 'data.field.attr': 'json' }
  },
  'a rule with only `evaluate`': {
    rule: { evaluate: 'document.title' },
    sent: { 'data.field.evaluate': 'document.title' }
  },
  'a markdown rule with its options': {
    rule: { selector: 'main', attr: 'markdown', exclude: 'nav' },
    sent: {
      'data.field.selector': 'main',
      'data.field.attr': 'markdown',
      'data.field.exclude': 'nav'
    }
  },
  'a nested `selectorAll` with lists in `attr` and `type`': {
    rule: {
      selectorAll: '.card',
      attr: {
        prices: {
          selectorAll: 'b',
          attr: ['title', 'text'],
          type: ['number', ',']
        }
      }
    },
    sent: {
      'data.field.selectorAll': '.card',
      'data.field.attr.prices.selectorAll': 'b',
      'data.field.attr.prices.attr.0': 'title',
      'data.field.attr.prices.attr.1': 'text',
      'data.field.attr.prices.type.0': 'number',
      'data.field.attr.prices.type.1': ','
    }
  },
  'rules nested in nested rules': {
    rule: {
      selector: '.card',
      attr: { author: { selector: '.by', attr: { name: { selector: 'b' } } } }
    },
    sent: {
      'data.field.selector': '.card',
      'data.field.attr.author.selector': '.by',
      'data.field.attr.author.attr.name.selector': 'b'
    }
  },
  'nested rules sent as JSON text': {
    rule: {
      selector: '.card',
      attr: '{"author":{"selector":".by","attr":"{\\"name\\":{\\"selector\\":\\"b\\"}}"}}'
    },
    sent: {
      'data.field.selector': '.card',
      'data.field.attr.author.selector': '.by',
      'data.field.attr.author.attr.name.selector': 'b'
    }
  },
  'one nested rule sent as JSON text': {
    rule: { selector: '.card', attr: { name: '{"selector":"b"}' } },
    sent: {
      'data.field.selector': '.card',
      'data.field.attr.name.selector': 'b'
    }
  },
  'lists sent as JSON text': {
    rule: {
      selector: '["h1", "h2"]',
      attr: ' [ "title", "text"]',
      type: '["number", ","]'
    },
    sent: {
      'data.field.selector.0': 'h1',
      'data.field.selector.1': 'h2',
      'data.field.attr.0': 'title',
      'data.field.attr.1': 'text',
      'data.field.type.0': 'number',
      'data.field.type.1': ','
    }
  },
  'a type option sent as JSON text': {
    rule: { selector: 'a', type: ['video', '{"ext":"mp4"}'] },
    sent: {
      'data.field.selector': 'a',
      'data.field.type.0': 'video',
      'data.field.type.1.ext': 'mp4'
    }
  },
  'selectors that start with a bracket': {
    rule: {
      selectorAll: '[itemprop="offer"]',
      attr: { price: { selector: '[itemprop="price"]' } }
    },
    sent: {
      'data.field.selectorAll': '[itemprop="offer"]',
      'data.field.attr.price.selector': '[itemprop="price"]'
    }
  },
  'selectors that are also JSON': {
    rule: { selector: '[true]', attr: { on: { selector: '[null]' } } },
    sent: {
      'data.field.selector': '[true]',
      'data.field.attr.on.selector': '[null]'
    }
  },
  'a list inside other text or another list': {
    rule: [
      { selector: 'a', attr: '"[]"' },
      { selector: 'a', attr: ['["title"]'] }
    ],
    sent: {
      'data.field.0.selector': 'a',
      'data.field.0.attr': '"[]"',
      'data.field.1.selector': 'a',
      'data.field.1.attr.0': '["title"]'
    }
  },
  'nested names with spaces, dashes and digits': {
    rule: {
      selector: 'a',
      attr: { '1st': { selector: 'b' }, 'sale-price 2': { selector: 'i' } }
    },
    sent: {
      'data.field.selector': 'a',
      'data.field.attr.1st.selector': 'b',
      'data.field.attr.sale-price 2.selector': 'i'
    }
  },
  'text that starts with a brace or a bracket and is not JSON': {
    rule: { selector: 'a', attr: '{x}', type: ['number', '['] },
    sent: {
      'data.field.selector': 'a',
      'data.field.attr': '{x}',
      'data.field.type.0': 'number',
      'data.field.type.1': '['
    }
  },
  'an `attr` that is a number in text': {
    rule: { selector: 'a', attr: '5' },
    sent: { 'data.field.selector': 'a', 'data.field.attr': '5' }
  },
  'nested rules in a list of fallback rules': {
    rule: [
      { selector: '.new', attr: { name: { selector: 'b' } } },
      { selector: '.old', attr: 'text' }
    ],
    sent: {
      'data.field.0.selector': '.new',
      'data.field.0.attr.name.selector': 'b',
      'data.field.1.selector': '.old',
      'data.field.1.attr': 'text'
    }
  }
}

for (const [name, { rule, sent }] of Object.entries(ACCEPTED)) {
  test(`extract sends ${name}`, async t => {
    const { extract, requests } = await connect(t)
    const result = await extract({ field: rule })
    assert.equal(result.isError, false, result.content[0].text)
    assert.deepEqual(rulesSent(requests), sent)
  })
}

const nested = attr => ({ selector: '.card', attr })

const CHECKED_TYPES = [
  { type: 'price', sent: { type: 'price' } },
  { type: 'phone', sent: { type: 'phone' } },
  {
    type: ['phone', { country: 'US' }],
    sent: { 'type.0': 'phone', 'type.1.country': 'US' }
  },
  {
    type: ['phone', { country: ['US', 'ES'] }],
    sent: {
      'type.0': 'phone',
      'type.1.country.0': 'US',
      'type.1.country.1': 'ES'
    }
  },
  {
    type: ['enum', ['Poetry', 'Fiction']],
    sent: { 'type.0': 'enum', 'type.1.0': 'Poetry', 'type.1.1': 'Fiction' }
  },
  {
    type: ['enum', '["Poetry", "Fiction"]'],
    sent: { 'type.0': 'enum', 'type.1.0': 'Poetry', 'type.1.1': 'Fiction' }
  },
  {
    type: ['range', { min: 0, max: 5 }],
    sent: { 'type.0': 'range', 'type.1.min': '0', 'type.1.max': '5' }
  },
  {
    type: ['pattern', '^SKU-\\d+$'],
    sent: { 'type.0': 'pattern', 'type.1': '^SKU-\\d+$' }
  }
]

const IMAGE_DEDUPE = {
  type: ['image', { dedupe: true }],
  sent: { 'type.0': 'image', 'type.1.dedupe': 'true' }
}

const sentUnder = (prefix, sent) =>
  Object.fromEntries(
    Object.entries(sent).map(([name, value]) => [`${prefix}.${name}`, value])
  )

for (const { type, sent } of [...CHECKED_TYPES, IMAGE_DEDUPE]) {
  test(`extract sends the type ${JSON.stringify(
    type
  )} in every form of a rule`, async t => {
    const { extract, requests } = await connect(t)
    const rule = { selector: 'b', type }

    const result = await extract({
      single: rule,
      list: [{ selector: 'i' }, rule],
      parent: nested({ child: rule })
    })

    assert.equal(result.isError, false, result.content[0].text)
    assert.deepEqual(rulesSent(requests), {
      'data.single.selector': 'b',
      ...sentUnder('data.single', sent),
      'data.list.0.selector': 'i',
      'data.list.1.selector': 'b',
      ...sentUnder('data.list.1', sent),
      'data.parent.selector': '.card',
      'data.parent.attr.child.selector': 'b',
      ...sentUnder('data.parent.attr.child', sent)
    })
  })
}

test('every checked type of the SDK README is sent by a test above', async () => {
  const readme = await readFile(
    new URL('../../../README.md', import.meta.url),
    'utf8'
  )
  const [, table] = readme.match(/\| `type` \| Returns \|\n\|.*\n((?:\|.*\n)+)/)
  const documented = table
    .trim()
    .split('\n')
    .map(row => row.match(/'(\w+)'/)[1])
  const tested = CHECKED_TYPES.map(({ type }) => [type].flat()[0])
  assert.deepEqual(documented.sort(), [...new Set(tested)].sort())
})

const REFUSED = {
  'a rule that is text': ['h1', /a rule is an object .* at data\.field$/],
  'an `attr` of the wrong type': [
    { selector: 'a', attr: 5 },
    /`attr`: expected text, a list of texts, or an object of nested rules .* at data\.field$/
  ],
  'an empty `attr` list': [
    { selector: 'a', attr: [] },
    />=1 items at data\.field\.attr$/
  ],
  'a `type` of the wrong type': [
    { selector: 'a', type: 5 },
    /`type`: expected a type .*\["number", ","\] at data\.field$/
  ],
  'a `selector` of the wrong type': [
    { selector: 5 },
    /`selector`: expected a CSS selector, or a list of them/
  ],
  'an empty `selector`': [{ selector: '' }, / at data\.field\.selector$/],
  'an empty `selector` list': [
    { selector: [] },
    />=1 items at data\.field\.selector$/
  ],
  'an empty text in a `selector` list': [
    { selector: ['a', ''] },
    / at data\.field\.selector\[1\]$/
  ],
  'an empty `attr`': [{ selector: 'a', attr: '' }, / at data\.field\.attr$/],
  'an empty `attr` list sent as JSON text': [
    { selector: 'a', attr: '[]' },
    />=1 items at data\.field\.attr$/
  ],
  'a `type` list sent as JSON text that starts with its option': [
    { selector: 'a', type: '[{"ext":"mp4"}]' },
    /the first item is the name of the type/
  ],
  'an `attr` list that is not valid JSON text': [
    { selector: 'a', attr: '["title", "text"' },
    /`attr`: starts as a JSON list or object, but is not valid JSON at data\.field$/
  ],
  'nested rules that are not valid JSON text': [
    { selector: 'a', attr: '{"name":{"selector":"b"}' },
    /`attr`: starts as a JSON list or object, but is not valid JSON at data\.field$/
  ],
  'a `selector` list that is not valid JSON text': [
    { selector: '["h1", "h2"' },
    /`selector`: starts as a JSON list or object/
  ],
  'a `type` option that is not valid JSON text': [
    { selector: 'a', type: ['video', '{"ext":'] },
    /not valid JSON/
  ],
  'a nested `selector` list that is not valid JSON text': [
    nested({ name: { selector: '["b"' } }),
    /`attr\.name\.selector`: starts as a JSON list or object/
  ],
  'an `attr` with no nested rules sent as JSON text': [
    { selector: 'a', attr: ' { }' },
    /an object of nested rules needs at least one rule/
  ],
  'an empty text in an `attr` list': [
    { selector: 'a', attr: ['title', ''] },
    / at data\.field\.attr\[1\]$/
  ],
  'an empty `type`': [{ selector: 'a', type: '' }, / at data\.field\.type$/],
  'an empty list of rules': [[], />=1 items at data\.field$/],
  'an empty nested `selector`': [
    nested({ name: { selector: '' } }),
    /`attr\.name\.selector`: .*>=1 characters/
  ],
  'an empty nested `selectorAll`': [
    nested({ name: { selectorAll: '' } }),
    /`attr\.name\.selectorAll`: .*>=1 characters/
  ],
  'an `attr` with no nested rules': [
    { selector: 'a', attr: {} },
    /an object of nested rules needs at least one rule at data\.field\.attr$/
  ],
  'nested rules in a rule without a selector': [
    { attr: { name: { selector: 'b' } } },
    /a rule with nested rules in `attr` needs `selector` or `selectorAll` at data\.field$/
  ],
  'a `type` list with an empty name': [
    { selector: 'a', type: [''] },
    /the first item is the name of the type/
  ],
  'a `type` option of the wrong type': [
    { selector: 'a', type: ['number', 5] },
    /`type\.1`: expected text, a list of texts such as \["S", "M"\], or an object of options/
  ],
  'an `enum` with no texts': [
    { selector: 'a', type: ['enum', []] },
    /`type\.1`: expected text, a list of texts such as \["S", "M"\]/
  ],
  'an `enum` with a number': [
    { selector: 'a', type: ['enum', ['S', 5]] },
    /`type\.1\.1`: .*expected string, received number/
  ],
  'an `enum` with an empty text': [
    { selector: 'a', type: ['enum', ['S', '']] },
    />=1 characters at data\.field\.type\[1\]\[1\]$/
  ],
  'an `enum` with no texts in a list of rules': [
    [{ selector: 'b' }, { selector: 'a', type: ['enum', []] }],
    /`1\.type\.1`: expected text, a list of texts/
  ],
  'a nested `enum` with no texts': [
    nested({ size: { selector: 'b', type: ['enum', []] } }),
    /`attr\.size\.type\.1`: expected text, a list of texts/
  ],
  'a list of texts for a type other than `enum`': [
    { selector: 'a', type: ['number', [',']] },
    /only the type "enum" takes a list of texts at data\.field\.type\[1\]$/
  ],
  'a `type` list that starts with a list': [
    { selector: 'a', type: [['enum'], 'S'] },
    /the first item is the name of the type/
  ],
  'a `type` list with two options': [
    { selector: 'a', type: ['number', ',', '.'] },
    /`type`: expected a type/
  ],
  'a nested `attr` that reads markdown': [
    nested({ name: { selector: 'b', attr: 'markdown' } }),
    /`attr\.name\.attr`: a nested rule cannot read `markdown` or `json`/
  ],
  'a nested `attr` list with json': [
    nested({ name: { selector: 'b', attr: ['text', 'json'] } }),
    /`attr\.name\.attr`: a nested rule cannot read `markdown` or `json`/
  ],
  'an empty `type` list': [
    { selector: 'a', type: [] },
    /`type`: expected a type/
  ],
  'a `type` list that starts with its option': [
    { selector: 'a', type: [{ ext: 'mp4' }] },
    /the first item is the name of the type.* at data\.field\.type\[0\]$/
  ],
  'a nested rule that is text': [
    nested({ name: 'b' }),
    /`attr\.name`: .*expected object, received string/
  ],
  'a nested rule without a selector': [
    nested({ name: { attr: 'text' } }),
    /`attr\.name`: a nested rule needs `selector` or `selectorAll`/
  ],
  'a nested list of selectors': [
    nested({ name: { selector: ['b', 'i'] } }),
    /`attr\.name\.selector`: .*expected string, received array/
  ],
  'a nested list of selectors sent as JSON text': [
    nested({ name: { selectorAll: '["b", "i"]' } }),
    /`attr\.name\.selectorAll`: .*expected string, received array/
  ],
  ...Object.fromEntries(
    ['a.b', '2024', '', 'prototype', 'constructor', 'toString'].map(name => [
      `a nested rule named "${name}"`,
      [
        nested({ [name]: { selector: 'b' } }),
        /: the name of a nested rule cannot be empty, a number, contain a dot or be reserved/
      ]
    ])
  ),
  'a nested `evaluate`': [
    nested({ name: { selector: 'b', evaluate: '1 + 1' } }),
    /`attr\.name`: .*"evaluate"/
  ],
  'a wrong rule two levels down': [
    nested({ author: { selector: '.by', attr: { name: { type: 'url' } } } }),
    /`attr\.author\.attr\.name`: a nested rule needs `selector`/
  ],
  'a wrong rule in a list of rules': [
    [{ selector: 'b' }, { selector: 'i', attr: 5 }],
    /`1\.attr`: expected text, a list of texts/
  ]
}

for (const [name, [rule, message]] of Object.entries(REFUSED)) {
  test(`extract refuses ${name} and names the field`, async t => {
    const { extract, requests } = await connect(t)
    const result = await extract({ field: rule })
    assert.equal(result.isError, true)
    assert.match(result.content[0].text, message)
    assert.equal(requests.length, 0)
  })
}

test('no tool publishes a recursive input schema, which some clients refuse', async t => {
  const { client } = await connect(t)
  const { tools } = await client.listTools()
  const recursive = tools
    .filter(({ inputSchema }) => JSON.stringify(inputSchema).includes('"$ref"'))
    .map(({ name }) => name)
  assert.deepEqual(recursive, [])
})

test('the example in the `data` description is a call that works', async t => {
  const { client, extract, requests } = await connect(t)
  const { tools } = await client.listTools()
  const { description } = tools.find(({ name }) => name === 'microlink_extract')
    .inputSchema.properties.data
  const [example] = description.match(/\{ "posts".*\}/)
  const result = await extract(JSON.parse(example))
  assert.equal(result.isError, false, result.content[0].text)
  assert.equal(rulesSent(requests)['data.posts.attr.title.selector'], 'h2')
})

test('the `enum` examples in the `data` description and the README are calls that work', async t => {
  const { client, extract, requests } = await connect(t)
  const { tools } = await client.listTools()
  const { description } = tools.find(({ name }) => name === 'microlink_extract')
    .inputSchema.properties.data
  const readme = await readFile(
    new URL('../README.md', import.meta.url),
    'utf8'
  )

  for (const docs of [
    description,
    readme.split('\n').find(line => line.startsWith('- `type`:'))
  ]) {
    assert.match(docs, /with `?"attr": "text"/i)
    const [example] = docs.match(/\["enum", \[.*?\]\]/)
    const result = await extract({
      size: { selector: 'b', attr: 'text', type: JSON.parse(example) }
    })
    assert.equal(result.isError, false, result.content[0].text)
    assert.equal(rulesSent(requests.splice(0))['data.size.type.0'], 'enum')
  }
})

test('the `dedupe` examples in the `data` description and the README are calls that work', async t => {
  const { client, extract, requests } = await connect(t)
  const { tools } = await client.listTools()
  const { inputSchema } = tools.find(({ name }) => name === 'microlink_extract')
  const readme = await readFile(
    new URL('../README.md', import.meta.url),
    'utf8'
  )

  for (const docs of [
    inputSchema.properties.data.description,
    readme.split('\n').find(line => line.startsWith('- `type`:'))
  ]) {
    assert.match(
      docs,
      /needs an API key.*`selectorAll`|`selectorAll`.*needs an API key/
    )
    const [example] = docs.match(/\["image", \{.*?\}\]/)
    const result = await extract({
      photos: { selectorAll: 'img', attr: 'src', type: JSON.parse(example) }
    })
    assert.equal(result.isError, false, result.content[0].text)
    assert.equal(
      rulesSent(requests.splice(0))['data.photos.type.1.dedupe'],
      'true'
    )
  }
})

const OWN_FUNCTION = 'value => Number(value.slice(1))'

test('your own function travels as text, also in a nested rule and a fallback', async t => {
  const { extract, requests } = await connect(t)
  const rule = { selector: 'b', attr: 'text', type: OWN_FUNCTION }

  await extract({
    price: rule,
    list: [rule],
    card: { selector: 'i', attr: { rule } }
  })

  const sent = rulesSent(requests)
  assert.equal(sent['data.price.type'], OWN_FUNCTION)
  assert.equal(sent['data.list.0.type'], OWN_FUNCTION)
  assert.equal(sent['data.card.attr.rule.type'], OWN_FUNCTION)
})

test('the function examples in the `data` description and the README are calls that work', async t => {
  const { client, extract, requests } = await connect(t)
  const { tools } = await client.listTools()
  const { inputSchema } = tools.find(({ name }) => name === 'microlink_extract')
  const readme = await readFile(
    new URL('../README.md', import.meta.url),
    'utf8'
  )

  for (const docs of [
    inputSchema.properties.data.description,
    readme.split('\n').find(line => line.startsWith('- `type`:'))
  ]) {
    assert.match(docs, /own function.*needs an API key.*`warnings`/)
    const [, example] = docs.match(/"(value => .*?)"/)
    const result = await extract({
      price: { selector: 'b', attr: 'text', type: example }
    })
    assert.equal(result.isError, false, result.content[0].text)
    assert.equal(rulesSent(requests.splice(0))['data.price.type'], example)
  }
})

test('the answer says why a function failed, in the text and in `warnings`', async t => {
  const warnings = { 'data.price.type': 'ReferenceError: rate is not defined' }
  const { extract } = await connect(t, { price: null }, warnings)

  const result = await extract({
    price: { selector: 'b', type: 'value => value * rate' }
  })

  assert.equal(result.isError, false)
  assert.deepEqual(result.structuredContent, {
    data: { price: null },
    warnings
  })
  assert.deepEqual(JSON.parse(result.content[0].text), { price: null })
  assert.match(result.content[1].text, /rate is not defined/)
})

test('every tool that answers with your rules says why a function failed', async t => {
  const warnings = { 'data.price.type': 'ReferenceError: rate is not defined' }
  const file = { url: 'https://example.com/file' }
  const { client } = await connect(
    t,
    { price: null, screenshot: file, pdf: file, insights: {}, function: {} },
    warnings
  )
  const { tools } = await client.listTools()
  const takesRules = tools.filter(
    ({ inputSchema }) => inputSchema.properties.data
  )
  const answeringWithRules = []

  for (const { name, outputSchema } of takesRules) {
    const result = await client.callTool({
      name,
      arguments: {
        url: 'https://example.com',
        ...(name === 'microlink_function' && { code: '() => 1' }),
        data: { price: { selector: 'b', type: 'value => value * rate' } }
      }
    })
    const answer = result.structuredContent?.data
    if (!answer || !Object.hasOwn(answer, 'price')) continue
    answeringWithRules.push(name)
    assert.deepEqual(result.structuredContent.warnings, warnings, name)
    assert.ok(outputSchema.properties.warnings, name)
    assert.match(result.content[1].text, /rate is not defined/, name)
  }

  assert.deepEqual(answeringWithRules.sort(), [
    'microlink_extract',
    'microlink_metadata'
  ])
})

const totalTextLength = ({ content }) =>
  content.reduce((length, { text }) => length + text.length, 0)

test('many warnings are capped, and the result stays within the size limit', async t => {
  const warnings = Object.fromEntries(
    Array.from({ length: 25 }, (_, index) => [
      `data.field${index}.type`,
      `Error: ${'x'.repeat(5000)}`
    ])
  )
  const { extract } = await connect(
    t,
    { price: 'p'.repeat(MAX_TEXT_RESULT_LENGTH) },
    warnings
  )

  const result = await extract({
    price: { selector: 'b', type: OWN_FUNCTION }
  })

  assert.equal(result.structuredContent.truncated, true)
  assert.equal(Object.keys(result.structuredContent.warnings).length, 20)
  assert.match(result.content[1].text, /^25 `type` functions failed/)
  assert.ok(totalTextLength(result) <= MAX_TEXT_RESULT_LENGTH)
})

test('a long warning is cut', async t => {
  const { extract } = await connect(
    t,
    { price: null },
    {
      'data.price.type': `Error: ${'x'.repeat(5000)}`
    }
  )

  const { structuredContent } = await extract({
    price: { selector: 'b', type: OWN_FUNCTION }
  })

  assert.ok(structuredContent.warnings['data.price.type'].length <= 1001)
})

test('an answer without warnings has no `warnings`', async t => {
  const { extract } = await connect(t, { price: 1 })
  const result = await extract({ price: { selector: 'b', type: OWN_FUNCTION } })
  assert.deepEqual(result.structuredContent, { data: { price: 1 } })
  assert.equal(result.content.length, 1)
})

test('the nested rules example in the README is a call that works', async t => {
  const readme = await readFile(
    new URL('../README.md', import.meta.url),
    'utf8'
  )
  const [, example] = readme
    .split('#### Data rules')[1]
    .match(/```json\n(.*?)```/s)
  const { client, requests } = await connect(t)
  const result = await client.callTool(JSON.parse(example))
  assert.equal(result.isError, false, result.content[0].text)
  assert.equal(
    rulesSent(requests)['data.stories.attr.title.selector'],
    '.titleline > a'
  )
})
