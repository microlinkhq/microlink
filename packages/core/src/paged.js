'use strict'

const { MicrolinkError } = require('@microlink/mql')

const queuedError = items =>
  new MicrolinkError({
    status: 'fail',
    code: 'EDETACHED',
    message: `The API answered without \`${items}\`, as it does when it queues a call for a webhook. Use \`detach: true\` to wait for them.`
  })

const isCount = limit => Number.isInteger(limit) || limit === Infinity

const readAnswers = async function * ({ ask, items, size, limit }) {
  let left = limit ?? Infinity
  let cursor
  do {
    const answer = await ask({
      limit: isCount(left) ? Math.min(left, size) : left,
      ...(cursor && { cursor })
    })
    if (cursor && !answer) throw queuedError(items)
    yield answer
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
    [items]: parts.flatMap(part => part[items]),
    errors: withoutRepeats(parts.flatMap(part => part.errors))
  }
}

/**
 * A list the API answers in parts. `await` joins every part, and `for await`
 * gives one item at a time, asking for the next part when the current one runs
 * out. Nothing is requested until one of the two starts.
 *
 * `ask({ limit, cursor })` resolves one part: `{ [items], cursor, errors }`, or
 * `undefined` when it was queued for a webhook. A queued call has no items to
 * give, so `for await` throws instead of ending like an empty list.
 */
class Paged extends Promise {
  #query
  #joined

  static get [Symbol.species] () {
    return Promise
  }

  constructor (query) {
    super(() => {})
    this.#query = query
  }

  then (onFulfilled, onRejected) {
    this.#joined ??= joinAnswers(readAnswers(this.#query), this.#query.items)
    return this.#joined.then(onFulfilled, onRejected)
  }

  async * [Symbol.asyncIterator] () {
    for await (const answer of readAnswers(this.#query)) {
      if (!answer) throw queuedError(this.#query.items)
      yield * answer[this.#query.items]
    }
  }
}

module.exports = Paged
