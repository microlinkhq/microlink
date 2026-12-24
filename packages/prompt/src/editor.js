const CLOSE_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'

const ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

const escapeHtml = text => text.replace(/[&<>"']/g, char => ENTITIES[char])

const SEGMENT_HTML = {
  text: escapeHtml,
  action: text => `<span data-prompt-action>${escapeHtml(text)}</span>`,
  url: text =>
    `<span data-prompt-url contenteditable="false">${escapeHtml(text)}` +
    `<span data-prompt-remove role="button" tabindex="-1" aria-label="Remove URL">${CLOSE_ICON}</span></span>`
}

export const segmentsHtml = segments =>
  segments.map(({ type, text }) => SEGMENT_HTML[type](text)).join('')

/** A URL the caret is inside of stays plain text: a chip would push the caret out while it is typed. */
export const openUrlAt = (segments, caret) => {
  let start = 0
  return segments.map(segment => {
    const end = start + segment.text.length
    const holdsCaret = start < caret && caret < end
    start = end
    return holdsCaret && segment.type === 'url'
      ? { type: 'text', text: segment.text }
      : segment
  })
}

export const LINE_BREAK = /[\r\n\u2028\u2029]/
const LINE_BREAKS = new RegExp(`${LINE_BREAK.source}+`, 'g')

export const singleLine = text =>
  text.replace(/\u00a0/g, ' ').replace(LINE_BREAKS, ' ')

export const readText = el => singleLine(el.textContent)

const rangeAtPoint = (x, y) => {
  const position = document.caretPositionFromPoint?.(x, y)
  if (!position) return document.caretRangeFromPoint?.(x, y)
  const range = document.createRange()
  range.setStart(position.offsetNode, position.offset)
  return range
}

export const setCaretAtPoint = (el, { clientX, clientY }) => {
  const range = rangeAtPoint(clientX, clientY)
  if (range) {
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
  setCaret(el, getCaret(el) ?? el.textContent.length)
}

const LATIN_LETTER = /^[a-z]$/i

export const historyStepOf = event => {
  const { key, code, metaKey, ctrlKey, altKey, shiftKey } = event
  if (altKey || !(metaKey || ctrlKey)) return undefined
  const letter = (
    LATIN_LETTER.test(key) ? key : code.replace('Key', '')
  ).toLowerCase()
  if (letter === 'z') return shiftKey ? 'redo' : 'undo'
  return letter === 'y' && ctrlKey ? 'redo' : undefined
}

export const isRemoveButton = target =>
  Boolean(target.closest('[data-prompt-remove]'))

export const getCaret = el => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!el.contains(range.endContainer)) return null
  const before = range.cloneRange()
  before.selectNodeContents(el)
  before.setEnd(range.endContainer, range.endOffset)
  return before.toString().length
}

const placeCaret = (range, node, offset) => {
  const chip = node.parentElement.closest('[data-prompt-url]')
  if (!chip) range.setStart(node, offset)
  else if (offset === 0) range.setStartBefore(chip)
  else range.setStartAfter(chip)
}

export const setCaret = (el, offset) => {
  const selection = window.getSelection()
  if (!selection) return
  const range = document.createRange()
  range.selectNodeContents(el)
  const walker = document.createTreeWalker(el, window.NodeFilter.SHOW_TEXT)
  let remaining = offset
  let node = walker.nextNode()
  while (node && remaining > node.textContent.length) {
    remaining -= node.textContent.length
    node = walker.nextNode()
  }
  if (node) placeCaret(range, node, remaining)
  range.collapse(Boolean(node))
  selection.removeAllRanges()
  selection.addRange(range)
}

const EDGE_KEYS = { Home: 'start', End: 'end' }
const EDGE_ARROWS = { ArrowLeft: 'start', ArrowRight: 'end' }

export const edgeOf = ({ key, metaKey, ctrlKey, altKey }) => {
  if (altKey || ctrlKey) return undefined
  return metaKey ? EDGE_ARROWS[key] : EDGE_KEYS[key]
}

/** Browsers stop at the URL chip on the way to an edge of the line. */
export const moveToEdge = (el, edge, { extend }) => {
  const selection = window.getSelection()
  const offset = edge === 'start' ? 0 : el.childNodes.length
  if (extend) selection.extend(el, offset)
  else selection.collapse(el, offset)
  el.scrollLeft = edge === 'start' ? 0 : el.scrollWidth
}
