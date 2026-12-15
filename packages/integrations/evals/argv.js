export const splitWords = command => {
  const words = []
  let word = ''
  let quote = null
  let started = false
  for (const char of command.trim()) {
    if (quote) {
      if (char === quote) quote = null
      else word += char
    } else if (char === "'" || char === '"') {
      quote = char
      started = true
    } else if (/\s/.test(char)) {
      if (started || word) words.push(word)
      word = ''
      started = false
    } else {
      word += char
    }
  }
  if (quote) throw new Error(`unbalanced quote in ${command}`)
  if (started || word) words.push(word)
  return words
}

const parseJson = value => {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

const sortKeys = value =>
  Array.isArray(value)
    ? value.map(sortKeys)
    : value && typeof value === 'object'
      ? Object.fromEntries(
        Object.keys(value)
          .sort()
          .map(key => [key, sortKeys(value[key])])
      )
      : value

const canonicalArg = arg => {
  const json = /^[[{]/.test(arg) ? parseJson(arg) : undefined
  if (json !== undefined) return JSON.stringify(sortKeys(json))
  return /^https?:\/\//.test(arg) ? arg.replace(/\/+$/, '') : arg
}

export const sameInvocation = (expected, actual) =>
  expected.name === actual.name &&
  expected.args.length === actual.args.length &&
  expected.args.every(
    (arg, index) => canonicalArg(arg) === canonicalArg(actual.args[index])
  )

export const invocationOf = command => {
  const [name, ...args] = splitWords(command)
  return { name, args }
}
