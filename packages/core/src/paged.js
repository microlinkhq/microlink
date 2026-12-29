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

  const askWhole = async part => {
    let best = await ask(part)
    while (best && canSkipItems(best) && repeats < REPEATS_PER_LIST) {
      const answer = await ask({ ...part, repeat: ++repeats })
      if (!answer) throw queuedError(items)
      if (isMoreComplete(answer, best)) best = answer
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

const joinAnswers = async (answers, items) => {
  const parts = []
  for await (const answer of answers) parts.push(answer)
  const isQueued = parts[0] === undefined
  if (isQueued) return
  const { cursor, ...result } = parts.at(-1)
  return {
    ...result,
    total: Math.max(...parts.map(part => part.total)),
    [items]: parts.flatMap(part => part[items]),
    errors: withoutRepeats(parts.flatMap(part => part.errors))
  }
}

/**
 * A list the API answers in parts. `await` joins every part, and `for await`
 * gives one item at a time, asking for the next part when the current one runs
 * out. Nothing is requested until one of the two starts.
 *
 * `ask({ limit, cursor, repeat })` resolves one part: `{ [items], total, cursor,
 * errors }`. When `isPartial(part, highestTotal)`, its cursor can pass over items, so the part
 * is asked for again before the next one, with `repeat` to get a fresh answer.
 * After a few repeats per list, it goes on with the most complete answer, and
 * its `errors` say what is missing.
 *
 * The most complete one has the highest `total`. It is not the one with more
 * items, which `limit` decides, nor any that is not partial: a repeat that the
 * site blocks has nothing.
 *
 * `errors` and `total` of the list are the ones of the last read so far, for a
 * loop, which only gives items.
 *
 * `ask` resolves `undefined` when it was queued for a webhook. A queued call has
 * no items to give, so `for await` throws instead of ending like an empty list.
 */
class Paged extends Promise {
  #query
  #joined
  #errors = []
  #total = 0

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

  async * #read () {
    this.#errors = []
    this.#total = 0
    for await (const answer of readAnswers(this.#query)) {
      if (answer) {
        this.#total = Math.max(this.#total, answer.total)
        this.#errors = withoutRepeats([
          ...this.#errors,
          ...(answer.errors ?? [])
        ])
      }
      yield answer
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
