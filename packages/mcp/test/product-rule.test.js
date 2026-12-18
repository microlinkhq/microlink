import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { PRODUCT_RULE } from '../src/product-rule.js'

const runRule = (href, scripts, innerText = '', body) =>
  JSON.parse(
    JSON.stringify(
      vm.runInNewContext(PRODUCT_RULE, {
        URL,
        location: { href },
        document: {
          body: body === undefined ? { innerText } : body,
          querySelectorAll: () =>
            scripts.map(script => ({
              textContent:
                typeof script === 'string' ? script : JSON.stringify(script)
            }))
        }
      })
    )
  )

const variant = (name, url) => ({ name, offers: { url, price: 10 } })
const offeredNames = product =>
  product.offers.map(({ itemOffered }) => itemOffered.name)

test('the product rule never uses a catch binding the API firewall blocks', () => {
  assert.doesNotMatch(PRODUCT_RULE, /catch\s*\(/)
})

test('the product rule reads offers kept on hasVariant items', () => {
  const product = runRule('https://shop.test/p/2', [
    {
      '@type': 'ProductGroup',
      name: 'Group',
      hasVariant: [
        variant('one', 'https://shop.test/p/1'),
        variant('two', 'https://shop.test/p/2')
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule accepts a single hasVariant object', () => {
  const product = runRule('https://shop.test/p/1', [
    { hasVariant: variant('one', 'https://shop.test/p/1') }
  ])
  assert.equal(product.name, 'one')
})

test('the product rule matches offer URLs by host and path', () => {
  const product = runRule('https://www.shop.test/p/1?ref=x', [
    {
      hasVariant: [
        variant('two', '/p/2'),
        variant('one', 'https://shop.test/p/1/')
      ]
    }
  ])
  assert.equal(product.name, 'one')
})

test('the product rule returns null when the only offer is for a different page', () => {
  const product = runRule('https://shop.test/p/3', [
    {
      name: 'Group',
      hasVariant: [
        { name: 'one', offers: { url: 'https://shop.test/p/1', price: 10 } }
      ]
    }
  ])
  assert.equal(product, null)
})

test('the product rule returns null when no variant matches the page', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      hasVariant: [
        variant('two', 'https://shop.test/p/2'),
        variant('three', 'https://shop.test/p/3')
      ]
    }
  ])
  assert.equal(product, null)
})

test('the product rule returns the only product even without an offer URL', () => {
  const product = runRule('https://shop.test/p/1', [
    { name: 'solo', offers: { price: 5 } }
  ])
  assert.equal(product.name, 'solo')
})

test('the product rule skips broken JSON-LD and reads @graph', () => {
  const product = runRule('https://shop.test/p/1', [
    'not json',
    { '@graph': [variant('graph', 'https://shop.test/p/1')] },
    { hasVariant: [null] }
  ])
  assert.equal(product.name, 'graph')
})

test('the product rule returns null on a page without product JSON-LD', () => {
  assert.equal(runRule('https://shop.test/p/1', []), null)
})

test('the product rule picks the variant named by the query string', () => {
  const product = runRule('https://shop.test/p?variant=2', [
    {
      hasVariant: [
        variant('one', 'https://shop.test/p?variant=1'),
        variant('two', 'https://shop.test/p?variant=2')
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule lists every variant when the page URL names none', () => {
  const group = {
    name: 'Coffee',
    sku: 'C',
    hasVariant: [
      { ...variant('one', 'https://shop.test/p?variant=1'), sku: 'C1' },
      { ...variant('two', 'https://shop.test/p?variant=2'), sku: 'C2' }
    ]
  }
  for (const href of ['https://shop.test/p', 'https://shop.test/p?ref=mail']) {
    const product = runRule(href, [group])
    assert.equal(product.name, 'Coffee')
    assert.equal(product.sku, 'C')
    assert.deepEqual(product.offers, [
      {
        url: 'https://shop.test/p?variant=1',
        price: 10,
        itemOffered: { name: 'one', sku: 'C1' }
      },
      {
        url: 'https://shop.test/p?variant=2',
        price: 10,
        itemOffered: { name: 'two', sku: 'C2' }
      }
    ])
  }
})

test('the product rule prefers a matching variant over its parent', () => {
  const product = runRule('https://shop.test/p', [
    {
      name: 'parent',
      offers: { url: 'https://shop.test/p', lowPrice: 1 },
      hasVariant: [variant('child', 'https://shop.test/p')]
    }
  ])
  assert.equal(product.name, 'child')
})

test('the product rule never matches an empty or non-string offer URL', () => {
  const product = runRule('https://shop.test/p/1', [
    { name: 'empty', offers: { url: '' } },
    { name: 'number', offers: { url: 42 } },
    variant('real', 'https://shop.test/p/1')
  ])
  assert.equal(product.name, 'real')
})

test('the product rule survives null offers and null @graph entries', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      '@graph': [
        null,
        { hasVariant: [variant('one', 'https://shop.test/p/1')] }
      ]
    },
    { name: 'nulls', offers: [null] }
  ])
  assert.equal(product.name, 'one')
})

test('the product rule treats a product emitted twice as one product', () => {
  const solo = { name: 'solo', offers: { price: 5 } }
  assert.equal(runRule('https://shop.test/p/1', [solo, solo]).name, 'solo')
})

test('the product rule reads offers given as an array', () => {
  const product = runRule('https://shop.test/p/2', [
    { name: 'one', offers: [{ url: 'https://shop.test/p/1' }] },
    {
      name: 'two',
      offers: [{ url: 'https://shop.test/x' }, { url: 'https://shop.test/p/2' }]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule ignores the protocol and a single @graph object', () => {
  const product = runRule('http://shop.test/p/1', [
    { '@graph': variant('graph', 'https://shop.test/p/1') }
  ])
  assert.equal(product.name, 'graph')
})

test('the product rule keeps a top-level product that matches the page', () => {
  const product = runRule('https://shop.test/p/1', [
    variant('other', 'https://shop.test/p/2'),
    variant('top', 'https://shop.test/p/1')
  ])
  assert.equal(product.name, 'top')
})

test('the product rule returns the first matching product', () => {
  const product = runRule('https://shop.test/p/1', [
    { name: 'first', offers: { url: 'https://shop.test/p/1', price: 1 } },
    { name: 'second', offers: { url: 'https://shop.test/p/1', price: 2 } }
  ])
  assert.equal(product.name, 'first')
})

test('the product rule returns name, sku, offers and the numbers on the page only', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      name: 'solo',
      sku: 'S1',
      description: 'x'.repeat(5000),
      offers: { price: 5 }
    }
  ])
  assert.deepEqual(Object.keys(product), ['name', 'sku', 'offers', 'numbers'])
})

test('the product rule resolves a relative offer URL against the page', () => {
  const product = runRule('https://shop.test/p/1', [
    { hasVariant: [variant('two', '/p/2'), variant('one', '/p/1')] }
  ])
  assert.equal(product.name, 'one')
})

test('the product rule never matches an offer URL that is not a string', () => {
  const product = runRule('https://shop.test/p/1', [
    { name: 'array', offers: { url: ['https://shop.test/p/1'] } },
    { name: 'other', offers: { url: 'https://shop.test/p/2' } }
  ])
  assert.equal(product, null)
})

test('the product rule names the variant when the offer URL has another parameter', () => {
  const product = runRule('https://shop.test/p?variant=2', [
    {
      hasVariant: [
        variant('one', 'https://shop.test/p?variant=1&utm_source=x'),
        variant('two', 'https://shop.test/p?variant=2&utm_source=x')
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule names the variant when each offer URL adds its own parameter', () => {
  const product = runRule('https://shop.test/p?variant=2', [
    {
      hasVariant: [
        variant('one', 'https://shop.test/p?variant=1&size=s'),
        variant('two', 'https://shop.test/p?variant=2&size=m')
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule treats a missing query value as its own offer', () => {
  const offers = [
    {
      name: 'Shirt',
      hasVariant: [
        { name: 'default', offers: { url: 'https://shop.test/p', price: 10 } },
        {
          name: 'blue',
          offers: { url: 'https://shop.test/p?variant=blue', price: 12 }
        }
      ]
    }
  ]
  assert.equal(runRule('https://shop.test/p', offers).name, 'default')
  assert.equal(runRule('https://shop.test/p?variant=blue', offers).name, 'blue')
})

test('the product rule lists every variant when the page only repeats a shared parameter', () => {
  const product = runRule('https://shop.test/p?currency=EUR', [
    {
      name: 'Shirt',
      offers: {
        lowPrice: 1,
        priceCurrency: 'EUR',
        offers: [
          { url: 'https://shop.test/p?variant=1&currency=EUR', price: 1 },
          { url: 'https://shop.test/p?variant=2&currency=EUR', price: 2 }
        ]
      }
    }
  ])
  assert.equal(product.offers.lowPrice, 1)
  assert.equal(product.offers.offers.length, 2)
})

test('the product rule ignores tracking params next to the variant param', () => {
  const product = runRule('https://shop.test/p?utm_source=x&variant=2', [
    {
      hasVariant: [
        variant('one', 'https://shop.test/p?variant=1'),
        variant('two', 'https://shop.test/p?variant=2')
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule resolves offers referenced by @id in @graph', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      '@graph': [
        {
          '@type': 'Product',
          name: 'solo',
          sku: 'S1',
          offers: { '@id': '#offer' }
        },
        { '@type': 'Offer', '@id': '#offer', price: 5, priceCurrency: 'EUR' }
      ]
    }
  ])
  assert.equal(product.name, 'solo')
  assert.equal(product.offers.price, 5)
  assert.equal(product.offers.priceCurrency, 'EUR')
})

test('the product rule matches the page through referenced offers', () => {
  const product = runRule('https://shop.test/p/2', [
    {
      '@graph': [
        { name: 'one', offers: [{ '@id': '#o1' }] },
        { name: 'two', offers: [{ '@id': '#o2' }] }
      ]
    },
    { '@id': '#o1', url: 'https://shop.test/p/1', price: 1 },
    { '@id': '#o2', url: 'https://shop.test/p/2', price: 2 }
  ])
  assert.equal(product.name, 'two')
  assert.equal(product.offers[0].price, 2)
})

test('the product rule resolves offers referenced inside an aggregate offer', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      '@graph': [
        {
          name: 'solo',
          offers: { '@type': 'AggregateOffer', offers: [{ '@id': '#o1' }] }
        },
        { '@id': '#o1', price: 7 }
      ]
    }
  ])
  assert.equal(product.offers.offers[0].price, 7)
})

test('the product rule survives an aggregate offer that references itself', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      '@graph': [
        { name: 'solo', offers: { '@id': '#o1' } },
        {
          '@type': ['Thing', 'AggregateOffer'],
          '@id': '#o1',
          lowPrice: 7,
          offers: { '@id': '#o1' }
        }
      ]
    }
  ])
  assert.equal(product.offers.lowPrice, 7)
})

test('the product rule reads variants referenced by @id once', () => {
  const product = runRule('https://shop.test/p?variant=2', [
    {
      '@graph': [
        { name: 'Group', hasVariant: [{ '@id': '#v1' }, { '@id': '#v2' }] },
        { '@id': '#v1', ...variant('one', 'https://shop.test/p?variant=1') },
        { '@id': '#v2', ...variant('two', 'https://shop.test/p?variant=2') }
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule never answers with a sibling when the selected variant has no offer URL', () => {
  for (const url of ['https://shop.test/p?variant=1', 'https://shop.test/p']) {
    const product = runRule('https://shop.test/p?ref=mail', [
      {
        name: 'Group',
        hasVariant: [
          variant('linked', url),
          { name: 'unlinked', offers: { price: 99 } }
        ]
      }
    ])
    assert.equal(product.name, 'Group')
    assert.deepEqual(offeredNames(product), ['linked', 'unlinked'])
  }
})

test('the product rule returns null when the page names a variant no offer has', () => {
  const siblings = [
    variant('one', 'https://shop.test/p?variant=1'),
    variant('two', 'https://shop.test/p?variant=2')
  ]
  const href = 'https://shop.test/p?variant=3'
  assert.equal(runRule(href, [{ hasVariant: siblings }]), null)
  assert.equal(runRule(href, [{ hasVariant: siblings.slice(0, 1) }]), null)
  assert.equal(runRule(href, [siblings[0]]), null)
  assert.equal(
    runRule(href, [
      { hasVariant: [variant('default', 'https://shop.test/p'), siblings[1]] }
    ]),
    null
  )
})

test('the product rule lists variants that all share the page URL', () => {
  const product = runRule('https://shop.test/p', [
    {
      name: 'Shirt',
      hasVariant: [
        variant('S', 'https://shop.test/p'),
        variant('M', 'https://shop.test/p')
      ]
    }
  ])
  assert.deepEqual(offeredNames(product), ['S', 'M'])
})

test('the product rule lists the variants of one group without offer URLs', () => {
  const unlinked = name => ({ name, offers: { price: 10 } })
  const product = runRule('https://shop.test/p', [
    { name: 'Shirt', hasVariant: [unlinked('S'), unlinked('M')] }
  ])
  assert.equal(product.name, 'Shirt')
  assert.deepEqual(offeredNames(product), ['S', 'M'])
})

test('the product rule lists the variants on the page of their group', () => {
  const group = {
    name: 'Shirt',
    url: 'https://shop.test/shirt',
    hasVariant: [
      variant('S', 'https://shop.test/shirt-s'),
      variant('M', 'https://shop.test/shirt-m')
    ]
  }
  assert.deepEqual(
    offeredNames(runRule('https://shop.test/shirt?ref=x', [group])),
    ['S', 'M']
  )
  assert.equal(runRule('https://shop.test/other', [group]), null)
})

test('the product rule leaves out the seller, shipping and return policy', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      name: 'solo',
      offers: {
        price: 5,
        availability: 'InStock',
        seller: { name: 'Shop' },
        shippingDetails: { shippingRate: { value: 2.99 } },
        hasMerchantReturnPolicy: { merchantReturnDays: 14 }
      }
    }
  ])
  assert.deepEqual(product.offers, {
    price: 5,
    availability: 'InStock'
  })
})

test('the product rule keeps only the offer of the variant on the page', () => {
  const offers = [1, 2].map(id => ({
    url: `https://shop.test/p?variant=${id}`,
    price: id
  }))
  const solo = { name: 'solo', offers }
  const prices = href => runRule(href, [solo]).offers.map(({ price }) => price)
  assert.deepEqual(prices('https://shop.test/p?variant=2'), [2])
  assert.deepEqual(prices('https://shop.test/p'), [1, 2])
})

test('the product rule matches a variant by its own url when the offer has none', () => {
  const product = runRule('https://shop.test/p/2', [
    {
      hasVariant: [
        { name: 'one', url: 'https://shop.test/p/1', offers: { price: 1 } },
        { name: 'two', url: 'https://shop.test/p/2', offers: { price: 2 } }
      ]
    }
  ])
  assert.equal(product.name, 'two')
})

test('the product rule groups products linked by isVariantOf', () => {
  const member = (name, id) => ({
    ...variant(name, `https://shop.test/p?variant=${id}`),
    isVariantOf: { '@id': '#group' }
  })
  const product = runRule('https://shop.test/p', [
    {
      '@graph': [
        { '@id': '#group', name: 'Group' },
        member('one', 1),
        member('two', 2)
      ]
    }
  ])
  assert.equal(product.name, 'Group')
  assert.deepEqual(offeredNames(product), ['one', 'two'])
})

test('the product rule leaves room for a long page URL under the API limit', () => {
  const API_URL_LIMIT = 8192
  const LONG_PAGE_URL = 2048
  const encoded = new URLSearchParams({ 'data.product.evaluate': PRODUCT_RULE })
  assert.ok(encoded.toString().length + LONG_PAGE_URL < API_URL_LIMIT)
})

test('the product rule trusts the variant whose offer URL is exactly the page', () => {
  const product = runRule('https://shop.test/p', [
    {
      hasVariant: [
        variant('default', 'https://shop.test/p'),
        { name: 'unlinked', offers: { price: 99 } }
      ]
    }
  ])
  assert.equal(product.name, 'default')
})

test('the product rule lists variants sharing the page URL with their parent', () => {
  const url = 'https://shop.test/p'
  const product = runRule(url, [
    {
      name: 'Shirt',
      offers: { url, lowPrice: 1 },
      hasVariant: [variant('S', url), variant('M', url)]
    }
  ])
  assert.deepEqual(offeredNames(product), ['S', 'M'])
})

test('the product rule names a nameless variant after its group', () => {
  const product = runRule('https://shop.test/p/1', [
    { name: 'Shirt', hasVariant: variant(undefined, 'https://shop.test/p/1') }
  ])
  assert.equal(product.name, 'Shirt')
})

test('the product rule keeps what surrounds each number on the page', () => {
  const product = runRule(
    'https://shop.test/p/1',
    [{ name: 'solo', offers: { price: 49.99 } }],
    'was 89,99 €, and no other price here'
  )
  assert.equal(product.numbers.length, 1)
  assert.match(product.numbers[0], /89,99 €/)
})
test('the product rule still reads the product when the page has no number', () => {
  const product = runRule(
    'https://shop.test/p/1',
    [{ name: 'solo', offers: { price: 5 } }],
    'sold out'
  )
  assert.equal(product.name, 'solo')
  assert.deepEqual(product.numbers, [])
})

test('the product rule still reads the product when the page has no body', () => {
  const product = runRule(
    'https://shop.test/p/1',
    [{ name: 'solo', offers: { price: 5 } }],
    '',
    null
  )
  assert.equal(product.name, 'solo')
  assert.equal(product.offers.price, 5)
  assert.deepEqual(product.numbers, [])
})

test('the product rule keeps the nested offer the page URL names', () => {
  const group = {
    name: 'Shirt',
    offers: {
      '@type': 'AggregateOffer',
      lowPrice: 1,
      highPrice: 2,
      offers: [
        { url: 'https://shop.test/p?variant=1', price: 1 },
        { url: 'https://shop.test/p?variant=2', price: 2 }
      ]
    }
  }
  const named = runRule('https://shop.test/p?variant=2', [group])
  assert.equal(named.offers.price, 2)
  assert.equal(named.offers.lowPrice, undefined)
  const both = runRule('https://shop.test/p?variant=2', [
    {
      name: 'Shirt',
      offers: {
        lowPrice: 2,
        offers: [
          { url: 'https://shop.test/p?variant=2', price: 2 },
          { url: 'https://shop.test/p?variant=2', price: 3 },
          { url: 'https://shop.test/p?variant=1', price: 1 }
        ]
      }
    }
  ])
  assert.deepEqual(
    both.offers.map(({ price }) => price),
    [2, 3]
  )
  const unnamed = runRule('https://shop.test/p', [group])
  assert.equal(unnamed.offers.lowPrice, 1)
  assert.equal(unnamed.offers.offers.length, 2)
})
