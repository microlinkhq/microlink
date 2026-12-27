'use strict'

const readAnswers = async function * ({ ask, items, size, limit }) {
  let left = limit ?? Infinity
  let cursor
  do {
    const answer = await ask({
      limit: Math.min(left, size),
      ...(cursor && { cursor })
    })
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
  const isQueued = parts.at(-1) === undefined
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
 * `undefined` when it was queued for a webhook.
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
      yield * answer?.[this.#query.items] ?? []
    }
  }
}

module.exports = Paged
