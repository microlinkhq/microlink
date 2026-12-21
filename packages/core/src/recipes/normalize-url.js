'use strict'

function isPlausibleHostname (hostname) {
  const host = hostname.replace(/\.$/, '').toLowerCase()
  if (host === '') return false
  if (host === 'localhost') return true
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return true
  if (!host.includes('.')) return false
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(
    host
  )
}

function normalizeUrl (value) {
  const trimmed = value.trim()
  if (trimmed === '') return null

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`

  try {
    const parsed = new URL(withProtocol)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!isPlausibleHostname(parsed.hostname)) return null
    return parsed.toString()
  } catch {
    return null
  }
}

module.exports = { normalizeUrl }
