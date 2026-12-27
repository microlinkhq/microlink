import test from 'ava'

import create from '../src/main.mjs'

const { MICROLINK_API_KEY: apiKey } = process.env
const microlink = create(apiKey ? { apiKey } : {})

const targetUrl = 'https://example.com'

const isAbsolute = url => URL.canParse(url)

test('markdown returns a non-empty string', async t => {
  const markdown = await microlink.markdown(targetUrl)
  t.is(typeof markdown, 'string')
  t.true(markdown.length > 0)
})

test('screenshot returns the asset object', async t => {
  const screenshot = await microlink.screenshot(targetUrl)
  t.truthy(screenshot.url)
  t.true(screenshot.width > 0)
})

test('metadata has a title', async t => {
  const metadata = await microlink.metadata(targetUrl)
  t.is(typeof metadata.title, 'string')
  t.true(metadata.title.length > 0)
})

test('links returns deduped absolute URLs', async t => {
  const links = await microlink.links('https://microlink.io')
  t.true(Array.isArray(links))
  t.true(links.length > 0)
  t.true(links.every(isAbsolute))
  t.is(links.length, new Set(links).size)
})

test('images returns resolved URLs', async t => {
  const images = await microlink.images('https://microlink.io')
  t.true(Array.isArray(images))
  t.true(images.length > 0)
  t.true(images.every(url => /^(https?:|data:)/.test(url)))
})

// TODO: unskip once the live API reliably returns a video for this URL
test.skip('video detects the primary video', async t => {
  const video = await microlink.video('https://vimeo.com/76979871')
  t.truthy(video.url)
  t.is(typeof video.url, 'string')
})

test('function runs code remotely with injected scope variables', async t => {
  const { isFulfilled, value } = await microlink.function(
    targetUrl,
    ({ greeting }) => greeting,
    { greeting: 'hello' }
  )
  t.true(isFulfilled)
  t.is(value, 'hello')
})

test('emails returns the addresses present on the page', async t => {
  const emails = await microlink.emails('https://microlink.io')
  t.true(Array.isArray(emails))
  t.true(emails.includes('hello@microlink.io'))
})

test('extract runs custom data rules end-to-end', async t => {
  const { image } = await microlink.extract('https://microlink.io', {
    image: {
      selector: 'meta[property="og:image"]',
      attr: 'content',
      type: 'image'
    }
  })
  t.truthy(image.url)
  t.truthy(image.size_pretty)
})

const testWithKey = apiKey ? test : test.skip

const SCROLL_URL = 'https://quotes.toscrape.com/scroll'
const QUOTES_PATTERN = 'https://quotes.toscrape.com/api/quotes*'
const UNMATCHED_PATTERN = 'https://quotes.toscrape.com/nothing/*'

testWithKey('network returns the responses that match one pattern', async t => {
  const [response] = await microlink.network(SCROLL_URL, QUOTES_PATTERN)
  t.true(response.url.startsWith('https://quotes.toscrape.com/api/quotes'))
  t.is(response.status, 200)
  t.is(response.headers['content-type'], 'application/json')
  t.true(response.body.quotes.length > 0)
})

testWithKey('network takes several patterns in one request', async t => {
  const client = create({ apiKey })
  const responses = await client.network(SCROLL_URL, [
    UNMATCHED_PATTERN,
    QUOTES_PATTERN
  ])
  t.true(responses.length > 0)
  t.is(
    new URL(client.last.requestUrl).searchParams.getAll('network').length,
    2
  )
})

testWithKey('network returns an empty list when nothing matches', async t => {
  t.deepEqual(await microlink.network(SCROLL_URL, UNMATCHED_PATTERN), [])
})

test('network without an API key rejects with the message of the API', async t => {
  const error = await t.throwsAsync(() =>
    create().network(SCROLL_URL, QUOTES_PATTERN)
  )
  t.is(error.code, 'ENETWORK')
  t.is(error.statusCode, 400)
  t.true(error.description.includes('API key'))
})

const INTERNATIONAL_PHONES_URL =
  'https://www.rfc-editor.org/rfc/rfc1918.html'
const LOCAL_PHONES_URL = 'https://www.rfc-editor.org/rfc/rfc1591.html'
const LOCAL_PHONES = ['+13108221511', '+13108236714']

test('phones returns the numbers written with +', async t => {
  const phones = await microlink.phones(INTERNATIONAL_PHONES_URL)
  t.true(phones.includes('+31205925065'))
  t.is(phones.length, new Set(phones).size)
})

test('phones reads local numbers only with a country that accepts them', async t => {
  t.deepEqual(await microlink.phones(LOCAL_PHONES_URL), [])
  t.deepEqual(
    await microlink.phones(LOCAL_PHONES_URL, { country: 'US' }),
    LOCAL_PHONES
  )
  t.deepEqual(
    await microlink.phones(LOCAL_PHONES_URL, { country: ['ES', 'US'] }),
    LOCAL_PHONES
  )
})

test('phones with a wrong country rejects with the message of the API', async t => {
  for (const country of ['XX', ['US', 'ES', 'FR', 'IT', 'PT', 'DE']]) {
    const error = await t.throwsAsync(() =>
      microlink.phones(targetUrl, { country })
    )
    t.is(error.code, 'EINVALQUERY')
    t.is(error.statusCode, 400)
    t.true(error.data['data.phones.type'].includes('two-letter country codes'))
  }
})

const BOOK_URL =
  'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html'

test('price, enum, range and pattern rules return what their types say', async t => {
  const book = await microlink.extract(BOOK_URL, {
    price: { selector: '.price_color', attr: 'text', type: 'price' },
    prices: { selectorAll: '.price_color', attr: 'text', type: 'price' },
    label: { selector: 'th', attr: 'text', type: ['enum', ['UPC', 'SKU']] },
    stock: {
      selector: '.instock',
      attr: 'text',
      type: ['range', { min: 0, max: 100 }]
    },
    code: {
      selector: 'td',
      attr: 'text',
      type: ['pattern', '^[a-f0-9]{16}$']
    },
    noCode: { selector: 'td', attr: 'text', type: ['pattern', '^SKU-\\d+$'] },
    noPrice: { selector: 'h1', attr: 'text', type: 'price' },
    noLabel: { selector: 'th', attr: 'text', type: ['enum', ['SKU']] },
    noStock: { selector: '.instock', attr: 'text', type: ['range', { max: 1 }] }
  })
  const price = { amount: 51.77, currency: 'GBP', symbol: '£' }
  t.deepEqual(book.price, price)
  t.deepEqual(book.prices[0], price)
  t.is(book.label, 'UPC')
  t.is(typeof book.stock, 'number')
  t.is(book.code, 'a897fe39b1053632')
  t.is(book.noCode, null)
  t.is(book.noPrice, null)
  t.is(book.noLabel, null)
  t.is(book.noStock, null)
})

test('phone rules return a list, or null without numbers', async t => {
  const type = ['phone', { country: ['ES', 'US'] }]
  const { phones } = await microlink.extract(
    'https://www.rfc-editor.org/rfc/rfc1591.html',
    { phones: { selector: 'body', type } }
  )
  t.deepEqual(phones, ['+13108221511', '+13108236714'])
  const empty = await microlink.extract(targetUrl, {
    phones: { selector: 'body', type }
  })
  t.is(empty.phones, null)
})

const REPEATED_IMAGE_URL = 'https://commons.wikimedia.org/wiki/File:Example.jpg'
const photosRule = type => ({
  photos: { selectorAll: '#file img, .filehistory img', attr: 'src', type }
})

testWithKey('extract drops the smaller copies of an image', async t => {
  const [all, deduped] = await Promise.all([
    microlink.extract(REPEATED_IMAGE_URL, photosRule('image')),
    microlink.extract(REPEATED_IMAGE_URL, photosRule(['image', { dedupe: true }]))
  ])
  t.true(deduped.photos.length > 0)
  t.true(deduped.photos.length < all.photos.length)
  t.true(deduped.photos.every(isAbsolute))
})

test('dedupe without an API key rejects with the message of the API', async t => {
  const error = await t.throwsAsync(() =>
    create().extract(REPEATED_IMAGE_URL, photosRule(['image', { dedupe: true }]))
  )
  t.is(error.code, 'EDEDUPE')
})

testWithKey('extract runs your own function on each value', async t => {
  const { price, sizes, book } = await microlink.extract(BOOK_URL, {
    price: { selector: '.price_color', attr: 'text', type: value => Number(value.slice(1)) },
    sizes: { selectorAll: 'table td', attr: 'text', type: async value => value.length },
    book: {
      selector: 'article',
      attr: { title: { selector: 'h1', attr: 'text', type: value => value.toUpperCase() } }
    }
  })
  t.is(price, 51.77)
  t.true(sizes.length > 0 && sizes.every(Number.isInteger))
  t.deepEqual(book, { title: 'A LIGHT IN THE ATTIC' })
})

testWithKey('request says why your own function failed', async t => {
  const { data, warnings } = await microlink.request(BOOK_URL, {
    meta: false,
    data: { title: { selector: 'h1', type: () => { throw new Error('nope') } } }
  })
  t.is(data.title, null)
  t.is(warnings['data.title.type'], 'Error: nope')
})

test('your own function without an API key rejects with the message of the API', async t => {
  const error = await t.throwsAsync(() =>
    create().extract(BOOK_URL, { title: { selector: 'h1', type: value => value } })
  )
  t.is(error.code, 'ETYPE')
})

for (const [name, filters] of Object.entries({
  date: { from: '2026-13-01' },
  domain: { include: 'not a domain' },
  pairing: { type: 'news', include: 'github.com' }
})) {
  testWithKey(`search refuses a wrong ${name}`, async t => {
    const error = await t.throwsAsync(() =>
      microlink.search('web scraping', filters)
    )
    t.is(error.code, 'EINVALQUERY')
  })
}
