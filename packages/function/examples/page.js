'use strict'

const microlink = require('@microlink/function')

const fn = microlink(({ page }) => page.title(), {
  apiKey: process.env.MICROLINK_API_KEY
})

fn('https://example.com').then(result => console.log(result))
