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

const MESSAGE_MAX_LENGTH = 1_000

const HTML = '<html><body>blocked</body></html>'

const VALID = { status: 'success', data: { title: 'café' } }

const serve = async (
  t,
  { statusCode = 200, contentType = 'text/html', body = '' }
) => {
  const server = http.createServer((req, res) => {
    res.writeHead(statusCode, {
      'content-type': contentType,
      'x-answered-by': 'proxy'
    })
    res.end(body)
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  return (await listen(server)).toString()
}

const CREDENTIAL_HEADERS = {
  'X-API-KEY': 'ml_key_0001',
  Authorization: 'Bearer tok_auth_0002',
  'Proxy-Authorization': 'Basic cHJveHk6MDAwMw==',
  Cookie: 'theme=dark; session=sess_cook_0004',
  'x-api-header-x-auth-token': 'tok_fwd_0005',
  'x-api-header-cookie': 'session=sess_fwd_0006'
}

const CREDENTIAL_QUERY = {
  apikey: 'ml_query_0007',
  headers: { cookie: 'session=sess_query_0008' },
  proxy: 'http://user:pass_prox_0009@proxy.test:8080'
}

const SECRETS = [
  'ml_key_0001',
  'tok_auth_0002',
  'cHJveHk6MDAwMw==',
  'sess_cook_0004',
  'tok_fwd_0005',
  'sess_fwd_0006',
  'ml_query_0007',
  'sess_query_0008',
  'pass_prox_0009'
]

const serveEcho = async (t, statusCode) => {
  const server = http.createServer((req, res) => {
    res.writeHead(statusCode, { 'content-type': 'text/html' })
    res.end(
      `<html>${SECRETS.filter(secret =>
        decodeURIComponent(
          `${req.url} ${JSON.stringify(req.headers)}`
        ).includes(secret)
      ).join(' ')} ${req.url}</html>`
    )
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  return (await listen(server)).toString()
}

const request = (client, endpoint, gotOpts) =>
  client('https://example.com', { endpoint }, { retry: 0, ...gotOpts })

const requestError = async (t, client, answer, gotOpts) => {
  const endpoint = await serve(t, answer)
  const error = await t.throwsAsync(request(client, endpoint, gotOpts), {
    instanceOf: client.MicrolinkError
  })
  return { error, endpoint }
}

for (const [build, client] of Object.entries(builds)) {
  test(`${build} › a 200 HTML body says who answered`, async t => {
    const { error, endpoint } = await requestError(t, client, { body: HTML })

    t.is(error.name, 'MicrolinkError')
    t.is(error.code, 'EFATALCLIENT')
    t.is(error.status, 'error')
    t.is(error.more, 'https://microlink.io/efatalclient')
    t.is(error.statusCode, 200)
    t.is(error.headers['content-type'], 'text/html')
    t.is(error.headers['x-answered-by'], 'proxy')
    t.is(error.url, `${endpoint}?url=https%3A%2F%2Fexample.com`)
    t.deepEqual(error.data, { url: HTML })
    t.is(error.description, HTML)
    t.is(error.message, `EFATALCLIENT, ${HTML}`)
    t.is(error.cause.name, 'SyntaxError')
  })

  for (const [name, answer] of Object.entries({
    'an empty body': { contentType: 'application/json' },
    'a 204': { statusCode: 204 }
  })) {
    test(`${build} › ${name} keeps the status and headers`, async t => {
      const { error } = await requestError(t, client, answer)

      t.is(error.code, 'EFATALCLIENT')
      t.is(error.statusCode, answer.statusCode ?? 200)
      t.is(error.headers['x-answered-by'], 'proxy')
      t.is(error.description, 'Unexpected end of JSON input')
      t.is(error.cause.name, 'SyntaxError')
    })
  }

  test(`${build} › truncated JSON keeps the raw body`, async t => {
    const body = '{"status":"success","data":{"title":"ca'
    const { error } = await requestError(t, client, {
      contentType: 'application/json',
      body
    })

    t.is(error.code, 'EFATALCLIENT')
    t.is(error.statusCode, 200)
    t.is(error.data.url, body)
    t.is(error.cause.name, 'SyntaxError')
  })

  test(`${build} › the message is bounded and the body is whole`, async t => {
    const body = `<html>${'a'.repeat(5 * 1024 * 1024)}</html>`
    const { error } = await requestError(t, client, { body })

    t.is(error.description, `${body.slice(0, MESSAGE_MAX_LENGTH)}…`)
    t.is(error.message, `EFATALCLIENT, ${error.description}`)
    t.is(error.data.url, body)
  })

  test(`${build} › a body as long as the limit is not cut`, async t => {
    const body = '<'.repeat(MESSAGE_MAX_LENGTH)
    const { error } = await requestError(t, client, { body })

    t.is(error.description, body)
  })

  test(`${build} › a valid JSON answer is unchanged`, async t => {
    const endpoint = await serve(t, {
      contentType: 'application/json',
      body: `\uFEFF${JSON.stringify(VALID)}`
    })

    const { response, ...payload } = await request(client, endpoint)

    t.deepEqual(payload, VALID)
    t.deepEqual(response.body, VALID)
    t.is(response.statusCode, 200)
    t.is(response.headers.get('x-answered-by'), 'proxy')
  })

  test(`${build} › arrayBuffer gets the bytes of a non-JSON body`, async t => {
    const endpoint = await serve(t, { body: HTML })

    const { body } = await request(client.arrayBuffer, endpoint)

    t.is(new TextDecoder().decode(body), HTML)
  })

  test(`${build} › responseType text gets a non-JSON body`, async t => {
    const endpoint = await serve(t, { body: HTML })

    const { response } = await request(client, endpoint, {
      responseType: 'text'
    })

    t.is(response.body, HTML)
  })

  test(`${build} › a non-2xx non-JSON error keeps the whole body as message`, async t => {
    const body = 'a'.repeat(MESSAGE_MAX_LENGTH + 1)
    const { error } = await requestError(t, client, { statusCode: 502, body })

    t.is(error.statusCode, 502)
    t.is(error.description, body)
    t.is(error.cause.name, 'HTTPError')
  })

  for (const contentType of ['application/json', 'text/html']) {
    test(`${build} › a non-2xx JSON error sent as ${contentType} keeps its code and the request url`, async t => {
      const body = JSON.stringify({
        status: 'fail',
        code: 'EAUTH',
        url: 'https://elsewhere.test'
      })
      const { error, endpoint } = await requestError(t, client, {
        statusCode: 401,
        contentType,
        body
      })

      t.is(error.code, 'EAUTH')
      t.is(error.url, `${endpoint}?url=https%3A%2F%2Fexample.com`)
    })
  }

  test(`${build} › parseJson still parses the answer`, async t => {
    const endpoint = await serve(t, {
      contentType: 'application/json',
      body: JSON.stringify(VALID)
    })

    const { data } = await request(client, endpoint, {
      parseJson: (text, { request, response }) => ({
        data: [text.length, new URL(request.url).host, response.status]
      })
    })

    t.deepEqual(data, [
      JSON.stringify(VALID).length,
      new URL(endpoint).host,
      200
    ])
  })

  test(`${build} › a parseJson that throws keeps its error and the body`, async t => {
    const body = JSON.stringify(VALID)
    const cause = new TypeError('not the expected shape')
    const { error } = await requestError(
      t,
      client,
      { contentType: 'application/json', body },
      {
        parseJson: () => {
          throw cause
        }
      }
    )

    t.is(error.code, 'EFATALCLIENT')
    t.is(error.statusCode, 200)
    t.is(error.data.url, body)
    t.is(error.cause, cause)
  })

  for (const [name, cause] of Object.entries({
    'a frozen error': Object.freeze(new TypeError('frozen')),
    'a string': 'not the expected shape',
    null: null,
    undefined
  })) {
    test(`${build} › a parseJson that throws ${name} keeps the status`, async t => {
      const body = JSON.stringify(VALID)
      const { error } = await requestError(
        t,
        client,
        { contentType: 'application/json', body },
        {
          parseJson: () => {
            throw cause
          }
        }
      )

      t.is(error.statusCode, 200)
      t.is(error.data.url, body)
      t.is(error.cause, cause || undefined)
    })
  }

  for (const statusCode of [200, 501]) {
    test(`${build} › a ${statusCode} page that echoes the credentials gets none of them in the message`, async t => {
      const endpoint = await serveEcho(t, statusCode)

      const error = await t.throwsAsync(
        client(
          'https://example.com',
          { endpoint, ...CREDENTIAL_QUERY },
          { retry: 0, headers: CREDENTIAL_HEADERS }
        )
      )

      for (const secret of SECRETS) {
        t.true(error.data.url.includes(secret), `${secret} was not echoed`)
        t.false(error.message.includes(secret), `${secret} in message`)
        t.false(error.description.includes(secret), `${secret} in description`)
        t.false(error.url.includes(secret), `${secret} in url`)
      }
      t.true(error.description.includes('[redacted]'))
    })
  }

  test(`${build} › a request that never got an answer keeps credentials out of the url`, async t => {
    const error = await t.throwsAsync(
      client(
        'https://example.com',
        { endpoint: 'http://127.0.0.1:1', ...CREDENTIAL_QUERY },
        { retry: 0, headers: CREDENTIAL_HEADERS }
      )
    )

    t.is(error.code, 'EFATALCLIENT')
    for (const secret of SECRETS) {
      t.false(error.url.includes(secret), `${secret} in url`)
    }
  })

  test(`${build} › a header the request cannot carry is still a MicrolinkError`, async t => {
    const error = await t.throwsAsync(
      client(
        'https://example.com',
        { endpoint: 'http://127.0.0.1:1' },
        { retry: 0, headers: { authorization: 'Bearer line_one\nline_two' } }
      ),
      { instanceOf: client.MicrolinkError }
    )

    t.false(error.message.includes('line_one'))
  })

  test(`${build} › a short header value does not blank the message`, async t => {
    const { error } = await requestError(
      t,
      client,
      { body: HTML },
      { headers: { cookie: 'dy', 'x-api-header-dnt': '1' } }
    )

    t.is(error.description, HTML)
  })

  test(`${build} › an echoed api key is not in the message`, async t => {
    const apiKey = 'ml_secret'
    const body = `<html>${apiKey} ${'a'.repeat(
      MESSAGE_MAX_LENGTH - 20
    )}${apiKey}</html>`
    const endpoint = await serve(t, { body })

    const error = await t.throwsAsync(
      client('https://example.com', { endpoint, apiKey }, { retry: 0 })
    )

    t.false(error.message.includes('ml_'))
    t.false(error.description.includes('ml_'))
    t.true(error.description.startsWith('<html>[redacted] a'))
    t.is(error.data.url, body)
  })

  test(`${build} › the message is not cut inside a character`, async t => {
    const body = `${'a'.repeat(MESSAGE_MAX_LENGTH - 1)}😀`
    const { error } = await requestError(t, client, { body })

    t.is(error.description, `${'a'.repeat(MESSAGE_MAX_LENGTH - 1)}…`)
  })

  test(`${build} › a non-JSON body read with onDownloadProgress is kept`, async t => {
    const { error } = await requestError(
      t,
      client,
      { body: HTML },
      { onDownloadProgress: () => {} }
    )

    t.is(error.statusCode, 200)
    t.is(error.data.url, HTML)
  })
}

test('a response with no url still redacts what the query carried', async t => {
  const error = await t.throwsAsync(
    mql(
      'https://example.com',
      { apikey: 'ml_query_0001' },
      { retry: 0, fetch: async () => new Response('<html>ml_query_0001</html>') }
    )
  )

  t.is(error.description, '<html>[redacted]</html>')
})

test('an endpoint with a password keeps it out of the error', async t => {
  const error = await t.throwsAsync(
    mql(
      'https://example.com',
      { endpoint: 'http://user:pass_endp_0001@127.0.0.1:1' },
      { retry: 0 }
    )
  )

  t.false(error.message.includes('pass_endp_0001'))
  t.false(error.url.includes('pass_endp_0001'))
})

const ECHOED = 'Bearer tok_hook_0001'

const echoAuthorization = async t => {
  const server = http.createServer((req, res) => {
    res.end(`<html>${req.headers.authorization} ${req.url}</html>`)
  })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  return (await listen(server)).toString()
}

for (const [name, gotOpts] of Object.entries({
  'a beforeRequest hook': {
    hooks: {
      beforeRequest: [
        ({ request }) => {
          request.headers.set('authorization', ECHOED)
        }
      ]
    }
  },
  'a fetch of the caller': {
    headers: { authorization: ECHOED },
    fetch: (request, init) => globalThis.fetch(request, init)
  }
})) {
  test(`a credential sent through ${name} is redacted`, async t => {
    const endpoint = await echoAuthorization(t)

    const error = await t.throwsAsync(
      mql('https://example.com', { endpoint }, { retry: 0, ...gotOpts })
    )

    t.is(error.statusCode, 200)
    t.false(error.message.includes('tok_hook_0001'))
  })
}

test('a credential a hook put in the url is redacted', async t => {
  const endpoint = await echoAuthorization(t)

  const error = await t.throwsAsync(
    mql(
      'https://example.com',
      { endpoint },
      {
        retry: 0,
        hooks: {
          beforeRequest: [
            ({ request }) =>
              new Request(`${request.url}&apikey=ml_hook_0002`, request)
          ]
        }
      }
    )
  )

  t.false(error.message.includes('ml_hook_0002'))
  t.false(error.url.includes('ml_hook_0002'))
})
