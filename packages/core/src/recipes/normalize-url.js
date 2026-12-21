'use strict'

const HOSTNAME =
  /^[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)+$/

function isPlausibleHostname (hostname) {
  const host = hostname.replace(/\.$/, '')
  const isIPv6 = host.startsWith('[')
  return isIPv6 || host === 'localhost' || HOSTNAME.test(host)
}

/** The digits after a colon are a port: `example.com:8080` has no protocol. */
const PROTOCOL = /^[a-z][a-z\d+\-.]*:(?!\d+(?:[/?#]|$))/i

function normalizeUrl (value) {
  const trimmed = value.trim()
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
