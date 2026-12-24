const HTTP_URL = /https?:\/\/[^\s.,;:!?"'<>()][^\s]*/i
const BARE_URL =
  /(?=[\p{L}\p{N}])(?<![\p{L}\p{N}][\p{M}-]*\.?)[\p{L}\p{N}][\p{L}\p{M}\p{N}-]*(?:\.[\p{L}\p{M}\p{N}-]+)*\.(?:xn--[a-z0-9-]+|\p{L}\p{M}*\p{L}[\p{L}\p{M}]*)(?::\d+)?(?:[/?#][^\s]*)?/iu
const EMAIL = /(?<![^\s<(])[^\s@/]+@[^\s@/]+/g
const PROTOCOL = /^https?:\/\//i

const PUNCTUATION = new Set('.,;:!?…。、，！？；："\'”’»>')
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

export const findRawUrl = text =>
  trimPunctuation(
    (HTTP_URL.exec(text) ?? BARE_URL.exec(maskEmails(text)) ?? [''])[0]
  )

export const urlStart = (text, raw) => maskEmails(text).indexOf(raw)

export const withProtocol = raw =>
  raw === '' || PROTOCOL.test(raw) ? raw : `https://${raw}`
