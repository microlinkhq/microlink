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
