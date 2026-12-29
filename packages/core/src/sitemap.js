'use strict'

const READ_OUT_OF_TIME = /\bread\b.* in time/

/**
 * The time of the call ended before every sitemap was read, so its cursor can
 * pass over pages. The answer only says it in the text of its `errors`.
 */
const isPartial = ({ errors = [] }) =>
  errors.some(({ message }) => READ_OUT_OF_TIME.test(message))

module.exports = { isPartial }
