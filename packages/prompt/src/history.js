const LIMIT = 100

export const createHistory = () => {
  const past = []
  const future = []
  let current = { text: '', caret: 0 }
  let typing = false

  const follow = text => {
    if (text === current.text) return
    past.length = 0
    future.length = 0
    typing = false
    current = { text, caret: text.length }
  }

  const continuesWord = (text, caret) =>
    text.length === current.text.length + 1 &&
    caret === current.caret + 1 &&
    text[caret - 1] !== ' '

  const travel = (from, to, text) => {
    follow(text)
    const entry = from.pop()
    if (!entry) return null
    to.push(current)
    current = entry
    typing = false
    return entry
  }

  return {
    record (before, text, caret) {
      follow(before)
      const continues = continuesWord(text, caret)
      if (!(typing && continues)) past.push(current)
      if (past.length > LIMIT) past.shift()
      typing = continues
      future.length = 0
      current = { text, caret }
    },
    undo: text => travel(past, future, text),
    redo: text => travel(future, past, text)
  }
}
