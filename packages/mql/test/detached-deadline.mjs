import { createServer } from 'node:http'
import { once } from 'node:events'
import { mock } from 'node:test'
import test from 'ava'

import mql from '@microlink/mql'

const URL = 'https://example.com'
const HOUR = 60 * 60_000

const pending = (res, retryAfter) => {
  res.writeHead(202, {
    'content-type': 'application/json',
    'retry-after': retryAfter
  })
  res.end(JSON.stringify({ status: 'pending' }))
}

const serve = async (t, onRequest) => {
  const requests = []
  const server = createServer((req, res) => {
    requests.push(Date.now())
    onRequest(requests.length, res)
  })
  server.listen(0)
  await once(server, 'listening')
  t.teardown(() => server.close())
  return { endpoint: `http://localhost:${server.address().port}/`, requests }
}

test.beforeEach(() => mock.timers.enable({ apis: ['Date'], now: 0 }))
test.afterEach.always(() => mock.timers.reset())

test.serial('gives up after an hour with EDETACHPENDING', async t => {
  const { endpoint, requests } = await serve(t, (count, res) => {
    if (count === 2) mock.timers.tick(HOUR)
    pending(res, '0.01')
  })
  const error = await t.throwsAsync(mql.detached(URL, { endpoint }))
  t.is(error.name, 'MicrolinkError')
  t.is(error.code, 'EDETACHPENDING')
  t.is(error.status, 'fail')
  t.is(error.url, URL)
  t.is(requests.length, 2)
})

test.serial('never waits past the deadline', async t => {
  const { endpoint } = await serve(t, (count, res) => {
    if (count === 1) {
      mock.timers.tick(HOUR - 50)
      return pending(res, '60')
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', data: {} }))
  })
  const started = performance.now()
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.true(performance.now() - started < 5000)
})
