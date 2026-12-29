'use strict'

const OUT_OF_TIME = /\b(?:read|counted)\b.* in time|\d or more$/

const MAX_ERRORS = 100

const LEAST_SHARE_OF_TOTAL = 0.5

/**
 * The site blocked or failed a call of a list when its `total` is under this
 * one. It is not "lower than before", since the `total` of a live site moves by
 * a few percent between calls.
 */
const leastTotal = highestTotal =>
  Math.ceil(highestTotal * LEAST_SHARE_OF_TOTAL)

/**
 * The call did not read every sitemap, so its cursor can pass over pages. The
 * answer only says it in the text of its `errors`, and a full list can have left
 * that entry out. `highestTotal` is the one of the calls before it.
 */
const isPartial = ({ errors = [], total }, highestTotal = 0) =>
  total < leastTotal(highestTotal) ||
  errors.length >= MAX_ERRORS ||
  errors.some(({ message }) => OUT_OF_TIME.test(message))

module.exports = { isPartial, leastTotal }
