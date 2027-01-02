'use strict'

import test from 'ava'

import createRedact from '../src/redact.js'

const API_URL = 'https://api.microlink.io/'

const redact = (text, { headers, url = API_URL } = {}) =>
  createRedact([{ headers, url }])(text)

const withParam = (name, value) =>
  `${API_URL}?${new URLSearchParams({ url: 'https://example.com', [name]: value })}`

for (const name of [
  'x-api-key',
  'X-Api-Key',
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-header-x-auth-token',
  'headers.cookie'
]) {
  test(`the ${name} header is redacted`, t => {
    const headers = { [name]: 'secret_0001' }

    t.is(redact('a secret_0001 b', { headers }), 'a [redacted] b')
  })
}

for (const name of [
  'apikey',
  'apiKey',
  'api_key',
  'x-api-key',
  'headers.cookie',
  'x-api-header-cookie'
]) {
  test(`the ${name} query parameter is redacted`, t => {
    const url = withParam(name, 'secret_0001')

    t.is(redact('a secret_0001 b', { url }), 'a [redacted] b')
  })
}

test('a header and a query parameter that carry no credential are kept', t => {
  const headers = { 'user-agent': 'secret_0001', accept: undefined }
  const url = withParam('filter', 'secret_0002')

  t.is(
    redact('secret_0001 secret_0002 undefined', { headers, url }),
    'secret_0001 secret_0002 undefined'
  )
})

test('a credential header with no value redacts nothing', t => {
  const headers = { 'x-api-key': undefined, cookie: null }

  t.is(redact('undefined null', { headers }), 'undefined null')
})

test('a Headers instance is read like an object', t => {
  const headers = new Headers({ Cookie: 'secret_0001' })

  t.is(redact('secret_0001', { headers }), '[redacted]')
})

test('a value is redacted as it was sent, without its padding', t => {
  const headers = { cookie: '  id_0001  ' }

  t.is(redact('<id_0001>', { headers }), '<[redacted]>')
})

const SPECIAL = 'key one/two=three'

for (const [spelling, echoed] of Object.entries({
  raw: SPECIAL,
  'percent encoded': encodeURIComponent(SPECIAL),
  'form encoded': 'key+one%2Ftwo%3Dthree'
})) {
  test(`a ${spelling} credential is redacted`, t => {
    const url = withParam('apikey', SPECIAL)

    t.is(redact(`<${echoed}>`, { url }), '<[redacted]>')
  })
}

for (const [name, value, echoed] of [
  ['the token of an authorization', 'Bearer token_0001', 'token_0001'],
  ['a padded token', 'Bearer dG9rZW4wMQ==', 'dG9rZW4wMQ=='],
  ['the value of a cookie', 'a=1; session=value_0001; b=2', 'value_0001'],
  ['a whole cookie pair', 'a=1; session=value_0001', 'session=value_0001']
]) {
  test(`${name} is redacted on its own`, t => {
    const headers = { authorization: value }

    t.is(redact(`<${echoed}>`, { headers }), '<[redacted]>')
  })
}

test('a short part of a credential is kept', t => {
  const headers = { cookie: 'session=value_0001; theme=dark' }

  t.is(redact('Bearer dark theme', { headers }), 'Bearer dark theme')
})

test('a value too short to be a credential is kept', t => {
  const headers = { cookie: 'abc' }

  t.is(redact('abc abcd', { headers }), 'abc abcd')
  t.is(redact('abc abcd', { headers: { cookie: 'abcd' } }), 'abc [redacted]')
})

test('a credential inside a longer one leaves nothing of the longer', t => {
  const headers = { 'x-api-key': 'key_0001', cookie: 'key_0001_and_more' }

  t.is(redact('key_0001_and_more', { headers }), '[redacted]')
})

for (const [spelling, echoed] of Object.entries({
  'as written': 'p%40ss_0001',
  decoded: 'p@ss_0001'
})) {
  test(`a proxy password is redacted ${spelling}`, t => {
    const proxy = 'http://user:p%40ss_0001@proxy.test:8080'
    const url = withParam('proxy', proxy)

    t.is(redact(`<${echoed}>`, { url }), '<[redacted]>')
    t.is(redact(proxy, { url }), '[redacted]')
  })
}

test('a proxy with no password and other urls are kept', t => {
  const proxied = withParam('proxy', 'http://proxy.test:8080')
  const asked = withParam('url', 'http://user:secret_0001@site.test')

  t.is(
    redact('http://proxy.test:8080', { url: proxied }),
    'http://proxy.test:8080'
  )
  t.is(redact('secret_0001', { url: asked }), 'secret_0001')
  t.is(
    redact('de', { url: withParam('proxy.location', 'de') }),
    'de'
  )
})

for (const headers of [undefined, null]) {
  test(`${headers} headers redact nothing`, t => {
    t.is(redact('a b', { headers }), 'a b')
  })
}

test('a credential with a lone surrogate is redacted as sent', t => {
  const headers = { cookie: 'id_0001\uD800' }

  t.is(redact('<id_0001\uD800>', { headers }), '<[redacted]>')
})

test('a proxy password with a malformed escape is redacted', t => {
  const url = withParam('proxy', 'http://user:p%zz_0001@proxy.test:8080')

  t.is(redact('<p%zz_0001>', { url }), '<[redacted]>')
})

test('tuple headers are read as name and value', t => {
  const headers = [
    ['accept', 'text/html'],
    ['Cookie', 'secret_0001']
  ]

  t.is(redact('text/html secret_0001', { headers }), 'text/html [redacted]')
})

test('a JSON encoded credential is redacted', t => {
  const headers = { cookie: 'a="secret_0001"' }
  const echoed = JSON.stringify(headers)

  t.is(redact(echoed, { headers }), '{"cookie":"[redacted]"}')
})
