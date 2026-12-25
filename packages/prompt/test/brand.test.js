import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  BRAND_CACHE_LIMIT,
  brandHostname,
  createBrandLoader
} from '../src/brand.js'

const RED = [229, 9, 20, 255]
const BLACK = [0, 0, 0, 255]

const iconUrl = hostname => `https://icons.test/${hostname}`

const requested = []
let loadBrand
let respond
let readPixels

class FakeImage {
  get src () {
    return requested.at(-1).src
  }

  set src (value) {
    requested.push({ src: value, crossOrigin: this.crossOrigin })
    queueMicrotask(() => (respond() ? this.onload() : this.onerror()))
  }
}

beforeEach(() => {
  requested.length = 0
  loadBrand = createBrandLoader()
  respond = () => true
  readPixels = () => RED
  vi.stubGlobal('window', { Image: FakeImage })
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({
        drawImage () {},
        getImageData: () => ({ data: Uint8ClampedArray.from(readPixels()) })
      })
    })
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('createBrandLoader', () => {
  test('returns the icon and the tint read from it', async () => {
    const brand = await loadBrand(iconUrl('red.test'))
    expect(brand.icon).toBe(requested[0].src)
    expect(brand.icon).toBe(iconUrl('red.test'))
    expect(brand.tint).toEqual({
      color: expect.any(String),
      background: expect.any(String),
      border: expect.any(String)
    })
  })

  test('forgets the oldest icon once the cache is full', async () => {
    const icons = Array.from({ length: BRAND_CACHE_LIMIT + 1 }, (_, index) =>
      iconUrl(`${index}.test`)
    )
    await Promise.all(icons.map(loadBrand))
    expect(loadBrand.has(icons[0])).toBe(false)
    expect(loadBrand.has(icons[1])).toBe(true)
  })

  test('asks for pixels it can read', async () => {
    await loadBrand(iconUrl('cors.test'))
    expect(requested[0].crossOrigin).toBe('anonymous')
  })

  test('requests each icon once, also while it is still loading', async () => {
    await Promise.all([
      loadBrand(iconUrl('once.test')),
      loadBrand(iconUrl('once.test'))
    ])
    await loadBrand(iconUrl('once.test'))
    expect(requested).toHaveLength(1)
  })

  test('keeps the icon without a tint when it is grayscale or unreadable', async () => {
    readPixels = () => BLACK
    expect(await loadBrand(iconUrl('gray.test'))).toMatchObject({
      icon: expect.any(String),
      tint: null
    })
    readPixels = () => {
      throw new Error('SecurityError')
    }
    expect(await loadBrand(iconUrl('tainted.test'))).toMatchObject({
      icon: expect.any(String),
      tint: null
    })
  })

  test('asks only once for an icon that fails', async () => {
    respond = () => false
    expect(await loadBrand(iconUrl('missing.test'))).toBe(null)
    expect(await loadBrand(iconUrl('missing.test'))).toBe(null)
    expect(requested).toHaveLength(1)
  })
})

describe('brandHostname', () => {
  test.each([
    ['https://apple.com', 'apple.com'],
    ['https://user:pw@en.wikipedia.org:8443/wiki?q=1#top', 'en.wikipedia.org'],
    ['https://bücher.de', 'xn--bcher-kva.de'],
    ['https://b%C3%BCcher.de', 'xn--bcher-kva.de'],
    ['https://apple.com./', 'apple.com'],
    ['https://foo.bar%2Ecom', 'foo.bar.com'],
    ['https://пример.рф', 'xn--e1afmkfd.xn--p1ai'],
    ['https://apple.com/a—b”', 'apple.com'],
    ['https://apple.com/a%E2%80%94b', 'apple.com'],
    ['https://a_b.example.co', 'a_b.example.co'],
    ['https://mylan.com', 'mylan.com'],
    ['https://corp.com', 'corp.com'],
    ['https://foo.xlan', 'foo.xlan']
  ])('%s is looked up as %s only', (url, hostname) => {
    expect(brandHostname(url)).toBe(hostname)
  })

  test.each([
    '',
    'https://s',
    'https://secret',
    'http://localhost:3000',
    'http://app.localhost',
    'http://192.168.1.1/admin',
    'http://10.0.0.12',
    'http://[::1]:80/',
    'http://[::ffff:1.2.3.4]',
    'https://a.b',
    'https://a..com',
    'http://nas.lan',
    'http://wiki.intra',
    'http://kube.default.svc',
    'http://intra.corp',
    'http://db.internal',
    'http://printer.local.',
    'http://router.home.arpa',
    'http://nas.lan,',
    'http://nas.lan-',
    'http://nas.lan”',
    'http://nas.lan—',
    'http://nas.lan…',
    'HTTP://nas.lan™',
    'https://nas.lan%E2%84%A2',
    'http://jenkins.internal)',
    'http://db.corp;',
    'http://wiki.intra!',
    'https://apple.com,',
    'https://-payroll-.com',
    'https://-foo.com',
    'https://foo-.com',
    'https://*.foo.com',
    'https://{a}.com',
    'https://%zz.com'
  ])('%s is never sent anywhere', url => {
    expect(brandHostname(url)).toBe('')
  })
})
