'use strict'

import test from 'ava'

import redaction from '../src/redact.js'

const { createRedact, redactStrings, redactUrl } = redaction

const API_URL = 'https://api.microlink.io/'

const redact = (text, { headers, url = API_URL } = {}) =>
  createRedact([{ headers, url }])(text)

const masked = (url, headers) =>
  redactUrl(url, createRedact([{ url, headers }]))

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

test('a proxy with no password is kept', t => {
  const proxied = withParam('proxy', 'http://proxy.test:8080')

  t.is(
    redact('http://proxy.test:8080', { url: proxied }),
    'http://proxy.test:8080'
  )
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

test('the password of the target is redacted, the rest of it is kept', t => {
  const target = 'https://user:secret_0001@site.test/a'
  const url = withParam('url', target)

  t.is(redact(target, { url }), 'https://user:[redacted]@site.test/a')
})

test('a token sent as the only userinfo is redacted', t => {
  const url = withParam('proxy', 'http://token_0001@proxy.test:8080')

  t.is(redact('<token_0001>', { url }), '<[redacted]>')
})

test('a long proxy username is redacted on its own, a short one is kept', t => {
  const long = withParam('proxy', 'http://token_0001:render@proxy.test')
  const short = withParam('proxy', 'http://user:secret_0001@proxy.test')

  t.is(redact('<token_0001>', { url: long }), '<[redacted]>')
  t.is(redact('<user>', { url: short }), '<user>')
})

for (const referer of ['https://site.test', 'https://site.test/a?b=value_0001']) {
  test(`the target is kept when the request forwards ${referer} as referer`, t => {
    const target = 'https://site.test/a?b=value_0001&c=d'
    const url = `${API_URL}?${new URLSearchParams({
      url: target,
      'headers.referer': referer
    })}`

    t.is(redact(`The URL ${target}`, { url }), `The URL ${target}`)
    t.is(new URL(masked(url)).searchParams.get('url'), target)
    t.is(
      new URL(masked(url)).searchParams.get('headers.referer'),
      '[redacted]'
    )
  })
}

const paramOf = (url, name) => new URL(masked(url)).searchParams.get(name)

for (const proxy of [
  'http://user:secret_0001@proxy.test:8080',
  'http://user:abc@proxy.test:8080',
  'http://token_0001@proxy.test:8080',
  'http://user:secret/0001@proxy.test:8080',
  'http://user:secret_0001@proxy.test:port',
  'user:secret_0001@proxy.test:8080'
]) {
  for (const name of ['proxy', 'proxy.url']) {
    test(`the url masks ${name}=${proxy}`, t => {
      t.is(paramOf(withParam(name, proxy), name), '[redacted]')
    })
  }
}

test('the url masks a credential param of any length and keeps an empty one', t => {
  t.is(paramOf(withParam('headers.cookie', 'a=1'), 'headers.cookie'), '[redacted]')
  t.is(paramOf(withParam('headers.cookie', ''), 'headers.cookie'), '')
})

test('the url masks a credential header that another param repeats', t => {
  const url = withParam('filter', 'a secret_0001+b')

  t.is(
    masked(url, { 'x-api-key': 'secret_0001' }),
    url.replace('a+secret_0001%2Bb', 'a%20%5Bredacted%5D%2Bb')
  )
})

test('the url masks the userinfo of the endpoint and a credential in its path', t => {
  t.is(
    masked('https://user:abc@api.test/v1/secret_0001/', {
      'x-api-key': 'secret_0001'
    }),
    'https://%5Bredacted%5D@api.test/v1/[redacted]/'
  )
})

test('the url masks the userinfo of a webhook', t => {
  const url = withParam('detach.webhook', 'https://user:abc@hook.test/in')

  t.is(paramOf(url, 'detach.webhook'), 'https://%5Bredacted%5D@hook.test/in')
})

for (const url of [
  'https://api.microlink.io',
  'https://api.microlink.io/',
  'https://api.microlink.io?',
  'https://api.microlink.io/?url=https%3A%2F%2Fx.com%2F%40user%3Fa%3Db&adblock&a=1&a=2&=3&',
  'https://api.microlink.io?url=https://x.com/?a=b@c',
  withParam('proxy.location', 'de'),
  withParam('function', "({ page }) => page.$('a[href=\"x:y@z\"]')"),
  ''
]) {
  test(`the url ${url} is kept as sent`, t => {
    t.is(masked(url), url)
  })
}

const shout = text => text.toUpperCase()

test('every string of a value is redacted in a copy', t => {
  const date = new Date(0)
  const value = { a: 'x', b: [1, null, true, 'y', { c: 'z' }], date, e: [] }
  const before = structuredClone(value)

  t.deepEqual(redactStrings(value, shout), {
    a: 'X',
    b: [1, null, true, 'Y', { c: 'Z' }],
    date,
    e: []
  })
  t.deepEqual(value, before)
  t.is(redactStrings('x', shout), 'X')
  t.is(redactStrings(null, shout), null)
})

test('a value nested deeper than the call stack is redacted', t => {
  const depth = 200_000
  const nested = JSON.parse(`${'['.repeat(depth)}"x"${']'.repeat(depth)}`)

  let leaf = redactStrings(nested, shout)
  while (Array.isArray(leaf)) leaf = leaf[0]

  t.is(leaf, 'X')
})

test('a __proto__ key is redacted as a key of its own', t => {
  const value = JSON.parse('{"__proto__":{"a":"x"}}')

  t.is(JSON.stringify(redactStrings(value, shout)), '{"__proto__":{"a":"X"}}')
})
