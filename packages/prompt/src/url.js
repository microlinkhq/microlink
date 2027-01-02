const HTTP_URL = /https?:\/\/(?=\S*[\p{L}\p{N}\p{Extended_Pictographic}])\S+/iu
const BARE_URL =
  /(?=[\p{L}\p{N}])(?<![\p{L}\p{N}][\p{M}_-]*\.?)[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]*(?:\.[\p{L}\p{M}\p{N}_-]+)*\.(?:xn--[a-z0-9-]+|\p{L}\p{M}*\p{L}[\p{L}\p{M}]*)(?::\d+)?(?:[/?#][^\s]*)?/iu
const EMAIL = /(?<![^\s<(])[^\s@/]+@[^\s@/]+/g
const PROTOCOL = /^https?:\/\//i

const UNSPACED =
  '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}ー'
const ASCII_HOST = '[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,}'
const WORDS_BEFORE_HOST = new RegExp(
  `^[^\\s/?#]*[${UNSPACED}](?=${ASCII_HOST})`,
  'iu'
)
const REST_OF_LABEL = `(?![${UNSPACED}]*\\.[a-z0-9])`
const HOST_BEFORE_WORDS = new RegExp(
  `^(?:https?://)?${ASCII_HOST}(?::\\d+)?(?=[${UNSPACED}])${REST_OF_LABEL}`,
  'iu'
)
const WORDS_AFTER_PATH = new RegExp(
  `(?<=[a-z0-9]|^(?:https?://)?[^/]+/)[${UNSPACED}]${REST_OF_LABEL}`,
  'iu'
)

const PUNCTUATION = new Set('.,;:!?…。、，！？；："\'”’»>`）】》」』')
const OPENER_OF = { ')': '(', ']': '[', '}': '{' }

const countOf = (text, char) => text.split(char).length - 1

const trimPunctuation = url => {
  const unopened = Object.fromEntries(
    Object.entries(OPENER_OF).map(([closer, opener]) => [
      closer,
      countOf(url, closer) - countOf(url, opener)
    ])
  )
  let end = url.length
  while (end > 0) {
    const char = url[end - 1]
    if (unopened[char] > 0) unopened[char] -= 1
    else if (!PUNCTUATION.has(char)) break
    end -= 1
  }
  return url.slice(0, end)
}

const maskEmails = text =>
  text.replace(EMAIL, email => ' '.repeat(email.length))

/** Japanese, Chinese and Korean put no space between a host and the words around it. */
const withoutGluedWords = ({ 0: typed, index }) => {
  const before = WORDS_BEFORE_HOST.exec(typed)?.[0].length ?? 0
  const url = typed.slice(before)
  return {
    raw: HOST_BEFORE_WORDS.exec(url)?.[0] ?? url,
    start: index + before
  }
}

export const findUrl = text => {
  const match = HTTP_URL.exec(text) ?? BARE_URL.exec(maskEmails(text))
  if (!match) return { raw: '', start: -1 }
  const { raw, start } = withoutGluedWords(match)
  return { raw: trimPunctuation(raw), start }
}

/** Where the words start again when the end of a path may be one or the other. */
export const certainLength = raw => {
  const words = raw.search(WORDS_AFTER_PATH)
  return words === -1 ? raw.length : words
}

export const urlStart = (text, raw) => {
  const found = findUrl(text)
  return found.raw === raw ? found.start : text.indexOf(raw)
}

export const withProtocol = raw =>
  raw === '' || PROTOCOL.test(raw) ? raw : `https://${raw}`

export const URL_MASK = '|'
