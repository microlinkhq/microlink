const LIMIT = 100

export const createHistory = () => {
  const past = []
  const future = []
  let current = { text: '', caret: 0 }
  let typing = false
  let checkpoint = null

  const save = () => {
    checkpoint = { past: [...past], future: [...future], current, typing }
  }

  const revert = () => {
    past.splice(0, past.length, ...checkpoint.past)
    future.splice(0, future.length, ...checkpoint.future)
    current = checkpoint.current
    typing = checkpoint.typing
  }

  const follow = text => {
    if (text === current.text) return
    if (text === checkpoint?.current.text) return revert()
    past.length = 0
    future.length = 0
    typing = false
    checkpoint = null
    current = { text, caret: text.length }
  }

  const continuesWord = (text, caret) =>
    text.slice(0, caret - 1) + text.slice(caret) === current.text &&
    caret === current.caret + 1 &&
    text[caret - 1] !== ' '

  const travel = (from, to, text) => {
    follow(text)
    if (from.length === 0) return null
    save()
    const entry = from.pop()
    to.push(current)
    current = entry
    typing = false
    return entry
  }

  return {
    record (before, text, caret) {
      follow(before)
      if (text === current.text) {
        typing = typing && caret === current.caret
        current = { text, caret }
        return
      }
      save()
      const continues = continuesWord(text, caret)
      if (!(typing && continues)) past.push(current)
      if (past.length > LIMIT) past.shift()
      typing = continues
      future.length = 0
      current = { text, caret }
    },
    sync (text) {
      if (text === current.text) checkpoint = null
      else follow(text)
    },
    undo: text => travel(past, future, text),
    redo: text => travel(future, past, text)
  }
}
