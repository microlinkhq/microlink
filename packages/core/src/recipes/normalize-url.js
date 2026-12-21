'use strict'

function isPlausibleHostname (hostname) {
  const host = hostname.replace(/\.$/, '').toLowerCase()
  if (host === '') return false
  if (host === 'localhost') return true
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return true
  if (!host.includes('.')) return false
  return /^[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)+$/.test(
    host
  )
}

/** The digits after a colon are a port: `example.com:8080` has no protocol. */
const PROTOCOL = /^[a-z][a-z\d+\-.]*:(?!\d)/i

function normalizeUrl (value) {
  const trimmed = value.trim()
  if (trimmed === '') return null

  const withProtocol = PROTOCOL.test(trimmed) ? trimmed : `https://${trimmed}`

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
