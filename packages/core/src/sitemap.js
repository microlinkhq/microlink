'use strict'

const OUT_OF_TIME = /\b(?:read|counted)\b.* in time|\d or more$/

const MAX_ERRORS = 100

/**
 * The call did not read every sitemap, so its cursor can pass over pages. The
 * answer only says it in the text of its `errors`, and a full list can have left
 * that entry out.
 */
const isPartial = ({ errors = [] }) =>
  errors.length >= MAX_ERRORS ||
  errors.some(({ message }) => OUT_OF_TIME.test(message))

module.exports = { isPartial }
