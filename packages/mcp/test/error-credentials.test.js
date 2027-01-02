import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { createMicrolinkServer } from '../src/index.js'

const SECRETS = [
  'ml_key_0001',
  'tok_auth_0002',
  'pass_prox_0003',
  'sess_cook_0004',
  'pass_site_0005'
]

const ARGUMENTS = {
  url: 'https://someone:pass_site_0005@example.com',
  apiKey: 'ml_key_0001'
}

const PAGE_ARGUMENTS = {
  proxy: 'http://customer:pass_prox_0003@proxy.test:8080',
  headers: {
    authorization: 'Bearer tok_auth_0002',
    cookie: 'session=sess_cook_0004'
  }
}

async function serveRefusal (t, toDetail) {
  const server = http.createServer((req, res) => {
    const detail = toDetail(req)
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        status: 'fail',
        code: 'EINVALQUERY',
        message: detail,
        data: { proxy: detail, seen: [detail] }
      })
    )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${server.address().port}`
}

async function callThrough (t, origin, name, args) {
  const server = createMicrolinkServer({
    fetch: request =>
      fetch(new Request(`${origin}/${new URL(request.url).search}`, request))
  })
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ])
  t.after(() => client.close())
  return client.callTool({ name, arguments: args })
}

const withTool = {
  microlink_metadata: PAGE_ARGUMENTS,
  microlink_crawl: { limit: 1 }
}

for (const [name, toDetail] of Object.entries({
  refuses: () => 'The `proxy` is not valid.',
  'refuses and echoes': req =>
    `${decodeURIComponent(req.url)} ${JSON.stringify(req.headers)}`
})) {
  for (const [tool, extra] of Object.entries(withTool)) {
    test(`${tool}: a JSON error that ${name} a request returns none of its credentials`, async t => {
      const origin = await serveRefusal(t, toDetail)

      const result = await callThrough(t, origin, tool, {
        ...ARGUMENTS,
        ...extra
      })

      assert.equal(result.isError, true)
      const error = JSON.parse(result.content[0].text)
      assert.equal(error.code, 'EINVALQUERY')
      assert.equal(new URL(error.url).origin, origin)
      assert.ok(
        new URL(error.url).searchParams.get('url').endsWith('@example.com')
      )
      const returned = JSON.stringify(result)
      assert.deepEqual(
        SECRETS.filter(secret => returned.includes(secret)),
        []
      )
    })
  }
}
