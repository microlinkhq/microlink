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

const random = Math.random

test.beforeEach(() => {
  Math.random = () => 0
  mock.timers.enable({ apis: ['Date'], now: 0 })
})
test.afterEach.always(() => {
  Math.random = random
  mock.timers.reset()
})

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

test.serial('gives up when the response never arrives', async t => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout'] })
  const { endpoint, requests } = await serve(t, () => {})
  const pending = mql.detached(URL, { endpoint })
  for (let i = 0; i < 30 && requests.length === 0; i++) {
    await new Promise(resolve => setImmediate(resolve))
  }
  t.true(requests.length >= 1)
  mock.timers.tick(HOUR)
  const error = await t.throwsAsync(pending)
  t.is(error.code, 'EDETACHPENDING')
  t.is(error.status, 'fail')
  t.is(error.url, URL)
})

test.serial('a failed response after the deadline is that failure', async t => {
  const { endpoint, requests } = await serve(t, (count, res) => {
    if (count === 1) mock.timers.tick(HOUR)
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'fail', code: 'EFAKE', message: 'nope' }))
  })
  const error = await t.throwsAsync(mql.detached(URL, { endpoint }))
  t.is(error.code, 'EFAKE')
  t.is(requests.length, 1)
})

test.serial('collects the answer after the last wait', async t => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 })
  const { endpoint, requests } = await serve(t, (count, res) => {
    if (count === 1) {
      mock.timers.tick(HOUR - 10)
      return pending(res, '60')
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', data: { title: 'done' } }))
  })
  const pendingCall = mql.detached(URL, { endpoint })
  for (let i = 0; i < 30 && requests.length === 0; i++) {
    await new Promise(resolve => setImmediate(resolve))
  }
  for (let i = 0; i < 10; i++) {
    await new Promise(resolve => setImmediate(resolve))
  }
  mock.timers.tick(10)
  const result = await pendingCall
  t.is(result.status, 'success')
  t.is(result.data.title, 'done')
  t.is(requests.length, 2)
})

test.serial('a Retry-After of zero does not spin', async t => {
  const delays = []
  const original = setTimeout
  global.setTimeout = (fn, ms, ...args) => {
    if (ms >= 100 && ms < 60_000) {
      delays.push(ms)
      return original(fn, 0, ...args)
    }
    return original(fn, ms, ...args)
  }
  t.teardown(() => {
    global.setTimeout = original
  })
  const { endpoint } = await serve(t, (count, res) => {
    if (count < 4) return pending(res, '0')
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', data: {} }))
  })
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.deepEqual(
    delays.filter(ms => ms === 7500 || ms === 11250 || ms === 30_000),
    [7500, 11250]
  )
})

test.serial('the wait grows each time the request is still pending', async t => {
  const delays = []
  const original = setTimeout
  global.setTimeout = (fn, ms, ...args) => {
    if (ms >= 100 && ms < 60_000) {
      delays.push(ms)
      return original(fn, 0, ...args)
    }
    return original(fn, ms, ...args)
  }
  t.teardown(() => {
    global.setTimeout = original
  })
  const { endpoint } = await serve(t, (count, res) => {
    if (count < 4) return pending(res, '0.4')
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', data: {} }))
  })
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.deepEqual(
    delays.filter(ms => ms === 400 || ms === 600 || ms === 900),
    [400, 600, 900]
  )
})

test.serial('never waits past the deadline', async t => {
  const { endpoint } = await serve(t, (count, res) => {
    if (count === 1) {
      mock.timers.tick(HOUR - 2000)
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

test.serial('adds up to half of the wait at random', async t => {
  Math.random = () => 0.5
  const delays = []
  const original = setTimeout
  global.setTimeout = (fn, ms, ...args) => {
    if (ms >= 100 && ms < 60_000) {
      delays.push(ms)
      return original(fn, 0, ...args)
    }
    return original(fn, ms, ...args)
  }
  t.teardown(() => {
    global.setTimeout = original
  })
  const { endpoint } = await serve(t, (count, res) => {
    if (count < 3) return pending(res, '0.4')
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', data: {} }))
  })
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.deepEqual(
    delays.filter(ms => ms === 500 || ms === 937.5),
    [500, 937.5]
  )
})
