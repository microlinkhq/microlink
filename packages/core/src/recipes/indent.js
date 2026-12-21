'use strict'

const indent = code =>
  code
    .split('\n')
    .map(line => (line === '' ? line : `  ${line}`))
    .join('\n')

module.exports = { indent }
