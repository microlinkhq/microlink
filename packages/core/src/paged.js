'use strict'

const { MicrolinkError } = require('@microlink/mql')

const queuedError = items =>
  new MicrolinkError({
    status: 'fail',
    code: 'EDETACHED',
    message: `The API answered without \`${items}\`, as it does when it queues a call for a webhook. Use \`detach: true\` to wait for them.`
  })

const isCount = limit => Number.isInteger(limit) || limit === Infinity

const REPEATS_PER_LIST = 3

const isMoreComplete = (answer, other) =>
  answer.total > other.total ||
  (answer.total === other.total && answer.errors.length < other.errors.length)

const readAnswers = async function * ({
  ask,
  items,
  size,
  limit,
  isPartial = () => false
}) {
  let left = limit ?? Infinity
  let cursor
  let repeats = 0
  let highestTotal = 0

  const canSkipItems = answer =>
    isPartial(answer, highestTotal) &&
    Boolean(cursor || answer.cursor) &&
    answer[items].length < left

  const isBetter = (answer, best) =>
    !isPartial(answer, Math.max(highestTotal, best.total)) ||
    isMoreComplete(answer, best)

  const askWhole = async part => {
    let best = await ask(part)
    while (best && canSkipItems(best) && repeats < REPEATS_PER_LIST) {
      const answer = await ask({ ...part, repeat: ++repeats })
      if (!answer) throw queuedError(items)
      if (isBetter(answer, best)) best = answer
    }
    return best
  }

  do {
    const answer = await askWhole({
      limit: isCount(left) ? Math.min(left, size) : left,
      ...(cursor && { cursor })
    })
    if (cursor && !answer) throw queuedError(items)
    yield answer
    highestTotal = Math.max(highestTotal, answer?.total)
    left -= answer?.[items].length
    cursor = answer?.cursor
  } while (cursor && left > 0)
}

const withoutRepeats = values => [
  ...new Map(values.map(value => [JSON.stringify(value), value])).values()
]

const LINKS = 'links'

/** One part made of links is enough for the list to miss pages. */
const joinSources = (source, next) =>
  source === LINKS ? source : next ?? source

const joinAnswers = async (answers, items) => {
  const parts = []
  for await (const answer of answers) parts.push(answer)
  const isQueued = parts[0] === undefined
  if (isQueued) return
  const { cursor, ...result } = parts.at(-1)
  const source = parts.map(part => part.source).reduce(joinSources)
  return {
    ...result,
    ...(source && { source }),
    total: Math.max(...parts.map(part => part.total)),
    [items]: parts.flatMap(part => part[items]),
    errors: withoutRepeats(parts.flatMap(part => part.errors))
  }
}

/**
 * A list the API answers in parts. `await` joins every part, and `for await`
 * gives one item at a time. Nothing is requested until one of the two starts.
 *
 * `ask({ limit, cursor, repeat })` resolves one part, `{ [items], total, cursor,
 * errors }`, or `undefined` when it was queued for a webhook. A part that
 * `isPartial(part, highestTotal)` is asked for again before its cursor is
 * followed, with `repeat` to get a fresh answer.
 *
 * A repeat that is not partial, even next to the `total` of the best answer so
 * far, wins: a repeat that the site blocks has nothing, and the `total` of a
 * live one moves a little. Among partial answers the highest `total` wins, not
 * the most items, which `limit` decides.
 *
 * `errors`, `total` and `source` of the list start over with each read, unless another one
 * is still going, so that one read never hides what another one missed.
 */
class Paged extends Promise {
  #query
  #joined
  #errors = []
  #total = 0
  #source
  #reading = 0

  static get [Symbol.species] () {
    return Promise
  }

  constructor (query) {
    super(() => {})
    this.#query = query
  }

  get errors () {
    return this.#errors
  }

  get total () {
    return this.#total
  }

  get source () {
    return this.#source
  }

  async * #read () {
    if (this.#reading++ === 0) {
      this.#errors = []
      this.#total = 0
      this.#source = undefined
    }
    try {
      for await (const answer of readAnswers(this.#query)) {
        if (answer) {
          this.#total = Math.max(this.#total, answer.total)
          this.#source = joinSources(this.#source, answer.source)
          this.#errors = withoutRepeats([...this.#errors, ...answer.errors])
        }
        yield answer
      }
    } finally {
      this.#reading--
    }
  }

  then (onFulfilled, onRejected) {
    this.#joined ??= joinAnswers(this.#read(), this.#query.items)
    return this.#joined.then(onFulfilled, onRejected)
  }

  async * [Symbol.asyncIterator] () {
    for await (const answer of this.#read()) {
      if (!answer) throw queuedError(this.#query.items)
      yield * answer[this.#query.items]
    }
  }
}

module.exports = Paged
