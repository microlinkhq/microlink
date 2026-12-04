import { createServer } from 'node:http'
import { getEventListeners, once } from 'node:events'
import test from 'ava'

import mql from '@microlink/mql'

const URL = 'https://example.com'

const json = (res, statusCode, body, headers = {}) => {
  res.writeHead(statusCode, { 'content-type': 'application/json', ...headers })
  res.end(JSON.stringify(body))
}

const PENDING = res =>
  json(res, 202, { status: 'pending' }, { 'retry-after': '0.01' })

const QUEUE_FULL = res =>
  json(
    res,
    503,
    {
      status: 'fail',
      code: 'EDETACHQUEUE',
      message: 'The request could not be queued.'
    },
    { 'retry-after': '0.01' }
  )

const THROTTLED = res =>
  json(
    res,
    429,
    {
      status: 'fail',
      code: 'ECONCURRENCY',
      more: 'https://microlink.io/econcurrency',
      message:
        'Too many concurrent requests. Wait for one to finish or upgrade your plan.'
    },
    { 'retry-after': '0.01' }
  )

const DONE = res =>
  json(res, 200, { status: 'success', data: { title: 'Example Domain' } })

const serve = async (t, answers) => {
  const requests = []
  const server = createServer((req, res) => {
    requests.push({ url: new globalThis.URL(req.url, 'http://localhost'), at: Date.now() })
    const answer = answers[Math.min(requests.length, answers.length) - 1]
    answer(res)
  })
  server.listen(0)
  await once(server, 'listening')
  t.teardown(() => server.close())
  return { endpoint: `http://localhost:${server.address().port}/`, requests }
}

test('sends the same request until it is no longer pending', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, PENDING, DONE])
  const result = await mql.detached(URL, { endpoint, meta: false })
  t.is(result.status, 'success')
  t.is(result.data.title, 'Example Domain')
  t.is(requests.length, 3)
  for (const { url } of requests) {
    t.is(url.searchParams.get('detach'), 'true')
    t.is(url.searchParams.get('meta'), 'false')
    t.is(url.searchParams.get('url'), URL)
  }
})

test('answers at once when the first response is final', async t => {
  const { endpoint, requests } = await serve(t, [DONE])
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.is(requests.length, 1)
})

test('sends the request again after EDETACHQUEUE', async t => {
  const { endpoint, requests } = await serve(t, [
    QUEUE_FULL,
    QUEUE_FULL,
    QUEUE_FULL,
    PENDING,
    DONE
  ])
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.is(requests.length, 5)
})

test('sends the request again when it is throttled', async t => {
  const { endpoint, requests } = await serve(t, [
    THROTTLED,
    PENDING,
    THROTTLED,
    DONE
  ])
  const result = await mql.detached(URL, { endpoint })
  t.is(result.status, 'success')
  t.is(requests.length, 4)
})

test('throws the ECONCURRENCY a function ended with', async t => {
  const { endpoint, requests } = await serve(t, [
    res =>
      json(
        res,
        429,
        {
          status: 'fail',
          code: 'ECONCURRENCY',
          data: { function: 'Too many concurrent function executions (limit: 1).' }
        },
        { 'retry-after': '0.01' }
      )
  ])
  const error = await t.throwsAsync(mql.detached(URL, { endpoint }))
  t.is(error.code, 'ECONCURRENCY')
  t.is(requests.length, 1)
})

test('keeps a shorter caller timeout', async t => {
  t.timeout(4000)
  const { endpoint, requests } = await serve(t, [() => {}])
  const error = await t.throwsAsync(
    mql.detached(URL, { endpoint }, { timeout: 200 })
  )
  t.is(error.code, 'EFATALCLIENT')
  t.is(requests.length, 1)
})

test('throws any other 503', async t => {
  const { endpoint, requests } = await serve(t, [
    res =>
      json(
        res,
        503,
        { status: 'fail', code: 'EGOOGLELINK', message: 'held' },
        { 'retry-after': '0.01' }
      )
  ])
  const error = await t.throwsAsync(mql.detached(URL, { endpoint }))
  t.is(error.code, 'EGOOGLELINK')
  t.is(requests.length, 1)
})

for (const [statusCode, code] of [
  [408, 'ETIMEOUT'],
  [500, 'EFATAL'],
  [502, 'EBADGATEWAY'],
  [504, 'EGATEWAYTIMEOUT']
]) {
  test(`sends a final ${statusCode} once`, async t => {
    const { endpoint, requests } = await serve(t, [
      PENDING,
      res =>
        json(
          res,
          statusCode,
          { status: 'fail', code, message: 'final' },
          { 'retry-after': '0.01' }
        )
    ])
    const error = await t.throwsAsync(mql.detached(URL, { endpoint }))
    t.is(error.code, code)
    t.is(requests.length, 2)
  })
}

test('throws the error the request ended with, even with its own Retry-After', async t => {
  const { endpoint, requests } = await serve(t, [
    PENDING,
    res =>
      json(
        res,
        424,
        { status: 'fail', code: 'EUNREACHABLE', message: 'unreachable' },
        { 'retry-after': '60' }
      )
  ])
  const error = await t.throwsAsync(mql.detached(URL, { endpoint }))
  t.is(error.code, 'EUNREACHABLE')
  t.is(error.statusCode, 424)
  t.is(requests.length, 2)
})

test('waits the Retry-After the API sends', async t => {
  const { endpoint, requests } = await serve(t, [
    res => json(res, 202, { status: 'pending' }, { 'retry-after': '0.3' }),
    DONE
  ])
  await mql.detached(URL, { endpoint })
  const gap = requests[1].at - requests[0].at
  t.true(gap >= 290 && gap < 2000)
})

test('waits until the Retry-After date', async t => {
  const { endpoint, requests } = await serve(t, [
    res =>
      json(res, 202, { status: 'pending' }, {
        'retry-after': new Date(Date.now() + 3000).toUTCString()
      }),
    DONE
  ])
  await mql.detached(URL, { endpoint })
  const gap = requests[1].at - requests[0].at
  t.true(gap >= 1500 && gap < 3000 * 1.5 + 500, `${gap}`)
})

test('retries immediately when the Retry-After date has passed', async t => {
  const { endpoint, requests } = await serve(t, [
    res =>
      json(res, 202, { status: 'pending' }, {
        'retry-after': new Date(Date.now() - 1000).toUTCString()
      }),
    DONE
  ])
  await mql.detached(URL, { endpoint })
  const gap = requests[1].at - requests[0].at
  t.true(gap < 1000, `${gap}`)
})

test('waits the Retry-After of a full queue', async t => {
  const { endpoint, requests } = await serve(t, [
    res =>
      json(
        res,
        503,
        {
          status: 'fail',
          code: 'EDETACHQUEUE',
          message: 'The request could not be queued.'
        },
        { 'retry-after': '0.3' }
      ),
    DONE
  ])
  await mql.detached(URL, { endpoint })
  const gap = requests[1].at - requests[0].at
  t.true(gap >= 290 && gap < 2000, `${gap}`)
})

test('waits 5 seconds when Retry-After is missing', async t => {
  const { endpoint, requests } = await serve(t, [
    res => json(res, 202, { status: 'pending' }),
    DONE
  ])
  await mql.detached(URL, { endpoint })
  t.true(requests[1].at - requests[0].at >= 4990)
})

test('returns the raw final response with stream', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, DONE])
  const response = await mql.detached(URL, { endpoint, stream: 'screenshot' })
  t.is(response.statusCode, 200)
  t.true(response.body instanceof ArrayBuffer)
  t.is(requests.length, 2)
})

test('stops the request when the signal aborts while it is in flight', async t => {
  const { endpoint, requests } = await serve(t, [
    res => {
      const timer = setTimeout(() => {
        if (!res.destroyed) DONE(res)
      }, 5000)
      res.on('close', () => clearTimeout(timer))
    }
  ])
  const controller = new AbortController()
  setTimeout(() => controller.abort(new Error('gave up')), 100)
  const error = await t.throwsAsync(
    mql.detached(URL, { endpoint }, { signal: controller.signal })
  )
  t.is(error.message, 'gave up')
  t.is(error.code, undefined)
  t.is(requests.length, 1)
})

test('rejects before sending when the signal is already aborted', async t => {
  const { endpoint, requests } = await serve(t, [DONE])
  const controller = new AbortController()
  controller.abort(new Error('gave up'))
  const error = await t.throwsAsync(
    mql.detached(URL, { endpoint }, { signal: controller.signal })
  )
  t.is(error.message, 'gave up')
  t.is(requests.length, 0)
})

test('stops waiting when the signal aborts', async t => {
  const { endpoint, requests } = await serve(t, [
    res => json(res, 202, { status: 'pending' }, { 'retry-after': '60' })
  ])
  const controller = new AbortController()
  setTimeout(() => controller.abort(new Error('gave up')), 100)
  const error = await t.throwsAsync(
    mql.detached(URL, { endpoint }, { signal: controller.signal })
  )
  t.is(error.message, 'gave up')
  t.is(requests.length, 1)
})

test('does not wait when the signal aborted while the answer was read', async t => {
  const { endpoint, requests } = await serve(t, [PENDING])
  const controller = new AbortController()
  const started = Date.now()
  const error = await t.throwsAsync(
    mql.detached(
      URL,
      { endpoint },
      {
        signal: controller.signal,
        hooks: {
          afterResponse: [
            () => {
              controller.abort(new Error('gave up'))
              return new Response(JSON.stringify({ status: 'pending' }), {
                status: 202,
                headers: {
                  'content-type': 'application/json',
                  'retry-after': '60'
                }
              })
            }
          ]
        }
      }
    )
  )
  t.is(error.message, 'gave up')
  t.is(requests.length, 1)
  t.true(Date.now() - started < 5000)
})

test('waits at most 30 seconds between tries', async t => {
  const { endpoint, requests } = await serve(t, [
    res => json(res, 202, { status: 'pending' }, { 'retry-after': '45' }),
    DONE
  ])
  await mql.detached(URL, { endpoint })
  const gap = requests[1].at - requests[0].at
  t.true(gap >= 29_990 && gap < 31_000, `${gap}`)
})

test('leaves no abort listener behind on the signal', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, PENDING, PENDING, DONE])
  const controller = new AbortController()
  await mql.detached(URL, { endpoint }, { signal: controller.signal })
  t.is(requests.length, 4)
  t.is(getEventListeners(controller.signal, 'abort').length, 0)
})

const WEBHOOK = 'https://example.com/microlink'

test('with a webhook, a queued request resolves at once with its pending answer', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, DONE])
  const result = await mql.detached(URL, { endpoint, detach: { webhook: WEBHOOK } })
  t.is(requests.length, 1)
  t.is(result.status, 'pending')
  t.is(result.response.statusCode, 202)
  t.is(requests[0].url.searchParams.get('detach.webhook'), WEBHOOK)
  t.false(requests[0].url.searchParams.has('detach'))
})

test('with a webhook, an answer that is ready resolves with it, since no webhook follows', async t => {
  const { endpoint, requests } = await serve(t, [DONE])
  const result = await mql.detached(URL, { endpoint, detach: { webhook: WEBHOOK } })
  t.is(requests.length, 1)
  t.deepEqual(result.data, { title: 'Example Domain' })
})

test('with a webhook, a request that could not be queued yet is sent again until it is', async t => {
  const { endpoint, requests } = await serve(t, [QUEUE_FULL, THROTTLED, PENDING, DONE])
  const result = await mql.detached(URL, { endpoint, detach: { webhook: WEBHOOK } })
  t.is(requests.length, 3)
  t.is(result.status, 'pending')
})

test('with a webhook that is empty, the request is sent as given, never turned into a wait', async t => {
  const { endpoint, requests } = await serve(t, [PENDING, DONE])
  const result = await mql.detached(URL, { endpoint, detach: { webhook: '' } })
  t.is(requests.length, 1)
  t.is(result.status, 'pending')
  t.is(requests[0].url.searchParams.get('detach.webhook'), '')
  t.false(requests[0].url.searchParams.has('detach'))
})

test('plain mql sends a webhook as `detach.webhook`', async t => {
  const { endpoint, requests } = await serve(t, [PENDING])
  const result = await mql(URL, { endpoint, detach: { webhook: WEBHOOK } })
  t.is(result.status, 'pending')
  t.is(requests[0].url.searchParams.get('detach.webhook'), WEBHOOK)
})
