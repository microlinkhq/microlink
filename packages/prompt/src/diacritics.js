const NON_ASCII = /[^\p{ASCII}]/gu
const MARKS = /\p{M}+/gu

const baseOf = char => {
  const base = char.normalize('NFD').replace(MARKS, '')
  return base.length === char.length ? base : char
}

export const withoutDiacritics = text => text.replace(NON_ASCII, baseOf)
