import test from 'node:test'
import assert from 'node:assert/strict'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import createClient from 'microlink.io'
import { z } from 'zod'

import { MAX_TEXT_RESULT_LENGTH } from '../src/fit-result.js'
import { createMicrolinkServer } from '../src/index.js'
import { metaConfigSchema } from '../src/schemas.js'

const PAGE = 'https://example.com/contact'
const ACCOUNT_TOOLS = [
  'microlink_login',
  'microlink_list_plans',
  'microlink_create_checkout_session',
  'microlink_get_checkout_session'
]

function stubApi (data) {
  const requests = []
  return {
    requests,
    fetch: async input => {
      requests.push(new URL(input instanceof Request ? input.url : input))
      return Response.json({ status: 'success', data })
    }
  }
}

async function connect (t, data) {
  const { requests, fetch } = stubApi(data)
  const server = createMicrolinkServer({ fetch })
  const client = new Client({ name: 'page-fields-test', version: '1.0.0' })
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ])
  t.after(() => client.close())
  const extract = async options => {
    const result = await client.callTool({
      name: 'microlink_extract',
      arguments: { url: PAGE, ...options }
    })
    assert.equal(result.isError, false, result.content[0].text)
    return result.structuredContent
  }
  return { client, requests, extract }
}

const query = ({ searchParams }) => Object.fromEntries(searchParams)

const { url, ...META_OPTIONS } = z.toJSONSchema(metaConfigSchema).properties
const METADATA_FIELDS = Object.keys(META_OPTIONS)

const without = (...kept) =>
  Object.fromEntries(
    METADATA_FIELDS.filter(field => !kept.includes(field)).map(field => [
      `meta.${field}`,
      'false'
    ])
  )

const asset = { url: 'https://example.com/file', type: 'png' }
const player = { html: '<iframe></iframe>', scripts: [] }
const technologies = [{ name: 'React' }]

const list = (name, value) => ({
  option: { [name]: true },
  answers: [
    { answer: { [name]: value }, field: value },
    { answer: { [name]: null }, field: [] }
  ]
})

const single = (name, value, answerKey = name) => ({
  option: { [name]: true },
  answers: [
    { answer: { [answerKey]: value }, field: value },
    { answer: { [answerKey]: null }, field: null }
  ]
})

const REPLACEMENTS = {
  emails: list('emails', ['hello@example.com']),
  images: list('images', ['https://example.com/team.jpg']),
  videos: list('videos', ['https://example.com/a.mp4']),
  audios: list('audios', ['https://example.com/a.mp3']),
  text: single('text', 'Hello'),
  html: single('html', '<html></html>'),
  video: single('video', asset),
  audio: single('audio', asset),
  embed: single('embed', player, 'iframe'),
  technologies: {
    option: { insights: { technologies: true, lighthouse: false } },
    answers: [{ answer: { insights: { technologies } }, field: technologies }],
    read: data => data.insights.technologies
  }
}

for (const [method, { option, answers, read }] of Object.entries(
  REPLACEMENTS
)) {
  test(`${JSON.stringify(
    option
  )} sends the request of the removed ${method} tool and returns its data`, async t => {
    for (const { answer, field } of answers) {
      const sdk = stubApi(answer)
      const fromSdk = await createClient({ fetch: sdk.fetch })[method](PAGE)
      const { extract, requests } = await connect(t, answer)

      const { data } = await extract(option)

      assert.deepEqual(query(requests[0]), query(sdk.requests[0]))
      assert.deepEqual(fromSdk, field)
      assert.deepEqual(read ? read(data) : data[method], field)
    }
  })
}

test('"logo": true returns the logo of the removed logo tool, without the other metadata', async t => {
  for (const logo of [asset, null]) {
    const answer = { logo, url: PAGE }
    const fromSdk = await createClient({ fetch: stubApi(answer).fetch }).logo(
      PAGE
    )
    const { extract, requests } = await connect(t, answer)
    const { data } = await extract({ logo: true })
    assert.deepEqual(data.logo, fromSdk)
    assert.deepEqual(query(requests[0]), { url: PAGE, ...without('logo') })
  }
})

test('the metadata fields not asked for are left out by name', async t => {
  const { extract, requests } = await connect(t, { logo: asset })
  const sentWith = async options => {
    await extract(options)
    const { url, ...sent } = query(requests.at(-1))
    return sent
  }
  const cases = [
    [{ logo: true, meta: true }, { meta: 'true' }],
    [{ logo: true, meta: false }, without('logo')],
    [{ logo: true, meta: { title: true } }, without('logo', 'title')],
    [{ logo: true, meta: { title: false } }, { 'meta.title': 'false' }],
    [{ logo: true, meta: { logo: false } }, { meta: 'true' }],
    [
      { logo: { square: true } },
      { ...without('logo'), 'meta.logo.square': 'true' }
    ],
    [{ logo: { square: true }, meta: true }, { 'meta.logo.square': 'true' }],
    [{ logo: {} }, without('logo')],
    [{ logo: false }, { meta: 'false' }],
    [{ meta: { title: true } }, without('title')],
    [{ meta: { title: false } }, { 'meta.title': 'false' }],
    [{ meta: true }, { meta: 'true' }],
    [
      { meta: { title: true, url: false } },
      { ...without('title'), 'meta.url': 'false' }
    ]
  ]
  for (const [options, sent] of cases) {
    assert.deepEqual(await sentWith(options), sent, JSON.stringify(options))
  }
})

test('`phones` reads the numbers with `+`, and the local ones of each `country`', async t => {
  const phones = ['+16172531000', '+34912345678']
  const { extract, requests } = await connect(t, { phones })
  const cases = [
    [true, { 'data.phones.type': 'phone' }],
    ['true', { 'data.phones.type': 'phone' }],
    [{}, { 'data.phones.type': 'phone' }],
    [
      { country: 'us' },
      { 'data.phones.type.0': 'phone', 'data.phones.type.1.country': 'us' }
    ],
    [
      { country: ['US'] },
      { 'data.phones.type.0': 'phone', 'data.phones.type.1.country.0': 'US' }
    ],
    [
      { country: ['US', 'ES', 'FR', 'IT', 'PT'] },
      {
        'data.phones.type.0': 'phone',
        'data.phones.type.1.country.0': 'US',
        'data.phones.type.1.country.1': 'ES',
        'data.phones.type.1.country.2': 'FR',
        'data.phones.type.1.country.3': 'IT',
        'data.phones.type.1.country.4': 'PT'
      }
    ],
    ...[
      { country: ['US', 'ES'] },
      { country: '["US", "ES"]' },
      '{ "country": ["US", "ES"] }'
    ].map(option => [
      option,
      {
        'data.phones.type.0': 'phone',
        'data.phones.type.1.country.0': 'US',
        'data.phones.type.1.country.1': 'ES'
      }
    ])
  ]
  for (const [option, type] of cases) {
    const { data } = await extract({ phones: option })
    assert.deepEqual(data, { phones })
    assert.deepEqual(query(requests.at(-1)), {
      url: PAGE,
      meta: 'false',
      'data.phones.selector': 'body',
      ...type
    })
  }
})

test('`phones` is an empty list on a page without numbers', async t => {
  for (const answer of [{ phones: null }, {}]) {
    const { extract } = await connect(t, answer)
    assert.deepEqual((await extract({ phones: true })).data, { phones: [] })
  }
})

test('the server instructions name every page field', async t => {
  const { client } = await connect(t, {})
  const fields =
    'emails, phones, links, images, videos, audios, text, html, logo, embed'
  assert.ok(client.getInstructions().includes(fields))
})

test('`phones: false` asks for no phone number', async t => {
  const { extract, requests } = await connect(t, { emails: [] })
  assert.deepEqual((await extract({ emails: true, phones: false })).data, {
    emails: []
  })
  assert.equal(requests[0].searchParams.has('data.phones.type'), false)
})

test('`phones` comes in the same request as the other fields', async t => {
  const answer = { emails: ['hello@example.com'], phones: ['+16172531000'] }
  const { extract, requests } = await connect(t, answer)
  const { data } = await extract({ emails: true, phones: { country: 'US' } })
  assert.deepEqual(data, answer)
  assert.equal(requests.length, 1)
})

test('the published schema accepts the `phones` its description recommends', async t => {
  const { client } = await connect(t, {})
  const { tools } = await client.listTools()
  const { inputSchema } = tools.find(({ name }) => name === 'microlink_extract')
  const validate = new AjvJsonSchemaValidator().getValidator(inputSchema)
  const accepts = phones => validate({ url: PAGE, phones }).valid

  const { description } = inputSchema.properties.phones
  const [, example] = description.match(/\{ country: (\[.+?\]) \}/)
  const countries = JSON.parse(example)
  assert.equal(accepts({ country: countries }), true, example)
  for (const country of [...countries, 'us', 'Us']) {
    assert.equal(accepts({ country }), true, country)
  }
  for (const country of ['USA', 'U', '1', 'U1', '', []]) {
    assert.equal(accepts({ country }), false, JSON.stringify(country))
  }
})

test('a wrong `phones` is refused before any request, and says what to send', async t => {
  const { client, requests } = await connect(t, {})
  const wrongCode =
    /expected a two-letter country code, such as `US`.* at phones\.country/
  const wrong = [
    [{ country: 'Spain' }, wrongCode],
    [{ country: 'USA' }, wrongCode],
    [{ country: 'U' }, wrongCode],
    [{ country: 'U1' }, wrongCode],
    [{ country: '' }, wrongCode],
    [{ country: ['US', 'Spain'] }, wrongCode],
    [{ country: [] }, />=1 items at phones\.country/],
    [{ country: ['US', 'ES', 'FR', 'IT', 'PT', 'DE'] }, /a list of up to 5/],
    [{ countries: 'US' }, /Unrecognized key: "countries"/],
    ['US', /expected true, or an object with `country`/]
  ]
  for (const [phones, message] of wrong) {
    const { isError, content } = await client.callTool({
      name: 'microlink_extract',
      arguments: { url: PAGE, phones }
    })
    assert.equal(isError, true, JSON.stringify(phones))
    assert.match(content[0].text, message)
  }
  assert.equal(requests.length, 0)
})

const LINKS_ANSWER = {
  links: [
    { url: 'https://example.com/', text: null },
    { url: null, text: 'Menu' },
    { url: 'https://example.com/about', text: 'About' },
    { url: 'https://example.com/', text: 'Home' },
    { url: 'https://example.com/', text: 'Back to home' },
    { url: 'https://example.com/icon' }
  ]
}

test('"links": true returns each URL of the removed links tool once, with its text', async t => {
  const { extract, requests } = await connect(t, LINKS_ANSWER)
  const { data } = await extract({ links: true })
  assert.deepEqual(data.links, [
    { url: 'https://example.com/', text: 'Home' },
    { url: 'https://example.com/about', text: 'About' },
    { url: 'https://example.com/icon', text: null }
  ])

  const sdk = stubApi({})
  await createClient({ fetch: sdk.fetch }).links(PAGE)
  const old = query(sdk.requests[0])
  const sent = query(requests[0])
  assert.equal(sent['data.links.selectorAll'], old['data.links.selectorAll'])
  assert.equal(sent['data.links.type'], 'string', 'keeps a text such as 1998')
  assert.equal(sent['data.links.attr.url.attr'], old['data.links.attr'])
  assert.equal(sent['data.links.attr.url.type'], old['data.links.type'])
  assert.equal(sent['data.links.attr.url.selector'], ':scope')
  assert.equal(sent['data.links.attr.text.attr'], 'text')
  assert.equal(sent['data.links.attr.text.selector'], ':scope')
})

test('"links": true is an empty list on a page without links', async t => {
  for (const links of [null, []]) {
    const { extract } = await connect(t, { links })
    assert.deepEqual((await extract({ links: true })).data.links, [])
  }
})

test('every field comes from one request, next to the rules of the caller', async t => {
  const { extract, requests } = await connect(t, {
    ...LINKS_ANSWER,
    emails: ['hello@example.com'],
    images: null,
    iframe: player,
    title: 'Contact'
  })
  const { data } = await extract({
    emails: 'true',
    links: true,
    images: true,
    embed: { maxWidth: 350 },
    videos: false,
    data: { title: { selector: 'h1' }, emails: { selector: '.ignored' } }
  })
  assert.deepEqual(Object.keys(data).sort(), [
    'emails',
    'embed',
    'images',
    'links',
    'title'
  ])
  assert.equal(requests.length, 1)
  const sent = query(requests[0])
  assert.equal(sent['data.title.selector'], 'h1')
  assert.equal(sent['data.emails.selector'], 'html')
  assert.equal(sent['iframe.maxWidth'], '350')
  for (const name of ['emails', 'links', 'images', 'videos', 'embed']) {
    assert.equal(sent[name], undefined, name)
  }
})

test('`iframe` keeps its own field, also next to `embed`', async t => {
  const { extract } = await connect(t, { iframe: player })
  assert.deepEqual((await extract({ iframe: true })).data, { iframe: player })
  assert.deepEqual((await extract({ iframe: true, embed: true })).data, {
    iframe: player,
    embed: player
  })
})

test('`embed` and `iframe` send the options of both', async t => {
  const { extract, requests } = await connect(t, { iframe: player })
  await extract({ iframe: { maxWidth: 300 }, embed: true })
  assert.deepEqual(query(requests[0]), {
    url: PAGE,
    meta: 'false',
    'iframe.maxWidth': '300'
  })
  await extract({ iframe: { maxWidth: 300 }, embed: { maxHeight: 200 } })
  assert.deepEqual(query(requests[1]), {
    url: PAGE,
    meta: 'false',
    'iframe.maxWidth': '300',
    'iframe.maxHeight': '200'
  })
})

test('a field asked for takes the place of a rule with its name', async t => {
  const { extract, requests } = await connect(t, {})
  for (const field of ['logo', 'embed', 'video', 'audio', 'emails']) {
    const data = {
      [field]: { selector: '.mine' },
      title: { selector: 'h1' }
    }
    await extract({ [field]: true, data })
    const sent = query(requests.at(-1))
    assert.notEqual(sent[`data.${field}.selector`], '.mine', field)
    assert.equal(sent['data.title.selector'], 'h1')

    await extract({ [field]: false, data })
    assert.equal(
      query(requests.at(-1))[`data.${field}.selector`],
      '.mine',
      field
    )
  }
})

test('an option returns its own field, never the rule with its name', async t => {
  const { extract, requests } = await connect(t, {})
  const options = {
    insights: true,
    function: '() => 1',
    screenshot: true,
    pdf: true,
    iframe: true
  }
  for (const [field, option] of Object.entries(options)) {
    const data = { [field]: { selector: '.mine' }, title: { selector: 'h1' } }
    await extract({ [field]: option, data })
    const sent = query(requests.at(-1))
    assert.equal(sent[`data.${field}.selector`], undefined, field)
    assert.equal(sent[field], String(option), field)
    assert.equal(sent['data.title.selector'], 'h1')

    await extract({ data })
    assert.equal(query(requests.at(-1))[`data.${field}.selector`], '.mine')
  }
})

test('a rule named as an option that is not a field stays', async t => {
  const { extract, requests } = await connect(t, {})
  const options = { device: 'iPhone 12', palette: true, ping: true }
  for (const [name, option] of Object.entries(options)) {
    await extract({ [name]: option, data: { [name]: { selector: 'b' } } })
    assert.equal(query(requests.at(-1))[`data.${name}.selector`], 'b')
  }
})

test('a rule named as a metadata field is never left out', async t => {
  const { extract, requests } = await connect(t, {})
  const rule = { selector: '.mine' }
  const sentWith = async options => {
    await extract(options)
    const sent = Object.entries(query(requests.at(-1)))
    return Object.fromEntries(sent.filter(([name]) => name.startsWith('meta')))
  }
  for (const field of METADATA_FIELDS.filter(name => name !== 'logo')) {
    assert.deepEqual(
      await sentWith({ logo: true, data: { [field]: rule } }),
      without('logo', field),
      field
    )
  }
  assert.deepEqual(
    await sentWith({ meta: { title: true }, data: { logo: rule } }),
    without('title', 'logo')
  )
  assert.deepEqual(
    await sentWith({ meta: { title: false }, data: { title: rule } }),
    { meta: 'true' }
  )
  assert.deepEqual(await sentWith({ data: { title: rule } }), { meta: 'false' })
})

test('a rule named `iframe` is refused next to `embed`, which would replace it', async t => {
  const { client, requests } = await connect(t, {})
  const { isError, content } = await client.callTool({
    name: 'microlink_extract',
    arguments: {
      url: PAGE,
      embed: true,
      data: { iframe: { selector: 'iframe', attr: 'src' } }
    }
  })
  assert.equal(isError, true)
  assert.match(content[0].text, /Rename the `iframe` rule/)
  assert.equal(requests.length, 0)
})

test('a rule named `iframe` stays next to every option but `embed`', async t => {
  const iframe = 'https://example.com/player'
  const { extract } = await connect(t, { iframe, links: null })
  const { data } = await extract({
    links: true,
    data: { iframe: { selector: 'iframe', attr: 'src' } }
  })
  assert.deepEqual(data, { iframe, links: [] })
})

test('a field the page does not have is `null`, also when the API leaves it out', async t => {
  const { extract } = await connect(t, { url: PAGE })
  assert.deepEqual(
    (await extract({ logo: true, embed: true, text: true, links: true })).data,
    { url: PAGE, logo: null, embed: null, text: null, links: [] }
  )
  assert.deepEqual((await extract({ logo: true })).data, {
    url: PAGE,
    logo: null
  })
})

const report = size =>
  Object.fromEntries(
    Array.from({ length: size }, (_, index) => [`audit-${index}`, index])
  )

const API = 'https://example.com/api/*'
const STOCK = 'https://example.com/stock/*'
const LONGEST_PATTERN = API.padEnd(2_048, 'a')

const response = (body, fields) => ({
  url: 'https://example.com/api/1',
  status: 200,
  headers: { 'content-type': 'application/json' },
  body,
  ...fields
})

test('`network` sends one pattern or several, without asking for metadata', async t => {
  const network = [
    response({ price: 3 }),
    response(null, { error: 'It is over 2 MiB.' })
  ]
  const { extract, requests } = await connect(t, { url: PAGE, network })
  const cases = [
    [API, [API]],
    [
      [API, STOCK],
      [API, STOCK]
    ],
    [JSON.stringify([API]), [API]],
    ['HTTPS://example.com/api/*', ['HTTPS://example.com/api/*']],
    ['http://example.com/api/*', ['http://example.com/api/*']],
    [Array(10).fill(API), Array(10).fill(API)],
    [LONGEST_PATTERN, [LONGEST_PATTERN]]
  ]
  for (const [patterns, sent] of cases) {
    const { data } = await extract({ network: patterns })
    assert.deepEqual(data, { url: PAGE, network })
    const { searchParams } = new URL(requests.at(-1))
    assert.deepEqual(searchParams.getAll('network'), sent)
    searchParams.delete('network')
    assert.deepEqual(Object.fromEntries(searchParams), {
      url: PAGE,
      meta: 'false'
    })
  }
})

test('`network` is an empty list when nothing matches', async t => {
  for (const answer of [{ network: [] }, {}]) {
    const { extract } = await connect(t, answer)
    assert.deepEqual((await extract({ network: API })).data, { network: [] })
  }
})

test('`network` comes in the same request as the other fields', async t => {
  const network = [response({ price: 3 })]
  const { extract, requests } = await connect(t, { network, links: null })
  const { data } = await extract({
    network: API,
    links: true,
    data: { network: { selector: '.mine' } }
  })
  assert.deepEqual(data, { network, links: [] })
  assert.equal(requests.length, 1)
  assert.equal(query(requests[0])['data.network.selector'], undefined)
})

test('a wrong `network` pattern is refused before any request, and says what to send', async t => {
  const { client, requests } = await connect(t, {})
  const wrong = [
    '/api/*',
    '',
    true,
    [],
    [API, 'api/*'],
    'https://',
    'https:///api/*',
    'https://?page=*',
    'https://#*',
    'https:// example.com/*',
    Array(11).fill(API),
    `${LONGEST_PATTERN}a`
  ]
  for (const network of wrong) {
    const { isError, content } = await client.callTool({
      name: 'microlink_extract',
      arguments: { url: PAGE, network }
    })
    assert.equal(isError, true, JSON.stringify(network))
    assert.match(content[0].text, /full URL pattern|at network/)
  }
  assert.equal(requests.length, 0)
})

test('`network` next to `function` is refused before any request, and each works alone', async t => {
  const { client, requests } = await connect(t, { network: [] })
  const read = options =>
    client.callTool({
      name: 'microlink_extract',
      arguments: { url: PAGE, ...options }
    })
  const code = '({ page }) => page.title()'
  const { isError, content } = await read({ network: [API], function: code })
  assert.equal(isError, true)
  assert.match(content[0].text, /in a call without `function`/)
  assert.equal(requests.length, 0)
  assert.equal((await read({ network: [API] })).isError, false)
  assert.equal((await read({ function: code })).isError, false)
})

test('a field named like the ones of a response stays in a cut answer', async t => {
  const { extract } = await connect(t, {
    'network.total': 7,
    network: [response('a'.repeat(MAX_TEXT_RESULT_LENGTH))]
  })
  const { data } = await extract({ network: API })
  assert.equal(data['network.total'], 7)
  assert.deepEqual(Object.keys(data).sort(), ['network', 'network.total'])
})

const resultLength = data => JSON.stringify(data, null, 2).length

test('a long body is cut and says so, and the responses around it stay whole', async t => {
  const first = response({ price: 3 })
  const last = response('End', { url: 'https://example.com/stock/1' })
  const items = Array.from({ length: 20_000 }, (_, id) => ({ id, name: 'Mug' }))
  const longBodies = [{ total: 20_000, items }, items, 'a'.repeat(400_000)]
  for (const body of longBodies) {
    const { extract } = await connect(t, {
      network: [first, response(body), last]
    })
    const { data, truncated } = await extract({ network: [API, STOCK] })
    assert.equal(truncated, undefined)
    assert.equal(data.networkTruncated, undefined)
    assert.deepEqual([data.network[0], data.network[2]], [first, last])
    const { body: cut, bodyTruncated, ...rest } = data.network[1]
    assert.equal(bodyTruncated, true)
    assert.equal(rest.status, 200)
    assert.equal(typeof cut, typeof body)
    const length = resultLength(data)
    assert.ok(length <= MAX_TEXT_RESULT_LENGTH, String(length))
    assert.ok(length > MAX_TEXT_RESULT_LENGTH * 0.98, String(length))
  }
})

test('long bodies share the space with the other fields', async t => {
  const long = 'a'.repeat(MAX_TEXT_RESULT_LENGTH)
  const { extract } = await connect(t, {
    text: long,
    network: [response(long), response(long)]
  })
  const { data } = await extract({ text: true, network: API })
  const [one, two] = data.network
  assert.deepEqual(
    [data.textTruncated, one.bodyTruncated, two.bodyTruncated],
    [true, true, true]
  )
  for (const { length } of [data.text, one.body, two.body]) {
    assert.ok(Math.abs(length - MAX_TEXT_RESULT_LENGTH / 3) < 1_000)
  }
  assert.deepEqual(Object.keys(data).sort(), [
    'network',
    'text',
    'textTruncated'
  ])
})

test('the published `network` pattern accepts what the server accepts', async t => {
  const { client } = await connect(t, {})
  const { tools } = await client.listTools()
  const { network } = tools.find(({ name }) => name === 'microlink_extract')
    .inputSchema.properties
  const [one, several] = network.anyOf
  for (const { pattern } of [one, several.items]) {
    assert.match('HTTPS://example.com/api/*', new RegExp(pattern))
    assert.doesNotMatch('example.com/api/*', new RegExp(pattern))
  }
})

const responses = (count, body, { headerLength = 0, ...fields } = {}) =>
  Array.from({ length: count }, (_, index) =>
    response(body, {
      url: `https://example.com/api/${index}`,
      headers: { csp: 'c'.repeat(headerLength) },
      ...fields
    })
  )

const readNetwork = async (t, network) => {
  const { extract } = await connect(t, { network })
  return extract({ network: 'https://*' })
}

test('an answer with many bodies that fits comes whole', async t => {
  const network = responses(100, 'a'.repeat(1_340))
  const length = resultLength({ network })
  assert.ok(length > MAX_TEXT_RESULT_LENGTH * 0.95, String(length))
  const { data } = await readNetwork(t, network)
  assert.deepEqual(data, { network })
})

test('every response stays listed when many bodies are long', async t => {
  const network = [
    ...responses(20, 'a'.repeat(20_000), { headerLength: 500 }),
    ...responses(80, null, { headerLength: 500, error: 'Over 20 bodies.' })
  ]
  const { data, truncated } = await readNetwork(t, network)
  assert.equal(truncated, undefined)
  assert.equal(data.networkTruncated, undefined)
  assert.deepEqual(
    data.network.map(({ body, bodyTruncated, ...rest }) => rest),
    network.map(({ body, ...rest }) => rest)
  )
  assert.equal(data.network.filter(item => item.bodyTruncated).length, 20)
  const length = resultLength(data)
  assert.ok(length <= MAX_TEXT_RESULT_LENGTH, String(length))
  assert.ok(length > MAX_TEXT_RESULT_LENGTH * 0.98, String(length))
})

test('a list of responses over half of the space keeps the first ones and says so', async t => {
  const network = [
    response(report(5_000)),
    ...responses(20, 'a'.repeat(20_000), { headerLength: 5_000 }),
    ...responses(80, null, { headerLength: 5_000 })
  ]
  const { data, truncated } = await readNetwork(t, network)
  assert.equal(truncated, undefined)
  assert.equal(data.networkTruncated, true)
  assert.deepEqual(
    data.network.map(({ url }) => url),
    network.slice(0, data.network.length).map(({ url }) => url)
  )
  const listed = data.network.map(({ body, ...rest }) => rest)
  assert.ok(resultLength(listed) > MAX_TEXT_RESULT_LENGTH * 0.45)
  assert.ok(resultLength(data) <= MAX_TEXT_RESULT_LENGTH)
})

test('a short list of responses leaves its space to a report that cannot be cut', async t => {
  const insights = { lighthouse: report(4_500) }
  const { extract } = await connect(t, {
    insights,
    network: [response('a'.repeat(MAX_TEXT_RESULT_LENGTH))]
  })
  const { data } = await extract({ insights: true, network: API })
  assert.deepEqual(data.insights, insights)
  assert.equal(data.network[0].bodyTruncated, true)
})

test('a report that cannot be cut goes before the list of responses', async t => {
  const network = responses(70, null, { headerLength: 1_000 })
  const sizes = report(2_000)
  const { extract } = await connect(t, {
    insights: { lighthouse: report(2_800) },
    sizes,
    network
  })
  const { data } = await extract({ insights: true, network: API })
  assert.deepEqual(data, {
    insights: null,
    insightsTruncated: true,
    sizes,
    network
  })
})

test('a list of responses that cannot be kept is `null` with its flag', async t => {
  const fields = Object.fromEntries(
    Array.from({ length: 6_000 }, (_, index) => [`f${index}`, index])
  )
  const { extract } = await connect(t, {
    ...fields,
    network: responses(100, null, { headerLength: 1_000 })
  })
  const { data } = await extract({ network: API })
  assert.deepEqual(data, { ...fields, network: null, networkTruncated: true })
})

test('a body that cannot be cut is `null` with its flag', async t => {
  const { extract } = await connect(t, {
    network: [response(report(20_000)), response('End')]
  })
  const { data } = await extract({ network: API })
  assert.deepEqual(data, {
    network: [response(null, { bodyTruncated: true }), response('End')]
  })
})

test('`text` and `html` share the space the other fields leave', async t => {
  const long = 'a'.repeat(MAX_TEXT_RESULT_LENGTH)
  const emails = ['hello@example.com']
  const { extract } = await connect(t, { html: long, text: long, emails })
  const { data, truncated } = await extract({
    html: true,
    text: true,
    emails: true
  })
  assert.equal(truncated, undefined)
  assert.deepEqual(data.emails, emails)
  assert.equal(data.textTruncated, true)
  assert.equal(data.htmlTruncated, true)
  assert.ok(Math.abs(data.text.length - data.html.length) <= 1)
  assert.ok(data.text.length > MAX_TEXT_RESULT_LENGTH / 2 - 1_000)
})

const manyLinks = Array.from({ length: 5_000 }, (_, index) => ({
  url: `https://example.com/${index}`,
  text: `Page ${index}`
}))

test('a field too long for the result is cut, and the short ones stay whole', async t => {
  const short = {
    emails: ['hello@example.com'],
    text: 'Hello',
    html: '<p>Hello</p>'
  }
  const asked = { emails: true, text: true, html: true }
  const { extract } = await connect(t, { ...short, links: manyLinks })
  const { data, truncated } = await extract({ ...asked, links: true })
  const { links, ...rest } = data
  assert.equal(truncated, undefined)
  assert.deepEqual(rest, { ...short, linksTruncated: true })
  assert.deepEqual(links, manyLinks.slice(0, links.length))
  assert.ok(
    JSON.stringify(data, null, 2).length > MAX_TEXT_RESULT_LENGTH * 0.99
  )

  const big = await connect(t, { ...short, big: 'a'.repeat(200_000) })
  const { data: own } = await big.extract({
    ...asked,
    data: { big: { selector: 'p' } }
  })
  assert.equal(own.text, short.text)
  assert.equal(own.html, short.html)
  assert.equal(own.bigTruncated, true)
})

test('a call without page fields is cut as a whole, as before', async t => {
  const answer = { title: 'Contact', body: 'a'.repeat(200_000), last: 'End' }
  const { extract } = await connect(t, answer)
  const { data, truncated } = await extract({
    data: { body: { selector: 'body' } }
  })
  assert.equal(truncated, true)
  assert.deepEqual(Object.keys(data), Object.keys(answer))
})

test('a long list and a long text each keep a part', async t => {
  const { extract } = await connect(t, {
    links: manyLinks,
    text: 'a'.repeat(400_000)
  })
  const { data } = await extract({ links: true, text: true })
  assert.ok(data.links.length > 900)
  assert.ok(data.text.length > MAX_TEXT_RESULT_LENGTH / 2 - 1_000)
  assert.equal(data.linksTruncated, true)
  assert.equal(data.textTruncated, true)
})

test('a report that cannot be cut stays whole when it fits, and the text gives way', async t => {
  const insights = { lighthouse: report(4_500) }
  const emails = ['hello@example.com']
  const { extract } = await connect(t, {
    insights,
    emails,
    text: 'a'.repeat(100_000)
  })
  const { data, truncated } = await extract({
    insights: true,
    emails: true,
    text: true
  })
  assert.equal(truncated, undefined)
  assert.deepEqual(data.insights, insights)
  assert.deepEqual(data.emails, emails)
  assert.equal(data.textTruncated, true)
  assert.ok(data.text.length > 0)
})

test('a report too large for any result is `null` with its flag, and the rest stays', async t => {
  const { extract } = await connect(t, {
    insights: { lighthouse: report(20_000) },
    links: manyLinks.slice(0, 100),
    text: 'Hello'
  })
  const { data } = await extract({ insights: true, links: true, text: true })
  assert.deepEqual(data, {
    insights: null,
    insightsTruncated: true,
    links: manyLinks.slice(0, 100),
    text: 'Hello'
  })
})

test('a rule named `product` keeps its answer without the `product` option', async t => {
  const product = { name: 'Mug', offers: [], numbers: [1, 2] }
  const { extract } = await connect(t, { product, text: 'Hello' })
  const { data } = await extract({
    text: true,
    data: { product: { selector: '.product' } }
  })
  assert.deepEqual(data.product, product)
})

test('`product` is `null` on a page without one', async t => {
  const { extract } = await connect(t, { product: null, text: 'Hello' })
  const { data } = await extract({ text: true, product: true })
  assert.deepEqual(data, { product: null, text: 'Hello' })
})

test('the numbers read for `product` take no space from the other fields', async t => {
  const text = 'a'.repeat(100_000)
  const numbers = Array.from({ length: 12_000 }, (_, index) => index)
  const { extract } = await connect(t, {
    text,
    product: { name: 'Mug', sku: '1', offers: [], numbers }
  })
  const { data } = await extract({ text: true, product: true })
  assert.equal(data.text, text)
  assert.equal(data.product.numbers, undefined)
})

test('24 tools are left without the account ones, and none of the 12 removed', async t => {
  const { client } = await connect(t)
  const { tools } = await client.listTools()
  const names = tools
    .map(({ name }) => name)
    .filter(name => !ACCOUNT_TOOLS.includes(name))
  assert.equal(names.length, 24)
  for (const removed of [...Object.keys(REPLACEMENTS), 'links', 'logo']) {
    assert.equal(names.includes(`microlink_${removed}`), false, removed)
  }
})
