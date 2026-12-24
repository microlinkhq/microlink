'use client'

import {
  createElement,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { brandHostname, createBrandLoader } from './brand.js'
import {
  edgeOf,
  getCaret,
  historyStepOf,
  isRemoveButton,
  LINE_BREAK,
  moveToEdge,
  openUrlAt,
  readText,
  segmentsHtml,
  setCaret,
  setCaretAtPoint,
  singleLine
} from './editor.js'
import { createHistory } from './history.js'
import { withoutUrl } from './index.js'

const TYPING_SETTLE_MS = 500

const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

const SAFARI_COMPOSING_KEY = 229
const HISTORY_INPUTS = { historyUndo: 'undo', historyRedo: 'redo' }

const loadBrand = createBrandLoader()

const insertLine = text =>
  document.execCommand('insertText', false, singleLine(text))

const isComposing = ({ nativeEvent }) =>
  nativeEvent.isComposing || nativeEvent.keyCode === SAFARI_COMPOSING_KEY

const both = (theirs, ours) => event => {
  theirs?.(event)
  if (!event.defaultPrevented) ours(event)
}

const brandStyle = brand =>
  brand && {
    '--prompt-url-icon': `url("${brand.icon}")`,
    ...(brand.tint && {
      '--prompt-url-color': brand.tint.color,
      '--prompt-url-background': brand.tint.background,
      '--prompt-url-border': brand.tint.border
    })
  }

const useBrand = icon => {
  const [loaded, setLoaded] = useState(null)

  useEffect(() => {
    if (!icon) return undefined
    let cancelled = false
    const timer = setTimeout(
      async () => {
        const brand = await loadBrand(icon)
        if (!cancelled) setLoaded({ icon, brand })
      },
      loadBrand.has(icon) ? 0 : TYPING_SETTLE_MS
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [icon])

  return loaded?.icon === icon ? loaded.brand : null
}

export const PromptInput = forwardRef(function PromptInput (
  {
    value,
    prompt,
    onChange,
    onSubmit,
    onFocus,
    onBlur,
    iconUrl,
    disabled = false,
    placeholder,
    className,
    ...props
  },
  ref
) {
  const editorRef = useRef(null)
  const nextCaret = useRef(null)
  const edited = useRef(false)
  const [edits, setEdits] = useState(0)
  const clicked = useRef(false)
  const [typed, setTyped] = useState(null)
  const [history] = useState(createHistory)
  const hostname = brandHostname(prompt.url)
  const brand = useBrand(hostname && iconUrl ? iconUrl(hostname) : '')
  const typedAt = typed?.text === value ? typed.caret : null
  const html = segmentsHtml(openUrlAt(prompt.segments, typedAt))
  const innerHtml = useMemo(() => ({ __html: html }), [html])

  useImperativeHandle(ref, () => editorRef.current, [])

  useIsomorphicLayoutEffect(() => {
    const el = editorRef.current
    if (edited.current) el.innerHTML = html
    edited.current = false
    if (document.activeElement === el) {
      setCaret(el, nextCaret.current ?? value.length)
    }
    nextCaret.current = null
  }, [html, edits])

  useIsomorphicLayoutEffect(() => history.sync(value), [history, value])

  const show = (text, caret) => {
    nextCaret.current = caret
    edited.current = true
    setEdits(count => count + 1)
    setTyped({ text, caret })
    onChange(text)
  }

  const change = (text, caret) => {
    history.record(value, text, caret)
    show(text, caret)
  }

  const travel = step => {
    if (disabled) return
    const entry = history[step](value)
    if (entry) show(entry.text, entry.caret)
  }

  const historyInput = useRef(null)
  useIsomorphicLayoutEffect(() => {
    historyInput.current = event => {
      const step = HISTORY_INPUTS[event.inputType]
      if (!step) return
      event.preventDefault()
      travel(step)
    }
  })

  useEffect(() => {
    const el = editorRef.current
    const listener = event => historyInput.current(event)
    el.addEventListener('beforeinput', listener)
    return () => el.removeEventListener('beforeinput', listener)
  }, [])

  const readChange = el => change(readText(el), getCaret(el))

  const onPaste = event => {
    event.preventDefault()
    insertLine(event.clipboardData.getData('text/plain'))
  }

  const onDrop = event => {
    const text = event.dataTransfer.getData('text/plain')
    if (disabled || !LINE_BREAK.test(text)) return
    event.preventDefault()
    event.currentTarget.focus()
    setCaretAtPoint(event.currentTarget, event)
    insertLine(text)
  }

  const onClick = event => {
    if (disabled || !isRemoveButton(event.target)) return
    const text = withoutUrl(value, prompt.raw)
    event.currentTarget.focus()
    change(text, text.length)
  }

  const onKeyDown = event => {
    if (isComposing(event)) return
    const step = historyStepOf(event)
    if (step) {
      event.preventDefault()
      travel(step)
      return
    }
    const edge = edgeOf(event)
    if (edge) {
      event.preventDefault()
      moveToEdge(event.currentTarget, edge, { extend: event.shiftKey })
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (!disabled) onSubmit?.()
  }

  return createElement('div', {
    'aria-multiline': 'false',
    spellCheck: false,
    ...props,
    ref: editorRef,
    role: 'textbox',
    tabIndex: disabled ? -1 : 0,
    'aria-disabled': disabled || undefined,
    'aria-placeholder': placeholder,
    'data-prompt-input': '',
    className,
    style: { ...props.style, ...brandStyle(brand) },
    contentEditable: !disabled,
    suppressContentEditableWarning: true,
    onInput: both(props.onInput, event => {
      if (!event.nativeEvent.isComposing) readChange(event.currentTarget)
    }),
    onCompositionEnd: both(props.onCompositionEnd, event =>
      readChange(event.currentTarget)
    ),
    onPaste: both(props.onPaste, onPaste),
    onDrop: both(props.onDrop, onDrop),
    onMouseDown: both(props.onMouseDown, event => {
      clicked.current = true
      if (isRemoveButton(event.target)) event.preventDefault()
    }),
    onClick: both(props.onClick, onClick),
    onKeyDown: both(props.onKeyDown, onKeyDown),
    onFocus: event => {
      if (!clicked.current) setCaret(event.currentTarget, value.length)
      clicked.current = false
      onFocus?.(event)
    },
    onBlur: event => {
      clicked.current = false
      setTyped(null)
      onBlur?.(event)
    },
    dangerouslySetInnerHTML: innerHtml
  })
})
