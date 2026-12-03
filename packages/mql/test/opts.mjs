'use strict'

import test from 'ava'

import mql from '@microlink/mql'

const apiKey = process.env.MICROLINK_API_KEY

test('url', async t => {
  const { status, data, response } = await mql('https://kikobeats.com?ref=mql', {
    apiKey
  })
  const { date, ...restData } = data

  t.snapshot(status)
  t.snapshot(restData)
  const responseUrl = new URL(response.url)
  t.is(
    responseUrl.origin,
    apiKey ? 'https://pro.microlink.io' : 'https://api.microlink.io'
  )
  t.snapshot(responseUrl.search)
  t.snapshot(response.statusCode)
})

test('stream', async t => {
  const response = await mql('https://kikobeats.com?ref=mql', {
    apiKey,
    screenshot: { optimizedForSpeed: true },
    stream: 'screenshot'
  })

  t.is(typeof response.headers, 'object')
  t.is(typeof response.statusCode, 'number')
  t.is(typeof response.url, 'string')
  t.true(response.body instanceof ArrayBuffer)
})
