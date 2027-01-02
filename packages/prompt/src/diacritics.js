const ACCENTS = /[\u0300-\u036f]/g
const NON_ASCII = /[^\p{ASCII}]/gu

const baseOf = char => {
  if (char < '\u0080') return char
  const decomposed = char.normalize('NFD')
  const base = decomposed.replace(ACCENTS, '')
  return base === decomposed ? char : base
}

export const withoutDiacritics = text => text.replace(NON_ASCII, baseOf)

const asTyped = text => ({
  words: text,
  indexOf: position => position,
  positionOf: index => index,
  slice: (start, end) => text.slice(start, end)
})

const asPlain = text => {
  let words = ''
  const positions = []
  let position = 0
  for (const char of text) {
    const base = baseOf(char)
    for (let unit = 0; unit < base.length; unit++) {
      positions.push(base === char ? position + unit : position)
    }
    words += base
    position += char.length
  }
  positions.push(position)

  return {
    words,
    indexOf: position => withoutDiacritics(text.slice(0, position)).length,
    positionOf: index => positions[index],
    slice: (start, end) => text.slice(positions[start], positions[end])
  }
}

export const readingsOf = text =>
  withoutDiacritics(text) === text
    ? [asTyped(text)]
    : [asPlain(text), asTyped(text)]
