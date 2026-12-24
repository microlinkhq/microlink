import { brandTint, dominantColor } from './brand-color.js'

const SAMPLE_SIZE = 32
const PUBLIC_HOSTNAME =
  /^(?:[a-z0-9_]+(?:-+[a-z0-9_]+)*\.)+(?!\d+$)[a-z0-9][a-z0-9-]*[a-z0-9]$/
const AUTHORITY = /^https?:\/\/([^/?#]*)/iu
const HOST_PUNCTUATION = /[^\p{ASCII}\p{L}\p{M}\p{N}]/u
const PRIVATE_SUFFIX =
  /\.(arpa|corp|example|home|internal|intra|intranet|invalid|lan|local|localdomain|localhost|onion|private|svc|test)$/

const decodedAuthority = url => {
  const authority = AUTHORITY.exec(url)?.[1] ?? ''
  try {
    return decodeURIComponent(authority)
  } catch {
    return authority
  }
}

const hostnameOf = url => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/** The hostname to look an icon up by. Empty for a private one, which is never sent anywhere. */
export const brandHostname = url => {
  if (HOST_PUNCTUATION.test(decodedAuthority(url))) return ''
  const hostname = hostnameOf(url).replace(/\.$/, '')
  return PUBLIC_HOSTNAME.test(hostname) && !PRIVATE_SUFFIX.test(hostname)
    ? hostname
    : ''
}

const loadImage = src =>
  new Promise((resolve, reject) => {
    const image = new window.Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })

const sampleColor = image => {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE_SIZE
    canvas.height = SAMPLE_SIZE
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    return dominantColor(
      context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data
    )
  } catch {
    return null
  }
}

export const createBrandLoader = iconUrl => {
  const loads = new Map()

  const fetchBrand = async hostname => {
    const icon = iconUrl(hostname)
    const image = await loadImage(icon)
    return { icon, tint: brandTint(sampleColor(image)) }
  }

  const load = hostname => {
    if (!loads.has(hostname)) {
      loads.set(
        hostname,
        fetchBrand(hostname).catch(() => null)
      )
    }
    return loads.get(hostname)
  }

  load.has = hostname => loads.has(hostname)
  return load
}
