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

const isTimeout = ({ code }) => Boolean(code?.endsWith('TIMEOUT'))

/** An answer without codes only says it in its texts, and a full list can have left that one out. */
const saysOutOfTime = errors =>
  errors.length >= MAX_ERRORS ||
  errors.some(({ message }) => OUT_OF_TIME.test(message))

const isOutOfTime = errors =>
  errors.some(({ code }) => code)
    ? errors.some(isTimeout)
    : saysOutOfTime(errors)

/**
 * The call did not read every sitemap, so its cursor can pass over pages.
 * `highestTotal` is the one of the calls before it.
 */
const isPartial = ({ errors = [], total }, highestTotal = 0) =>
  total < leastTotal(highestTotal) || isOutOfTime(errors)

module.exports = { isPartial, leastTotal }
