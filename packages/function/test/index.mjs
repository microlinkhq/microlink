'use strict'

import microlink from '@microlink/function'
import ava from 'ava'

const test = ava.serial

const TARGET_URL = 'https://edge-ping.vercel.app'

const API_KEY = process.env.MICROLINK_API_KEY
const WITH_KEY = { apiKey: API_KEY }
const keyTest = API_KEY ? test : test.skip

test('the free endpoint refuses a function without an API key', async t => {
  const myFn = microlink(() => 40 + 2)

  const error = await t.throwsAsync(myFn(TARGET_URL, { force: true }))

  t.is(error.code, 'EFUNCTION')
  t.is(error.more, 'https://microlink.io/efunction')
})

keyTest('return a computed value', async t => {
  const fn = () => 40 + 2

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.is(result.value, 42)
  t.truthy(result.profiling)
})

keyTest('return a complex value', async t => {
  const fn = () => ({ title: 'hello', count: 42 })

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.deepEqual(result.value, { title: 'hello', count: 42 })
  t.truthy(result.profiling)
})

keyTest('interact with user specific parameters', async t => {
  const getGreetings = ({ greetings }) => greetings

  const myFn = microlink(getGreetings, WITH_KEY)

  const result = await myFn(TARGET_URL, {
    greetings: 'hello world',
    force: true
  })

  t.true(result.isFulfilled)
  t.is(result.value, 'hello world')
  t.truthy(result.profiling)
})

keyTest('async function execution', async t => {
  const fn = async () => {
    const value = await Promise.resolve(42)
    return value * 2
  }

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.is(result.value, 84)
  t.truthy(result.profiling)
})

keyTest('profiling includes phase timings', async t => {
  const fn = () => 420

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.truthy(result.profiling)
  t.truthy(result.profiling.phases)
  t.is(typeof result.profiling.phases.total, 'number')
})

keyTest('handle execution errors', async t => {
  const fn = () => { throw new Error('test error') }

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.false(result.isFulfilled)
  t.is(result.value.name, 'Error')
  t.is(result.value.message, 'test error')
  t.truthy(result.profiling)
})

keyTest('turn non-Error throws into errors', async t => {
  const fn = () => { throw 'oh no' } // eslint-disable-line

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.false(result.isFulfilled)
  t.is(result.value.name, 'NonError')
  t.truthy(result.profiling)
})

keyTest('interact with a page', async t => {
  const fn = ({ page }) => page.title()

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.is(typeof result.value, 'string')
  t.truthy(result.profiling)
})

keyTest('evaluate javascript on the page', async t => {
  const fn = ({ page }) => page.evaluate("performance.getEntriesByType('resource').length")

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.is(typeof result.value, 'number')
  t.truthy(result.profiling)
})

keyTest('require an external dependency', async t => {
  const fn = () => {
    const cheerio = require('cheerio')
    const $ = cheerio.load('<h1>Hello</h1>')
    return $('h1').text()
  }

  const myFn = microlink(fn, WITH_KEY)

  const result = await myFn(TARGET_URL, { force: true })

  t.true(result.isFulfilled)
  t.is(result.value, 'Hello')
  t.truthy(result.profiling)
})
