'use strict'

const microlink = require('@microlink/function')

const fn = microlink(({ page, response }) => response.status(), {
  apiKey: process.env.MICROLINK_API_KEY
})

fn('https://example.com').then(result => console.log(result))
