import { isDeepStrictEqual } from 'node:util'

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

export const parseJson = value => {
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

const isOption = arg => arg.startsWith('-')

const splitInlineValues = args =>
  args.flatMap(arg => {
    const match = /^(--[^=]+)=(.*)$/s.exec(arg)
    return match ? [match[1], match[2]] : [arg]
  })

const optionsTakingValues = args =>
  new Set(
    args.filter(
      (arg, index) =>
        isOption(arg) && index + 1 < args.length && !isOption(args[index + 1])
    )
  )

const parseArgs = (args, valueOptions) => {
  const options = []
  const positionals = []
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (valueOptions.has(arg)) {
      options.push(`${arg} ${canonicalArg(args[++index] ?? '')}`)
    } else if (isOption(arg)) options.push(arg)
    else positionals.push(canonicalArg(arg))
  }
  return { options: options.sort(), positionals }
}

export const sameInvocation = (expected, actual) => {
  if (expected.name !== actual.name) return false
  const expectedArgs = splitInlineValues(expected.args)
  const valueOptions = optionsTakingValues(expectedArgs)
  return isDeepStrictEqual(
    parseArgs(expectedArgs, valueOptions),
    parseArgs(splitInlineValues(actual.args), valueOptions)
  )
}

export const invocationOf = command => {
  const [name, ...args] = splitWords(command)
  return { name, args }
}
