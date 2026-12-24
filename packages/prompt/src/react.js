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
  isRemoveButton,
  moveToEdge,
  openUrlAt,
  readText,
  segmentsHtml,
  setCaret,
  singleLine
} from './editor.js'
import { withoutUrl } from './index.js'

const TYPING_SETTLE_MS = 500

const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

const SAFARI_COMPOSING_KEY = 229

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

const useBrand = (hostname, iconUrl) => {
  const loadBrand = useMemo(
    () => (iconUrl ? createBrandLoader(iconUrl) : null),
    [iconUrl]
  )
  const [loaded, setLoaded] = useState(null)

  useEffect(() => {
    if (!hostname || !loadBrand) return undefined
    let cancelled = false
    const timer = setTimeout(
      async () => {
        const brand = await loadBrand(hostname)
        if (!cancelled) setLoaded({ hostname, brand })
      },
      loadBrand.has(hostname) ? 0 : TYPING_SETTLE_MS
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [hostname, loadBrand])

  return loaded?.hostname === hostname ? loaded.brand : null
}

/**
 * A one-line field that highlights the action and the URL of a sentence while
 * it is typed. `prompt` is the parsed `value`; `iconUrl` gives the URL its icon
 * and tint, and has to be a stable function.
 */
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
  const [typedAt, setTypedAt] = useState(null)
  const brand = useBrand(brandHostname(prompt.url), iconUrl)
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

  const change = (text, caret) => {
    nextCaret.current = caret
    edited.current = true
    setEdits(count => count + 1)
    setTypedAt(caret)
    onChange(text)
  }

  const readChange = el => change(readText(el), getCaret(el))

  const onPaste = event => {
    event.preventDefault()
    const text = singleLine(event.clipboardData.getData('text/plain'))
    document.execCommand('insertText', false, text)
  }

  const onClick = event => {
    if (disabled || !isRemoveButton(event.target)) return
    const text = withoutUrl(value, prompt.raw)
    event.currentTarget.focus()
    change(text, text.length)
  }

  const onKeyDown = event => {
    const edge = edgeOf(event)
    if (edge) {
      event.preventDefault()
      moveToEdge(event.currentTarget, edge, { extend: event.shiftKey })
      return
    }
    if (event.key !== 'Enter') return
    if (isComposing(event)) return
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
      setTypedAt(null)
      onBlur?.(event)
    },
    dangerouslySetInnerHTML: innerHtml
  })
})
