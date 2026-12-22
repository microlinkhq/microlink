import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'

import create from '../../src/index.js'
import { RECIPES, SEO_LIMITS, runRecipe } from '../../src/recipes/index.js'

const EVERY_RECIPE = Object.entries(RECIPES).flatMap(([site, actions]) =>
  Object.keys(actions).map(action => [site, action])
)

/** Measured on pro.microlink.io, which answers 414 to a longer one. */
const API_URL_LENGTH = 8200

const EMPTY_BATCH = {
  url: 'https://example.com/',
  pages: [],
  sources: [],
  found: []
}

const setup = (data = {}) => {
  const requests = []
  const client = create({
    fetch: async (input, init) => {
      requests.push(new Request(input, init))
      return Response.json({ status: 'success', data })
    }
  })
  const paramsAt = index => new URL(requests[index].url).searchParams
  return { client, requests, paramsAt }
}

const answering = value => setup({ function: { isFulfilled: true, value } })

const decode = code => {
  const [, body] = code.split('#')
  return brotliDecompressSync(Buffer.from(body, 'base64url')).toString()
}

describe('every recipe', () => {
  it.each(EVERY_RECIPE)('%s.%s resolves its own example', (site, action) => {
    const { input } = RECIPES[site][action]
    expect(URL.canParse(input.resolve(input.example))).toBe(true)
  })

  it.each(EVERY_RECIPE)(
    '%s.%s sends one request and its own code',
    async (site, action) => {
      const { client, requests, paramsAt } = answering(EMPTY_BATCH)
      const { input, code } = RECIPES[site][action]
      await runRecipe(client, site, action, input.example)
      expect(requests).toHaveLength(1)
      expect(paramsAt(0).get('url')).toMatch(/^https:/)
      const sent = paramsAt(0).get('function')
      expect(sent && decode(sent)).toBe(code ?? null)
    }
  )
})

describe('runRecipe', () => {
  it('returns the value of a function, not its envelope', async () => {
    const { client } = answering({ text: 'hello' })
    expect(await runRecipe(client, 'x', 'tweet', '20')).toEqual({
      text: 'hello'
    })
  })

  it('rejects when the function throws, although the API answers 200', async () => {
    const { client } = setup({
      function: {
        isFulfilled: false,
        value: { name: 'CodeSizeError', message: 'Too large' }
      }
    })
    await expect(
      runRecipe(client, 'x', 'tweets', '@microlinkhq')
    ).rejects.toMatchObject({
      name: 'MicrolinkError',
      code: 'CodeSizeError',
      description: 'Too large'
    })
  })

  it.each([
    [{}, { code: 'Error', description: 'The function failed.' }],
    [null, { code: 'Error', description: 'The function failed.' }]
  ])('rejects when a function fails with %j', async (value, error) => {
    const { client } = setup({ function: { isFulfilled: false, value } })
    await expect(runRecipe(client, 'x', 'tweet', '20')).rejects.toMatchObject(
      error
    )
  })

  it.each([
    ['x', 'tweet', '20'],
    ['seo', 'audit', 'example.com']
  ])(
    'answers nothing when the API sends no function result for %s.%s',
    async (site, action, input) => {
      expect(
        await runRecipe(setup().client, site, action, input)
      ).toBeUndefined()
    }
  )

  it('lets the caller override the options of a recipe', async () => {
    const { client, paramsAt } = setup({ screenshot: {} })
    await runRecipe(client, 'github', 'screenshot', 'a/b', { type: 'jpeg' })
    expect(paramsAt(0).get('screenshot.type')).toBe('jpeg')
  })

  it('refuses an input of another kind before any request, and says what it expects', async () => {
    const { client, requests } = setup()
    await expect(
      runRecipe(client, 'youtube', 'video', 'https://vimeo.com/76979871')
    ).rejects.toMatchObject({
      code: 'EINVALINPUT',
      description: expect.stringContaining('YouTube video URL'),
      url: 'https://vimeo.com/76979871'
    })
    expect(requests).toHaveLength(0)
  })

  it.each([
    ['nope', 'tweet'],
    ['x', 'nope'],
    ['x', 'constructor'],
    ['__proto__', 'toString']
  ])('refuses the unknown recipe %s.%s', async (site, action) => {
    await expect(runRecipe(setup().client, site, action, '20')).rejects.toThrow(
      'Unknown recipe'
    )
  })

  it('sends an X session as a cookie, with a URL of its own', async () => {
    const { client, requests, paramsAt } = answering({})
    const headers = { 'accept-language': 'es' }
    for (const authToken of ['aaa', 'bbb', 'aaa', undefined]) {
      const options = { authToken, headers }
      await runRecipe(client, 'x', 'profile', '@microlinkhq', options)
    }
    expect(requests[0].headers.get('accept-language')).toBe('es')
    expect(
      requests.map(({ headers }) => headers.get('x-api-header-cookie'))
    ).toEqual(['auth_token=aaa', 'auth_token=bbb', 'auth_token=aaa', null])
    const urls = requests.map(({ url }) => url)
    expect(urls[0]).toBe(urls[2])
    expect(new Set(urls).size).toBe(3)
    expect(paramsAt(0).has('authToken')).toBe(false)
    expect(urls.join()).not.toMatch(/aaa|bbb/)
  })

  it('suggests a new session when a recipe fails with one', async () => {
    const failed = {
      function: {
        isFulfilled: false,
        value: { name: 'Error', message: 'Profile not found' }
      }
    }
    const run = options =>
      runRecipe(setup(failed).client, 'x', 'profile', '@a', options)
    await expect(run({ authToken: 'aaa' })).rejects.toThrow(
      /Profile not found. The X session may have expired/
    )
    await expect(run({})).rejects.toThrow(/Profile not found$/)
  })

  it('refuses the cursor of an audit that is over instead of starting again', async () => {
    const { client, requests } = setup()
    await expect(
      runRecipe(client, 'seo', 'audit', 'example.com', { cursor: null })
    ).rejects.toMatchObject({
      code: 'EINVALINPUT',
      description: 'This audit is over: its `cursor` is null'
    })
    expect(requests).toHaveLength(0)
  })

  it.each([NaN, 'all', {}])(
    'refuses an audit limit that is not a number: %s',
    async limit => {
      const { client, requests } = setup()
      await expect(
        runRecipe(client, 'seo', 'audit', 'example.com', { limit })
      ).rejects.toMatchObject({
        code: 'EINVALINPUT',
        description: 'Expected `limit` to be a number of pages'
      })
      expect(requests).toHaveLength(0)
    }
  )

  it('refuses an X session it cannot send instead of answering logged out', async () => {
    const { client, requests } = setup()
    await expect(
      runRecipe(client, 'x', 'profile', '@microlinkhq', { authToken: 'a b;' })
    ).rejects.toMatchObject({
      code: 'EINVALINPUT',
      description: expect.stringContaining('auth_token cookie')
    })
    expect(requests).toHaveLength(0)
  })

  it.each(['tweet', 'screenshot'])(
    'refuses an X session for %s, which has no use for it',
    async action => {
      const { client, requests } = setup()
      await expect(
        runRecipe(client, 'x', action, '20', { authToken: 'aaa' })
      ).rejects.toMatchObject({
        code: 'EINVALINPUT',
        description: 'This action does not take `authToken`'
      })
      expect(requests).toHaveLength(0)
    }
  )

  it('passes client options on', async () => {
    const { client, paramsAt } = setup({ screenshot: {} })
    await runRecipe(client, 'github', 'screenshot', 'microlinkhq/browserless', {
      force: true
    })
    expect(paramsAt(0).get('force')).toBe('true')
    expect(paramsAt(0).get('screenshot.type')).toBe('png')
  })
})

it('runs without node:crypto, so a browser bundle can import it', async () => {
  const digest = vi.spyOn(globalThis.crypto.subtle, 'digest')
  await runRecipe(answering({}).client, 'x', 'profile', '@microlinkhq', {
    authToken: 'aaa'
  })
  expect(digest).toHaveBeenCalledOnce()
  digest.mockRestore()
})

const types = readFileSync(
  join(import.meta.dirname, '../../src/recipes/index.d.ts'),
  'utf8'
)

it('names every SEO limit in its types', () => {
  const [, union] = types.match(/type SeoLimit =((?:\s+\| '\w+')+)/)
  const declared = [...union.matchAll(/'(\w+)'/g)].map(([, key]) => key)
  expect(declared.sort()).toEqual(Object.keys(SEO_LIMITS).sort())
})

it('names every site and action in its types', () => {
  const declared = Object.fromEntries(
    [...types.matchAll(/^ {4}(\w+): Site<([^>]+)>/gm)].map(
      ([, site, actions]) => [
        site,
        actions.split('|').map(action => action.trim().replaceAll("'", ''))
      ]
    )
  )
  expect(declared).toEqual(
    Object.fromEntries(
      Object.entries(RECIPES).map(([site, actions]) => [
        site,
        Object.keys(actions)
      ])
    )
  )
})

it('exports the same names to import and require', async () => {
  const esm = await import('microlink.io/recipes')
  const { default: cjs, ...named } = esm
  const required = createRequire(import.meta.url)('microlink.io/recipes')
  expect(Object.keys(named).sort()).toEqual(Object.keys(required).sort())
  expect(Object.keys(cjs).sort()).toEqual(Object.keys(required).sort())
})

it('sends a site audit the API accepts when its cursor fills the request', async () => {
  const { client, requests, paramsAt } = setup({
    function: { isFulfilled: true, value: EMPTY_BATCH }
  })
  const sitemaps = Array.from(
    { length: 50 },
    (_, index) => `/${'sitemap-'.repeat(5)}${index}.xml`
  )
  await runRecipe(client, 'seo', 'audit', 'https://example.com', {
    cursor: { sitemaps, skips: { [sitemaps[0]]: 50_000 } },
    limit: 1000,
    device: 'iPhone 15 Pro Max landscape',
    force: true
  })
  const sentCode = new URLSearchParams({
    function: paramsAt(0).get('function')
  }).toString()
  const length =
    requests[0].url.length - sentCode.length + SEO_LIMITS.auditCodeInUrl
  expect(paramsAt(0).get('seoSitemaps').split(' ').length).toBeLessThan(50)
  expect(length).toBeGreaterThan(SEO_LIMITS.requestUrlLength - 100)
  expect(length).toBeLessThanOrEqual(API_URL_LENGTH)
})

it('sends exactly these requests', async () => {
  const codes = Object.fromEntries(
    Object.entries(await import('../../src/recipes/index.js'))
      .filter(([name]) => /_FUNCTION_(MINIFIED_)?CODE$/.test(name))
      .map(([name, code]) => [code, name])
  )
  const sent = {}
  for (const [site, action] of EVERY_RECIPE) {
    const { client, paramsAt } = answering(EMPTY_BATCH)
    await runRecipe(client, site, action, RECIPES[site][action].input.example)
    const params = Object.fromEntries(paramsAt(0))
    if (params.function) params.function = codes[decode(params.function)]
    sent[`${site}.${action}`] = params
  }
  await expect(JSON.stringify(sent, null, 2) + '\n').toMatchFileSnapshot(
    'fixtures/requests.json'
  )
})
