import { describe, expect, test } from 'vitest'

import { createHistory } from '../src/history.js'

const typeInto = (history, text, from = '') => {
  let value = from
  for (const char of text) {
    history.record(value, value + char, value.length + 1)
    value += char
  }
  return value
}

describe('createHistory', () => {
  test('undoes a word at a time and redoes it', () => {
    const history = createHistory()
    const value = typeInto(history, 'get html')
    expect(history.undo(value)).toEqual({ text: 'get ', caret: 4 })
    expect(history.undo('get ')).toEqual({ text: 'get', caret: 3 })
    expect(history.undo('get')).toEqual({ text: '', caret: 0 })
    expect(history.undo('')).toBe(null)
    expect(history.redo('')).toEqual({ text: 'get', caret: 3 })
  })

  test('forgets what was undone once something new is typed', () => {
    const history = createHistory()
    typeInto(history, 'ab')
    history.undo('ab')
    history.record('', 'c', 1)
    expect(history.redo('c')).toBe(null)
  })

  test('forgets everything when the app replaces the value', () => {
    const history = createHistory()
    typeInto(history, 'ab')
    expect(history.undo('from a menu')).toBe(null)
    const value = typeInto(history, '!', 'from a menu')
    expect(history.undo(value)).toEqual({ text: 'from a menu', caret: 11 })
  })

  test('keeps a change that is not typing as its own step', () => {
    const history = createHistory()
    const value = typeInto(history, 'ab')
    history.record(value, 'ab pasted', 9)
    expect(history.undo('ab pasted')).toEqual({ text: 'ab', caret: 2 })
  })

  test.each([
    ['somewhere else', 'xab', 1],
    ['over a selection', 'abXY', 3]
  ])('typing %s starts a new step', (_, text, caret) => {
    const history = createHistory()
    const value = typeInto(history, 'ab')
    history.record(value, text, caret)
    expect(history.undo(text)).toEqual({ text: 'ab', caret: 2 })
  })

  test('typing after an undo starts a new step', () => {
    const history = createHistory()
    const value = typeInto(history, 'get x')
    history.undo(value)
    history.record('get ', 'get y', 5)
    expect(history.undo('get y')).toEqual({ text: 'get ', caret: 4 })
  })

  test('a selection replaced at the end of a word is its own step', () => {
    const history = createHistory()
    const value = typeInto(history, 'abc')
    history.record(value, 'axyc', 3)
    history.record('axyc', 'axyzc', 4)
    const other = createHistory()
    typeInto(other, 'abc')
    other.record('abc', 'abXY', 4)
    expect(other.undo('abXY')).toEqual({ text: 'abc', caret: 3 })
  })

  test('a change that leaves the text as it was is no step', () => {
    const history = createHistory()
    const value = typeInto(history, 'get')
    history.undo(value)
    history.record('', '', 0)
    expect(history.redo('')).toEqual({ text: 'get', caret: 3 })
  })

  test.each([
    ['an edit', history => history.record('ab', 'abc', 3)],
    ['an undo', history => history.undo('ab')]
  ])('%s the app refuses leaves the history as it was', (_, refused) => {
    const history = createHistory()
    typeInto(history, 'ab')
    refused(history)
    expect(history.undo('ab')).toEqual({ text: '', caret: 0 })
    expect(history.redo('')).toEqual({ text: 'ab', caret: 2 })
  })

  test('a refused paste does not end the word being typed', () => {
    const history = createHistory()
    typeInto(history, 'ab')
    history.record('ab', 'ab pasted', 9)
    history.record('ab', 'abc', 3)
    expect(history.undo('abc')).toEqual({ text: '', caret: 0 })
  })

  test('a refused edit keeps what can be redone', () => {
    const history = createHistory()
    typeInto(history, 'ab')
    history.undo('ab')
    history.record('', 'x', 1)
    expect(history.redo('')).toEqual({ text: 'ab', caret: 2 })
  })

  test('a replaced value forgets what could be taken back', () => {
    const history = createHistory()
    typeInto(history, 'old')
    history.undo('old')
    history.record('', 'new', 3)
    expect(history.undo('menu')).toBe(null)
    expect(history.redo('')).toBe(null)
  })

  test('a draft replaced twice leaves nothing to take back', () => {
    const history = createHistory()
    typeInto(history, 'old')
    history.sync('old')
    history.sync('')
    history.sync('old')
    expect(history.undo('old')).toBe(null)
  })

  test('an edit the app did not take can still be taken back', () => {
    const history = createHistory()
    typeInto(history, 'ab')
    history.record('ab', 'abc', 3)
    history.sync('ab')
    expect(history.undo('ab')).toEqual({ text: '', caret: 0 })
  })

  test('an accepted edit is never taken for a refused one', () => {
    const history = createHistory()
    typeInto(history, 'ab')
    history.record('ab', 'abc', 3)
    history.sync('abc')
    expect(history.undo('ab')).toBe(null)
    expect(history.redo('ab')).toBe(null)
  })

  test.each([
    ['moves the caret', 1, { text: 'get', caret: 1 }],
    ['keeps the caret', 3, { text: '', caret: 0 }]
  ])('an unchanged edit that %s', (_, caret, undone) => {
    const history = createHistory()
    typeInto(history, 'get')
    history.record('get', 'get', caret)
    const next = 'get'.slice(0, caret) + 'x' + 'get'.slice(caret)
    history.record('get', next, caret + 1)
    expect(history.undo(next)).toEqual(undone)
  })

  test('remembers only the latest steps', () => {
    const history = createHistory()
    let value = typeInto(history, ' '.repeat(150))
    let steps = 0
    for (let entry; (entry = history.undo(value)); value = entry.text) {
      steps += 1
    }
    expect(steps).toBe(100)
  })
})
