'use strict'

import { createRequire } from 'module'
import { listen } from 'async-listen'
import http from 'http'
import test from 'ava'

import mql from '@microlink/mql'

import '../../dist/index.umd.js'

const builds = {
  esm: mql,
  cjs: createRequire(import.meta.url)('@microlink/mql'),
  umd: globalThis.mql
}

const TARGET = 'https://someone:pass_site_0001@example.com/a/@b?c=d'

const API_KEY = 'ml_key_0002'

const PROXY = 'http://customer:p%40ss+prox_0003@proxy.test:8080'

const CREDENTIAL_QUERY = {
  apikey: 'ml_query_0004',
  headers: {
    cookie: 'theme=dark; session=sess/query+0005==',
    authorization: 'Bearer tok_query_0006'
  },
  proxy: PROXY
}

const SECRETS = [
  'pass_site_0001',
  API_KEY,
  'p%40ss+prox_0003',
  'p@ss+prox_0003',
  'ml_query_0004',
  'sess/query+0005==',
  'tok_query_0006'
]

const decodings = text => {
  const spellings = [text]
  for (let times = 0; times < 3; times++) {
    spellings.push(
      spellings
        .at(-1)
        .replace(/%[0-7][0-9a-f]/gi, escaped => decodeURIComponent(escaped))
    )
  }
  return spellings.flatMap(spelling => [
    spelling,
    spelling.replaceAll('+', ' ')
  ])
}

const leaked = value => {
  const spellings = decodings(
    typeof value === 'string' ? value : JSON.stringify(value)
  )
  return SECRETS.filter(secret =>
    spellings.some(spelling => spelling.includes(secret))
  )
}

const serveJson = async (t, toAnswer) => {
  const server = http.createServer((req, res) => {
    const { headers, ...body } = toAnswer(req)
    res.writeHead(400, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(body))
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  return (await listen(server)).toString()
}

const REFUSED = {
  status: 'fail',
  code: 'EINVALQUERY',
  message: 'The request has been not processed.',
  data: { proxy: 'The `proxy` is not valid.', retries: 2, hints: [null, true] },
  more: 'https://microlink.io/einvalquery'
}

const askWith = (t, client, url, opts) =>
  t.throwsAsync(client(url, opts, { retry: 0 }), {
    instanceOf: client.MicrolinkError
  })

for (const [build, client] of Object.entries(builds)) {
  test(`${build} › a JSON error keeps the credentials of the request out of its url`, async t => {
    const endpoint = await serveJson(t, () => REFUSED)

    const error = await askWith(t, client, TARGET, {
      endpoint,
      apiKey: API_KEY,
      ...CREDENTIAL_QUERY
    })

    t.deepEqual(leaked(error), [])
    t.is(error.code, 'EINVALQUERY')
    t.is(error.status, 'fail')
    t.is(error.description, REFUSED.message)
    t.deepEqual(error.data, REFUSED.data)
    t.is(error.more, REFUSED.more)
  })

  test(`${build} › the masked url still says what was asked`, async t => {
    const endpoint = await serveJson(t, () => REFUSED)

    const error = await askWith(t, client, TARGET, {
      endpoint,
      filter: 'a b,c+d',
      ...CREDENTIAL_QUERY
    })

    const { origin, pathname, searchParams } = new URL(error.url)
    t.is(origin, new URL(endpoint).origin)
    t.is(pathname, '/')
    t.deepEqual(Object.fromEntries(searchParams), {
      url: 'https://%5Bredacted%5D@example.com/a/@b?c=d',
      filter: 'a b,c+d',
      apikey: '[redacted]',
      'headers.cookie': '[redacted]',
      'headers.authorization': '[redacted]',
      proxy: '[redacted]'
    })
  })

  test(`${build} › a JSON error that echoes the credentials gets none of them`, async t => {
    const endpoint = await serveJson(t, req => {
      const query = Object.fromEntries(
        new URL(req.url, 'http://localhost').searchParams
      )
      const echoed = `${JSON.stringify(query)} ${req.headers['x-api-key']}`
      return {
        ...REFUSED,
        message: echoed,
        data: { proxy: echoed, nested: [{ url: req.url }] },
        more: `https://microlink.io/${query.apikey}`,
        headers: { 'x-request-id': query.apikey }
      }
    })

    const error = await askWith(t, client, TARGET, {
      endpoint,
      apiKey: API_KEY,
      ...CREDENTIAL_QUERY
    })

    t.deepEqual(leaked(error), [])
    t.deepEqual(leaked(error.message), [])
    t.is(error.headers['x-request-id'], '[redacted]')
    t.true(error.data.proxy.includes('[redacted]'))
  })
}

test('a JSON error with no credentials keeps its url as sent', async t => {
  const endpoint = await serveJson(t, () => REFUSED)

  const error = await askWith(t, mql, 'https://example.com/a b?c=d&e', {
    endpoint,
    proxy: { location: 'es' }
  })

  t.is(
    error.url,
    `${endpoint}?url=https%3A%2F%2Fexample.com%2Fa+b%3Fc%3Dd%26e&proxy.location=es`
  )
})

for (const url of [
  'ftp://someone:pass_site_0001@example.com',
  'someone:pass_site_0001@example.com'
]) {
  test(`the password of the refused target ${url} is not in the error`, async t => {
    const error = await askWith(t, mql, url)

    t.is(error.code, 'EINVALURLCLIENT')
    t.deepEqual(leaked(error), [])
    t.deepEqual(leaked(error.message), [])
    t.true(error.url.endsWith('@example.com'))
  })
}

test('an error built for a target with a password masks it', t => {
  const { url } = new mql.MicrolinkError({
    code: 'EDETACHPENDING',
    message: 'still pending',
    url: TARGET
  })

  t.is(url, 'https://%5Bredacted%5D@example.com/a/@b?c=d')
})

test('an error with no url gets none', t => {
  t.false('url' in new mql.MicrolinkError({ message: 'no url' }))
})

test('fetchFromApi takes a URL instance', async t => {
  const endpoint = await serveJson(t, () => REFUSED)

  const error = await t.throwsAsync(
    mql.fetchFromApi(new URL(`${endpoint}?apikey=ml_query_0004`), {
      retry: 0,
      responseType: 'json'
    }),
    { instanceOf: mql.MicrolinkError }
  )

  t.is(error.code, 'EINVALQUERY')
  t.deepEqual(leaked(error), [])
})

test('a URL instance that gets no answer is still a MicrolinkError', async t => {
  const error = await t.throwsAsync(
    mql.fetchFromApi(new URL('http://127.0.0.1:1/?apikey=ml_query_0004'), {
      retry: 0
    }),
    { instanceOf: mql.MicrolinkError }
  )

  t.is(error.code, 'EFATALCLIENT')
  t.is(error.url, 'http://127.0.0.1:1/?apikey=%5Bredacted%5D')
})
