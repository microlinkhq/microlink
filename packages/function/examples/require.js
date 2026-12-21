'use strict'

const microlink = require('@microlink/function')

const ping = microlink(
  ({ page, statusCode, response }) => {
    const { result } = require('lodash')
    return result(response, statusCode ? 'status' : 'statusText')
  },
  { apiKey: process.env.MICROLINK_API_KEY }
)

ping('https://example.com', { statusCode: true }).then(result =>
  console.log(result)
)
