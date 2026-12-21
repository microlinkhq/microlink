'use strict'

const microlink = require('@microlink/function')

const ping = microlink(
  ({ page, statusCode, response }) =>
    statusCode ? response.status() : response.statusText(),
  { apiKey: process.env.MICROLINK_API_KEY }
)

ping('https://example.com', { statusCode: true }).then(result =>
  console.log(result)
)
