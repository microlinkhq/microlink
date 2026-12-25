// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  createElement,
  createRef,
  startTransition,
  Suspense,
  useState
} from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { parse } from '../src/index.js'
import { PromptInput } from '../src/react.js'

const onSubmit = vi.fn()
const onValue = vi.fn()

const Field = ({ initial, ...props }) => {
  const [value, setValue] = useState(initial)
  return createElement(PromptInput, {
    'aria-label': 'Prompt',
    value,
    prompt: parse(value),
    onChange: next => {
      onValue(next)
      setValue(next)
    },
    onSubmit,
    ...props
  })
}

const field = () => screen.getByRole('textbox')
const show = (initial, props) =>
  render(createElement(Field, { initial, ...props }))

const type = text => {
  field().textContent = text
  window.getSelection().selectAllChildren(field())
  window.getSelection().collapseToEnd()
  fireEvent.input(field())
}

const caret = () => {
  const range = window.getSelection().getRangeAt(0).cloneRange()
  range.setStart(field(), 0)
  return range.toString().length
}

beforeEach(() => {
  onSubmit.mockReset()
  onValue.mockReset()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('PromptInput', () => {
  test('highlights the action and locks the URL in a chip', () => {
    show('take screenshot of apple.com')
    expect(field().querySelector('[data-prompt-action]').textContent).toBe(
      'take screenshot'
    )
    const chip = field().querySelector('[data-prompt-url]')
    expect(chip.textContent).toBe('apple.com')
    expect(chip.getAttribute('contenteditable')).toBe('false')
  })

  test('reports what is typed and keeps the caret after it', () => {
    show('')
    act(() => field().focus())
    type('get html of a.com')
    expect(onValue).toHaveBeenLastCalledWith('get html of a.com')
    expect(field().querySelector('[data-prompt-url]')).not.toBe(null)
    expect(caret()).toBe('get html of a.com'.length)
  })

  test('locks the URL only once the caret leaves it', () => {
    show('')
    act(() => field().focus())
    const typeUpTo = (text, offset) => {
      field().textContent = text
      window.getSelection().collapse(field().firstChild, offset)
      fireEvent.input(field())
    }
    const chip = () => field().querySelector('[data-prompt-url]')

    typeUpTo('stripe.cget html', 'stripe.c'.length)
    expect(chip()).toBe(null)
    expect(caret()).toBe('stripe.c'.length)

    typeUpTo('stripe.com get html', 'stripe.com '.length)
    expect(chip().textContent).toBe('stripe.com')

    typeUpTo('stripe.cget html', 'stripe.c'.length)
    act(() => field().blur())
    expect(chip()).not.toBe(null)
  })

  test('puts the caret at the end when it gets focus', () => {
    show('get html of a.com')
    act(() => field().focus())
    expect(caret()).toBe('get html of a.com'.length)
  })

  test.each([
    [{ key: 'Home' }, 0, ''],
    [{ key: 'ArrowLeft', metaKey: true }, 0, ''],
    [{ key: 'Home', shiftKey: true }, 0, 'get html of a.com'],
    [{ key: 'End' }, 'get html of a.com'.length, '']
  ])('%o goes past the URL to the edge', (key, at, selected) => {
    show('get html of a.com')
    act(() => field().focus())
    fireEvent.keyDown(field(), key)
    const selection = window.getSelection()
    expect(selection.toString()).toBe(selected)
    const range = document.createRange()
    range.setStart(field(), 0)
    range.setEnd(selection.focusNode, selection.focusOffset)
    expect(range.toString().length).toBe(at)
  })

  test('shows typed HTML as text', () => {
    show('<img src=x onerror=alert(1)> of a.com')
    expect(field().querySelector('img')).toBe(null)
    expect(field().textContent).toBe('<img src=x onerror=alert(1)> of a.com')
  })

  test('a URL cannot break out of its chip', () => {
    show('https://a.com/"><img/src=x>')
    expect(field().querySelector('img')).toBe(null)
  })

  test('removes the URL and stays focused', () => {
    show('get html of a.com')
    fireEvent.click(field().querySelector('[data-prompt-remove]'))
    expect(onValue).toHaveBeenLastCalledWith('get html of ')
    expect(document.activeElement).toBe(field())
  })

  test('Enter submits, on one line', () => {
    show('get html of a.com')
    expect(fireEvent.keyDown(field(), { key: 'Enter' })).toBe(false)
    expect(onSubmit).toHaveBeenCalledOnce()
    fireEvent.keyDown(field(), { key: 'a' })
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  test('waits for an input method to finish the word', () => {
    show('')
    field().textContent = 'け'
    fireEvent.input(field(), { isComposing: true })
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })
    expect(onValue).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.compositionEnd(field())
    expect(onValue).toHaveBeenLastCalledWith('け')
  })

  test('pastes several lines as one line of text', () => {
    show('')
    document.execCommand = vi.fn()
    fireEvent.paste(field(), {
      clipboardData: { getData: () => 'get html\nof a.com' }
    })
    expect(document.execCommand).toHaveBeenCalledWith(
      'insertText',
      false,
      'get html of a.com'
    )
  })

  const undoKey = { key: 'z', metaKey: true }

  test.each([
    [undoKey, { key: 'z', metaKey: true, shiftKey: true }],
    [
      { key: 'z', ctrlKey: true },
      { key: 'y', ctrlKey: true }
    ]
  ])('undoes and redoes with %o', (undo, redo) => {
    show('')
    act(() => field().focus())
    type('get')
    type('get html of a.com')
    expect(fireEvent.keyDown(field(), undo)).toBe(false)
    expect(field().textContent).toBe('get')
    expect(caret()).toBe(3)
    fireEvent.keyDown(field(), redo)
    expect(onValue).toHaveBeenLastCalledWith('get html of a.com')
    expect(caret()).toBe('get html of a.com'.length)
  })

  test('reads the key a browser sends with Shift', () => {
    show('')
    type('get')
    fireEvent.keyDown(field(), undoKey)
    fireEvent.keyDown(field(), { key: 'Z', metaKey: true, shiftKey: true })
    expect(field().textContent).toBe('get')
  })

  test.each([
    { key: 'z' },
    { key: 'z', ctrlKey: true, altKey: true },
    { key: 'y', metaKey: true },
    { key: 'z', metaKey: true, isComposing: true },
    { key: 'Home', isComposing: true }
  ])('leaves %o to the browser', key => {
    show('')
    type('get')
    onValue.mockReset()
    expect(fireEvent.keyDown(field(), key)).toBe(true)
    expect(onValue).not.toHaveBeenCalled()
  })

  test('reads the shortcut on a layout without latin letters', () => {
    show('')
    type('get')
    fireEvent.keyDown(field(), { key: 'я', code: 'KeyZ', metaKey: true })
    expect(field().textContent).toBe('')
  })

  const historyInput = inputType =>
    fireEvent(
      field(),
      new window.InputEvent('beforeinput', {
        inputType,
        bubbles: true,
        cancelable: true
      })
    )

  test('undoes and redoes from the menu of the browser', () => {
    show('')
    type('get')
    let prevented
    act(() => {
      prevented = !historyInput('historyUndo')
    })
    expect(prevented).toBe(true)
    expect(field().textContent).toBe('')
    act(() => {
      historyInput('historyRedo')
    })
    expect(field().textContent).toBe('get')
    expect(historyInput('insertText')).toBe(true)
  })

  test('disabled, the menu of the browser does not undo', () => {
    const { rerender } = show('')
    type('get')
    onValue.mockReset()
    rerender(createElement(Field, { initial: '', disabled: true }))
    act(() => {
      historyInput('historyUndo')
    })
    expect(onValue).not.toHaveBeenCalled()
  })

  test('the menu of the browser acts on what is shown, not on a pending render', () => {
    const pending = new Promise(() => {})
    const Suspend = ({ active }) => {
      if (active) throw pending
      return null
    }
    let replace
    const App = () => {
      const [value, setValue] = useState('')
      const [suspended, setSuspended] = useState(false)
      replace = text =>
        startTransition(() => {
          setValue(text)
          setSuspended(true)
        })
      return createElement(
        Suspense,
        { fallback: null },
        createElement(PromptInput, {
          'aria-label': 'Prompt',
          value,
          prompt: parse(value),
          onChange: setValue
        }),
        createElement(Suspend, { active: suspended })
      )
    }
    render(createElement(App))
    type('get')
    act(() => replace('from elsewhere'))
    act(() => {
      historyInput('historyUndo')
    })
    expect(field().textContent).toBe('')
  })

  test('does not bring back a draft once the app has taken the edit', () => {
    let replace
    const App = () => {
      const [value, setValue] = useState('')
      replace = setValue
      return createElement(PromptInput, {
        'aria-label': 'Prompt',
        value,
        prompt: parse(value),
        onChange: setValue
      })
    }
    render(createElement(App))
    type('old')
    fireEvent.keyDown(field(), undoKey)
    type('new')
    act(() => replace(''))
    fireEvent.keyDown(field(), { key: 'z', metaKey: true, shiftKey: true })
    expect(field().textContent).toBe('')
  })

  test('a new draft cannot undo into an earlier one', () => {
    let replace
    const App = () => {
      const [value, setValue] = useState('')
      replace = setValue
      return createElement(PromptInput, {
        'aria-label': 'Prompt',
        value,
        prompt: parse(value),
        onChange: setValue
      })
    }
    render(createElement(App))
    type('old')
    act(() => replace(''))
    act(() => replace('old'))
    fireEvent.keyDown(field(), undoKey)
    expect(field().textContent).toBe('old')
  })

  test('disabled, it does not undo', () => {
    const { rerender } = show('')
    type('get')
    onValue.mockReset()
    rerender(createElement(Field, { initial: '', disabled: true }))
    fireEvent.keyDown(field(), undoKey)
    expect(onValue).not.toHaveBeenCalled()
  })

  test('locks the URL when the app replaces the value', () => {
    const props = { 'aria-label': 'Prompt', onChange: () => {} }
    const view = value =>
      createElement(PromptInput, { ...props, value, prompt: parse(value) })
    const { rerender } = render(view('pdf of a.co'))
    act(() => field().focus())
    field().textContent = 'pdf of a.com'
    window.getSelection().collapse(field().firstChild, 9)
    fireEvent.input(field())
    rerender(view('pdf of b.org now'))
    expect(field().querySelector('[data-prompt-url]').textContent).toBe('b.org')
  })

  test('drops several lines as one line', () => {
    show('get')
    document.execCommand = vi.fn()
    const drop = text =>
      fireEvent.drop(field(), { dataTransfer: { getData: () => text } })
    expect(drop('one')).toBe(true)
    expect(document.execCommand).not.toHaveBeenCalled()
    expect(drop('one\ntwo')).toBe(false)
    expect(document.execCommand).toHaveBeenCalledWith(
      'insertText',
      false,
      'one two'
    )
    expect(caret()).toBe(3)
  })

  const dropLines = () =>
    fireEvent.drop(field(), { dataTransfer: { getData: () => 'a\nb' } })

  const textBeforeCaretAtDrop = () => {
    let before
    document.execCommand = vi.fn(() => {
      before = caret()
    })
    dropLines()
    return before
  }

  test.each([
    [
      'caretPositionFromPoint',
      (node, offset) => ({ offsetNode: node, offset })
    ],
    [
      'caretRangeFromPoint',
      (node, offset) => {
        const range = document.createRange()
        range.setStart(node, offset)
        return range
      }
    ]
  ])('drops where %s points', (name, answer) => {
    show('hello')
    document[name] = () => answer(field().firstChild, 2)
    expect(textBeforeCaretAtDrop()).toBe(2)
    delete document[name]
  })

  test('drops at the end when the point is outside the field', () => {
    show('hello')
    document.caretPositionFromPoint = () => ({
      offsetNode: document.body,
      offset: 0
    })
    expect(textBeforeCaretAtDrop()).toBe(5)
    delete document.caretPositionFromPoint
  })

  test('disabled, it takes no drop', () => {
    show('get', { disabled: true })
    document.execCommand = vi.fn()
    expect(dropLines()).toBe(true)
    expect(document.execCommand).not.toHaveBeenCalled()
  })

  test('keeps the height of a line when empty', () => {
    const sheet = document.createElement('style')
    sheet.textContent = readFileSync(
      resolve(import.meta.dirname, '../src/style.css'),
      'utf8'
    )
    document.head.append(sheet)
    show('')
    expect(window.getComputedStyle(field()).minHeight).toBe('30px')
    sheet.remove()
  })

  test('enabled, it is reached with Tab and not marked disabled', () => {
    show('get')
    expect(field().tabIndex).toBe(0)
    expect(field().hasAttribute('aria-disabled')).toBe(false)
  })

  test('only the remove button removes the URL', () => {
    show('get html of a.com')
    const action = field().querySelector('[data-prompt-action]')
    expect(fireEvent.mouseDown(action)).toBe(true)
    fireEvent.click(action)
    expect(onValue).not.toHaveBeenCalled()
    const remove = field().querySelector('[data-prompt-remove]')
    expect(fireEvent.mouseDown(remove)).toBe(false)
  })

  test('a click keeps the caret where it landed', () => {
    show('get html')
    window.getSelection().collapse(field().querySelector('span').firstChild, 2)
    fireEvent.mouseDown(field())
    fireEvent.focusIn(field())
    expect(caret()).toBe(2)
  })

  test('leaves the selection alone while it has no focus', () => {
    const view = value =>
      createElement(PromptInput, {
        value,
        prompt: parse(value),
        onChange: () => {}
      })
    const { rerender } = render(view('get'))
    window.getSelection().removeAllRanges()
    rerender(view('get html'))
    expect(window.getSelection().rangeCount).toBe(0)
  })

  const typeWithCaret = (text, offset) => {
    field().textContent = text
    window.getSelection().collapse(field().firstChild, offset)
    fireEvent.input(field())
  }

  const caretNode = () => window.getSelection().getRangeAt(0).startContainer

  test('locks a URL the caret is right before', () => {
    show('')
    act(() => field().focus())
    typeWithCaret('pdf a.com', 4)
    expect(field().querySelector('[data-prompt-url]')).not.toBe(null)
  })

  test('keeps the action highlighted while the caret is in it', () => {
    show('')
    act(() => field().focus())
    typeWithCaret('get html', 2)
    expect(field().querySelector('[data-prompt-action]')).not.toBe(null)
  })

  test('keeps the caret at the end of the action inside it', () => {
    show('')
    act(() => field().focus())
    typeWithCaret('get html now', 8)
    expect(caretNode()).toBe(
      field().querySelector('[data-prompt-action]').firstChild
    )
  })

  test.each([
    ['after', 'pdf a.com', 9],
    ['before', 'a.com pdf', 0]
  ])('puts the caret %s the chip, never in it', (_, text, offset) => {
    show('')
    act(() => field().focus())
    typeWithCaret(text, offset)
    const chip = field().querySelector('[data-prompt-url]')
    expect(chip.contains(caretNode())).toBe(false)
    expect(caret()).toBe(offset)
  })

  test('puts the caret at the end when the segments lag behind', () => {
    render(
      createElement(PromptInput, {
        value: 'get html now',
        prompt: parse('get'),
        onChange: () => {}
      })
    )
    act(() => field().focus())
    expect(caret()).toBe('get'.length)
  })

  test('reads the non-breaking spaces a browser types as spaces', () => {
    show('')
    type('get\u00a0html')
    expect(onValue).toHaveBeenLastCalledWith('get html')
  })

  test('reads an edit made without a selection', () => {
    show('')
    field().textContent = 'get'
    window.getSelection().removeAllRanges()
    fireEvent.input(field())
    expect(onValue).toHaveBeenLastCalledWith('get')
  })

  test.each([
    { key: 'Home', altKey: true },
    { key: 'Home', ctrlKey: true }
  ])('leaves %o to the browser too', key => {
    show('get')
    expect(fireEvent.keyDown(field(), key)).toBe(true)
  })

  test('scrolls to the edge it moves to', () => {
    show('get html of a.com')
    let scrolled = 0
    Object.defineProperties(field(), {
      scrollWidth: { value: 500 },
      scrollLeft: { set: value => (scrolled = value), get: () => scrolled }
    })
    act(() => field().focus())
    fireEvent.keyDown(field(), { key: 'End' })
    expect(scrolled).toBe(500)
    fireEvent.keyDown(field(), { key: 'Home' })
    expect(scrolled).toBe(0)
  })

  test('takes the line separators of other apps as line breaks', () => {
    show('get')
    document.execCommand = vi.fn()
    fireEvent.drop(field(), {
      dataTransfer: { getData: () => 'one\u2028two\u2029three' }
    })
    expect(document.execCommand).toHaveBeenCalledWith(
      'insertText',
      false,
      'one two three'
    )
  })

  test('gives its element and keeps the handlers of the app', () => {
    const ref = createRef()
    const onKeyDown = vi.fn()
    show('get html', { ref, onKeyDown })
    expect(ref.current).toBe(field())
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onKeyDown).toHaveBeenCalledOnce()
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  test('an app that handles a key keeps it from submitting', () => {
    show('get html', { onKeyDown: event => event.preventDefault() })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  test('shows the value, not what the app refused', () => {
    show('get', { onChange: () => {} })
    type('get html')
    expect(field().textContent).toBe('get')
  })

  test('drops the formatting a browser adds', () => {
    show('get html')
    field().innerHTML = '<b>get html</b>'
    fireEvent.input(field())
    expect(field().querySelector('b')).toBe(null)
    expect(field().textContent).toBe('get html')
  })

  test('Enter that accepts a word in Safari does not submit', () => {
    show('get html')
    fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  test('a click does not rebuild the text it lands on', () => {
    show('get html of a.com')
    const action = field().querySelector('[data-prompt-action]')
    fireEvent.mouseDown(action)
    act(() => field().focus())
    expect(field().contains(action)).toBe(true)
  })

  test('disabled, it cannot be edited or submitted', () => {
    show('get html of a.com', { disabled: true })
    expect(field().getAttribute('contenteditable')).toBe('false')
    expect(field().getAttribute('aria-disabled')).toBe('true')
    expect(field().tabIndex).toBe(-1)
    fireEvent.keyDown(field(), { key: 'Enter' })
    fireEvent.click(field().querySelector('[data-prompt-remove]'))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onValue).not.toHaveBeenCalled()
  })
})

describe('the URL icon', () => {
  const iconUrl = hostname => `/icon/${hostname}`
  const requested = []

  beforeEach(() => {
    requested.length = 0
    vi.useFakeTimers()
    vi.stubGlobal(
      'Image',
      class {
        get src () {
          return requested.at(-1)
        }

        set src (value) {
          requested.push(value)
          queueMicrotask(() => this.onload())
        }
      }
    )
  })

  const settle = () => act(async () => vi.advanceTimersByTimeAsync(1000))

  const shownIcon = () => field().style.getPropertyValue('--prompt-url-icon')

  test('a slow icon does not replace the one of the URL typed after it', async () => {
    const images = []
    vi.stubGlobal(
      'Image',
      class {
        constructor () {
          images.push(this)
        }
      }
    )
    show('get html of slow.com', { iconUrl })
    await settle()
    type('get html of fast.com')
    await settle()
    await act(async () => images[1].onload())
    await act(async () => images[0].onload())
    expect(shownIcon()).toBe('url("/icon/fast.com")')
  })

  test('comes back without a wait once it is known', async () => {
    show('get html of seen.com', { iconUrl })
    await settle()
    type('get html of other.com')
    await settle()
    type('get html of seen.com')
    await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(shownIcon()).toBe('url("/icon/seen.com")')
  })

  test('asks for no image without a URL', async () => {
    show('get html', { iconUrl })
    await settle()
    expect(requested).toEqual([])
  })

  test('is never asked for a private hostname', async () => {
    const spy = vi.fn(iconUrl)
    show('get html of http://nas.lan', { iconUrl: spy })
    await settle()
    expect(spy).not.toHaveBeenCalled()
  })

  test('is looked up once typing settles, not on every key', async () => {
    show('get html of a.co', { iconUrl })
    type('get html of a.com')
    expect(requested).toEqual([])
    await settle()
    expect(requested).toEqual(['/icon/a.com'])
    expect(field().style.getPropertyValue('--prompt-url-icon')).toBe(
      'url("/icon/a.com")'
    )
  })

  test('a new function each time neither restarts the wait nor loads twice', async () => {
    const props = () => ({
      initial: 'get html of inline.com',
      iconUrl: hostname => iconUrl(hostname)
    })
    const { rerender } = render(createElement(Field, props()))
    await act(async () => vi.advanceTimersByTimeAsync(400))
    rerender(createElement(Field, props()))
    await act(async () => vi.advanceTimersByTimeAsync(100))
    expect(shownIcon()).toBe('url("/icon/inline.com")')
    expect(requested).toEqual(['/icon/inline.com'])
  })

  test('goes away when the app stops giving one', async () => {
    const props = { initial: 'get html of off.com' }
    const { rerender } = show(props.initial, { iconUrl })
    await settle()
    rerender(createElement(Field, props))
    expect(field().style.getPropertyValue('--prompt-url-icon')).toBe('')
  })

  test('goes away with the URL', async () => {
    show('get html of a.com', { iconUrl })
    await settle()
    type('get html of')
    expect(field().style.getPropertyValue('--prompt-url-icon')).toBe('')
  })
})
