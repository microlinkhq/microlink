import { createServer } from 'node:http'
import { once } from 'node:events'
import microlink from '@microlink/function'
import test from 'ava'

const json = (res, statusCode, body, headers = {}) => {
  res.writeHead(statusCode, { 'content-type': 'application/json', ...headers })
  res.end(JSON.stringify(body))
}

const serve = async (t, answers) => {
  const requests = []
  const server = createServer((req, res) => {
    requests.push(new URL(req.url, 'http://localhost'))
    answers[Math.min(requests.length, answers.length) - 1](res)
  })
  server.listen(0)
  await once(server, 'listening')
  t.teardown(() => server.close())
  return { endpoint: `http://localhost:${server.address().port}/`, requests }
}

const PENDING = res =>
  json(res, 202, { status: 'pending' }, { 'retry-after': '0.01' })

const DONE = res =>
  json(res, 200, {
    status: 'success',
    data: { function: { isFulfilled: true, value: 42 } }
  })

test('detach waits until the function has run', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, PENDING, DONE])
  const myFn = microlink(() => 40 + 2, { endpoint })
  const result = await myFn('https://example.com', { detach: true })
  t.deepEqual(result, { isFulfilled: true, value: 42 })
  t.is(requests.length, 3)
  for (const url of requests) {
    t.is(url.searchParams.get('detach'), 'true')
    t.truthy(url.searchParams.get('function'))
  }
})

test('a call without detach is sent once', async t => {
  const { endpoint, requests } = await serve(t, [DONE])
  const myFn = microlink(() => 40 + 2, { endpoint })
  const result = await myFn('https://example.com')
  t.is(result.value, 42)
  t.is(requests.length, 1)
  t.is(requests[0].searchParams.get('detach'), null)
})

test('detach: false does not queue the run', async t => {
  const { endpoint, requests } = await serve(t, [DONE])
  const myFn = microlink(() => 40 + 2, { endpoint, detach: true })
  const result = await myFn('https://example.com', { detach: false })
  t.is(result.value, 42)
  t.is(requests.length, 1)
  t.is(requests[0].searchParams.get('detach'), 'false')
})

test('detach set with the function options applies to every run', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, DONE])
  const myFn = microlink(() => 40 + 2, { endpoint, detach: true })
  const result = await myFn('https://example.com')
  t.is(result.value, 42)
  t.is(requests.length, 2)
})

test('with a webhook, a queued run resolves undefined after one request', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, DONE])
  const myFn = microlink(() => 40 + 2, { endpoint })
  const webhook = 'https://example.com/microlink'
  const result = await myFn('https://example.com', { detach: { webhook } })
  t.is(result, undefined)
  t.is(requests.length, 1)
  t.is(requests[0].searchParams.get('detach.webhook'), webhook)
})

test('with a webhook, a run answered at once resolves with its result', async t => {
  const { endpoint } = await serve(t, [DONE])
  const myFn = microlink(() => 40 + 2, { endpoint })
  const result = await myFn('https://example.com', {
    detach: { webhook: 'https://example.com/microlink' }
  })
  t.deepEqual(result, { isFulfilled: true, value: 42 })
})
