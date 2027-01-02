const ACCENTS = /(?<=[\p{Script=Latin}\p{Script=Greek}])\p{M}+/gu
const NON_ASCII = /[^\p{ASCII}]/u
const CLUSTERS = /\P{M}\p{M}+|[^\p{ASCII}]/gu

const unaccented = cluster => {
  const decomposed = cluster.normalize('NFD')
  const base = decomposed.replace(ACCENTS, '')
  return base === decomposed ? cluster : base
}

const composed = cluster => {
  const joined = cluster.normalize('NFC')
  return joined.length <= cluster.length ? joined : cluster
}

export const withoutDiacritics = text => text.replace(CLUSTERS, unaccented)

const asTyped = text => ({
  words: text,
  indexOf: position => position,
  positionOf: index => index,
  slice: (start, end) => text.slice(start, end)
})

const read = (text, spell) => {
  const shifts = []
  let shift = 0
  const words = text.replace(CLUSTERS, (cluster, position) => {
    const spelling = spell(cluster)
    if (spelling.length !== cluster.length) {
      const from = position - shift + spelling.length
      shift += cluster.length - spelling.length
      shifts.push({ from, shift })
    }
    return spelling
  })
  const positionOf = index =>
    index + (shifts.findLast(({ from }) => from <= index)?.shift ?? 0)

  return {
    words,
    indexOf: position =>
      text.slice(0, position).replace(CLUSTERS, spell).length,
    positionOf,
    slice: (start, end) => text.slice(positionOf(start), positionOf(end))
  }
}

export const readingsOf = text => {
  if (!NON_ASCII.test(text)) return [asTyped(text)]
  const plain = read(text, unaccented)
  const accented = read(text, composed)
  return plain.words === accented.words ? [plain] : [plain, accented]
}
