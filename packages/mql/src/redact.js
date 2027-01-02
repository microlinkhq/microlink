'use strict'

const REDACTED = '[redacted]'

const SECRET_MIN_LENGTH = 4
const SECRET_PART_MIN_LENGTH = 8

const CREDENTIAL_HEADERS = [
  'x-api-key',
  'authorization',
  'proxy-authorization',
  'cookie'
]
const CREDENTIAL_PARAMS = ['apikey', 'api_key', 'x-api-key']
const FORWARDED_HEADER_PREFIXES = ['x-api-header-', 'headers.']

const isForwarded = name =>
  FORWARDED_HEADER_PREFIXES.some(prefix => name.startsWith(prefix))

const isSecretHeader = name =>
  CREDENTIAL_HEADERS.includes(name) || isForwarded(name)

const isSecretParam = name =>
  CREDENTIAL_PARAMS.includes(name) || isForwarded(name)

const decoded = text => {
  try {
    return decodeURIComponent(text)
  } catch (_) {
    return text
  }
}

const passwordsOf = value => {
  try {
    const { password } = new URL(value)
    return [password, decoded(password)]
  } catch (_) {
    return []
  }
}

const headerEntries = headers => {
  if (Array.isArray(headers)) return headers
  return typeof headers?.entries === 'function'
    ? [...headers.entries()]
    : Object.entries(headers ?? {})
}

const headerSecrets = headers =>
  headerEntries(headers)
    .filter(
      ([name, value]) =>
        value != null && isSecretHeader(String(name).toLowerCase())
    )
    .map(([, value]) => String(value).trim())

const queryOf = url => new URLSearchParams(url.slice(url.indexOf('?') + 1))

const querySecrets = url =>
  [...queryOf(url)].flatMap(([name, value]) => {
    const key = name.toLowerCase()
    if (isSecretParam(key)) return [value]
    const passwords = key.startsWith('proxy') ? passwordsOf(value) : []
    return passwords.some(Boolean) ? [value, ...passwords] : []
  })

const urlSecrets = url => [...passwordsOf(url), ...querySecrets(url)]

const partsOf = secret =>
  secret
    .split(/[;\s]+/)
    .flatMap(part => [part, part.slice(part.indexOf('=') + 1)])
    .filter(part => part.length >= SECRET_PART_MIN_LENGTH)

const spellingsOf = secret => {
  const query = new URLSearchParams({ '': secret })
  return [
    secret,
    encodeURIComponent(query.get('')),
    query.toString().slice(1),
    JSON.stringify(secret).slice(1, -1)
  ]
}

const requestSecrets = ({ url, headers }) => [
  ...headerSecrets(headers),
  ...urlSecrets(url)
]

const createRedact = requests => {
  const secrets = requests
    .flatMap(requestSecrets)
    .filter(secret => secret.length >= SECRET_MIN_LENGTH)
    .flatMap(secret => [secret, ...partsOf(secret)])
    .flatMap(spellingsOf)
  const longestFirst = [...new Set(secrets)].sort((a, b) => b.length - a.length)
  return text =>
    longestFirst.reduce(
      (redacted, secret) => redacted.replaceAll(secret, REDACTED),
      text
    )
}

module.exports = createRedact
