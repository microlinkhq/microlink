import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { extract, PRODUCT_RULE } from '../src/tools/extract.js'

const runRule = (href, scripts) =>
  vm.runInNewContext(PRODUCT_RULE, {
    URL,
    location: { href },
    document: {
      querySelectorAll: () =>
        scripts.map(script => ({
          textContent:
            typeof script === 'string' ? script : JSON.stringify(script)
        }))
    }
  })

const variant = (name, url) => ({ name, offers: { url, price: 10 } })

test('the extract description carries the product rule as is', () => {
  let description
  extract({
    registerTool: (name, config) => {
      description = config.description
    }
  })
  assert.ok(description.endsWith(PRODUCT_RULE))
})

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

test('the product rule returns null when the path matches several variants', () => {
  const product = runRule('https://shop.test/p?ref=mail', [
    {
      hasVariant: [
        variant('one', 'https://shop.test/p?variant=1'),
        variant('two', 'https://shop.test/p?variant=2')
      ]
    }
  ])
  assert.equal(product, null)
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

test('the product rule returns name, sku and offers only', () => {
  const product = runRule('https://shop.test/p/1', [
    {
      name: 'solo',
      sku: 'S1',
      description: 'x'.repeat(5000),
      offers: { price: 5 }
    }
  ])
  assert.deepEqual(Object.keys(product), ['name', 'sku', 'offers'])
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
