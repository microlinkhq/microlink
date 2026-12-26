'use strict'

import test from 'ava'

import mql from '@microlink/mql'

test('url without query params', t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com'))
})

test('apiKey', t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { apiKey: 'foobar' }))
})

test('flatten options', t => {
  t.snapshot(
    mql.getApiUrl('https://kikobeats.com', { overlay: { browser: 'dark' } })
  )
})

test("don't pass null", t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { colorScheme: undefined }))
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { colorScheme: null }))
})

test("don't pass undefined", t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { colorScheme: undefined }))
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { colorScheme: null }))
})

test('brand sends brand=true', t => {
  const [apiUrl] = mql.getApiUrl('https://stripe.com', { brand: true })
  t.is(new URL(apiUrl).searchParams.get('brand'), 'true')
})

test('an empty brand selection requests every group', t => {
  const [apiUrl] = mql.getApiUrl('https://stripe.com', { brand: {} })
  t.is(new URL(apiUrl).searchParams.get('brand'), 'true')
})

test('a brand object with no set groups requests every group', t => {
  const [apiUrl] = mql.getApiUrl('https://stripe.com', {
    brand: { logo: undefined }
  })
  t.is(new URL(apiUrl).searchParams.get('brand'), 'true')
})

test('a brand array is not a group selection', t => {
  const [apiUrl] = mql.getApiUrl('https://stripe.com', { brand: [] })
  t.is(new URL(apiUrl).searchParams.get('brand'), null)
})

test('brand false stays off', t => {
  const [apiUrl] = mql.getApiUrl('https://stripe.com', { brand: false })
  t.is(new URL(apiUrl).searchParams.get('brand'), 'false')
})

test('brand groups nest under brand', t => {
  const [apiUrl] = mql.getApiUrl('https://stripe.com', {
    brand: { logo: false, components: false }
  })
  const { searchParams } = new URL(apiUrl)
  t.is(searchParams.get('brand.logo'), 'false')
  t.is(searchParams.get('brand.components'), 'false')
  t.is(searchParams.get('brand'), null)
})

test('timeout', t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { timeout: 15000 }))
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { timeout: 28000 }))
})

test('waitUntil', t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { waitUntil: 'load' }))
  t.snapshot(
    mql.getApiUrl('https://kikobeats.com', {
      waitUntil: ['load', 'networkidle0']
    })
  )
})

test('undefined', t => {
  t.snapshot(mql.getApiUrl('https://kikobeats.com', { waitUntil: undefined }))
  t.snapshot(
    mql.getApiUrl('https://kikobeats.com', {
      screenshot: { element: '#screenshot', type: undefined }
    })
  )
})

test('embed resolves the response as binary', t => {
  const [, fetchOpts] = mql.getApiUrl('https://kikobeats.com', {
    screenshot: true,
    embed: 'screenshot.url'
  })
  t.is(fetchOpts.responseType, 'arrayBuffer')
})

test('stream resolves the response as binary', t => {
  const [, fetchOpts] = mql.getApiUrl('https://kikobeats.com', {
    screenshot: true,
    stream: 'screenshot'
  })
  t.is(fetchOpts.responseType, 'arrayBuffer')
})

const networkParams = options => {
  const [apiUrl] = mql.getApiUrl('https://example.com', options)
  return [...new URL(apiUrl).searchParams].filter(([key]) =>
    key.startsWith('network')
  )
}

test('network repeats the parameter once per pattern', t => {
  const products = 'https://shop.com/api/products/*?ids=1,2'
  const stock = 'https://shop.com/api/stock/*'
  t.deepEqual(networkParams({ network: products }), [['network', products]])
  t.deepEqual(networkParams({ network: [products, stock] }), [
    ['network', products],
    ['network', stock]
  ])
})

test('an empty network list is sent, so the API can refuse it', t => {
  t.deepEqual(networkParams({ network: [] }), [['network', '']])
})

test('network is not sent when it is not set', t => {
  t.deepEqual(networkParams({}), [])
  t.deepEqual(networkParams({ network: undefined }), [])
  t.deepEqual(networkParams({ network: null }), [])
})

test('network next to a function keeps its shape as an argument', t => {
  t.deepEqual(networkParams({ function: 'code', network: ['a'] }), [
    ['network.0', 'a']
  ])
})

test('an unset function leaves network as a parameter', t => {
  t.deepEqual(networkParams({ function: undefined, network: ['a'] }), [
    ['network', 'a']
  ])
  t.deepEqual(networkParams({ function: null, network: ['a'] }), [
    ['network', 'a']
  ])
})
