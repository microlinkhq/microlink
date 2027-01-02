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

const USERINFO = /^(\s*(?:[a-z][a-z\d+.-]*:[/\\]*)?)([^/\\?#]*)@/i
const ORIGIN = /^[^/\\]*[/\\]*[^/\\]*/

const isForwarded = name =>
  FORWARDED_HEADER_PREFIXES.some(prefix => name.startsWith(prefix))

const isSecretHeader = name =>
  CREDENTIAL_HEADERS.includes(name) || isForwarded(name)

const isSecretParam = name =>
  CREDENTIAL_PARAMS.includes(name) || isForwarded(name)

const isProxyWithUserinfo = (name, value) =>
  name.startsWith('proxy') && value.includes('@')

const isURL = value => {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch (_) {
    return false
  }
}

const decoded = text => {
  try {
    return decodeURIComponent(text)
  } catch (_) {
    return text
  }
}

const userinfoSecrets = value => {
  const userinfo = USERINFO.exec(value)?.[2] ?? ''
  const [username, ...rest] = userinfo.split(':')
  const password = rest.join(':')
  const isCredential =
    password === '' || username.length >= SECRET_PART_MIN_LENGTH
  const secrets = isCredential ? [username, password] : [password]
  return secrets.flatMap(secret => [secret, decoded(secret)])
}

const redactUserinfo = value =>
  value.replace(USERINFO, `$1${encodeURIComponent(REDACTED)}@`)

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
    if (isProxyWithUserinfo(key, value)) {
      return [value, ...userinfoSecrets(value)]
    }
    return isURL(value) ? userinfoSecrets(value) : []
  })

const urlSecrets = url => [...userinfoSecrets(url), ...querySecrets(url)]

const targetOf = ({ url }) => queryOf(url).get('url') ?? ''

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
  const targets = requests.map(targetOf)
  const isTargetStart = secret =>
    targets.some(target => target.startsWith(secret))
  const secrets = requests
    .flatMap(requestSecrets)
    .filter(
      secret => secret.length >= SECRET_MIN_LENGTH && !isTargetStart(secret)
    )
    .flatMap(secret => [secret, ...partsOf(secret)])
    .flatMap(spellingsOf)
  const longestFirst = [...new Set(secrets)].sort((a, b) => b.length - a.length)
  return text =>
    longestFirst.reduce(
      (redacted, secret) => redacted.replaceAll(secret, REDACTED),
      text
    )
}

const redactParam = (param, redact) => {
  const [[name, value] = ['', '']] = new URLSearchParams(param)
  const key = name.toLowerCase()
  const isSecret = isSecretParam(key) || isProxyWithUserinfo(key, value)
  const redacted =
    isSecret && value
      ? REDACTED
      : redact(isURL(value) ? redactUserinfo(value) : value)
  return redacted === value
    ? param
    : `${param.split('=', 1)[0]}=${encodeURIComponent(redacted)}`
}

const redactUrl = (url, redact) => {
  const [base, ...query] = url.split('?')
  const [origin] = ORIGIN.exec(base)
  const path = base.slice(origin.length)
  const params = query
    .join('?')
    .split('&')
    .map(param => redactParam(param, redact))
    .join('&')
  return `${redactUserinfo(origin)}${redact(path)}${
    query.length > 0 ? `?${params}` : ''
  }`
}

const hasEntries = value =>
  value !== null && typeof value === 'object' && Object.keys(value).length > 0

const redactStrings = (value, redact) => {
  const root = { value }
  const pending = [root]
  while (pending.length > 0) {
    const copy = pending.pop()
    for (const [key, item] of Object.entries(copy)) {
      if (typeof item === 'string') copy[key] = redact(item)
      if (hasEntries(item)) {
        copy[key] = Array.isArray(item) ? [...item] : { ...item }
        pending.push(copy[key])
      }
    }
  }
  return root.value
}

module.exports = {
  createRedact,
  isURL,
  redactStrings,
  redactUrl,
  redactUserinfo
}
