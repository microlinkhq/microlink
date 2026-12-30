import test from 'node:test'
import assert from 'node:assert/strict'

import { z } from 'zod'

import { SITE_RECIPES } from '../src/schemas.js'
import { tools } from '../src/tools/index.js'

// Opt-in live conformance tests: invoke real tools against the free Microlink
// endpoint and validate structuredContent against each tool's declared
// outputSchema. They catch contract drift between the schemas and the real
// API that unit tests with stubbed responses cannot.
//
// Run with: LIVE=1 pnpm test  (or: pnpm test:live). The site tools and load
// metrics need MICROLINK_API_KEY, from an account on a paid plan.
// Without LIVE=1 every test in this file is skipped, so CI is unaffected.
const LIVE = process.env.LIVE === '1'
const run = { skip: !LIVE, timeout: 120000 }

const configs = {}
const handlers = {}
tools({
  registerTool: (name, config, handler) => {
    configs[name] = config
    handlers[name] = handler
  }
})

async function invoke (name, args) {
  const res = await handlers[name](args, {})
  assert.equal(res.isError, false, `${name} failed: ${res.content?.[0]?.text}`)
  const schema = z.object(configs[name].outputSchema)
  const parsed = schema.safeParse(res.structuredContent)
  assert.ok(parsed.success, `${name}: ${parsed.error?.message}`)
  return res.structuredContent.data
}

test('live: metadata matches its output schema', run, async () => {
  const data = await invoke('microlink_metadata', {
    url: 'https://example.com'
  })
  assert.equal(typeof data, 'object')
})

test('live: markdown matches its output schema', run, async () => {
  await invoke('microlink_markdown', { url: 'https://example.com' })
})

test('live: screenshot matches its output schema', run, async () => {
  const data = await invoke('microlink_screenshot', {
    url: 'https://example.com'
  })
  assert.equal(typeof data.url, 'string')
})

test('live: extract matches its output schema', run, async () => {
  await invoke('microlink_extract', {
    url: 'https://example.com',
    data: { title: { selector: 'h1' } }
  })
})

test('live: extract reads the listed value of an `enum`', run, async () => {
  const selector = '.breadcrumb li:nth-child(3)'
  const data = await invoke('microlink_extract', {
    url: 'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html',
    data: {
      genre: { selector, attr: 'text', type: ['enum', ['Poetry', 'Fiction']] },
      unlisted: {
        selector,
        attr: 'text',
        type: ['enum', ['Fiction', 'Travel']]
      }
    }
  })
  assert.equal(data.genre, 'Poetry')
  assert.equal(data.unlisted, null)
})

test('live: extract returns every page field in one call', run, async () => {
  const data = await invoke('microlink_extract', {
    url: 'https://microlink.io/contact',
    emails: true,
    links: true,
    images: true,
    text: true,
    logo: true,
    insights: { technologies: true, lighthouse: false },
    data: { heading: { selector: 'h1', attr: 'text' } }
  })
  for (const field of ['emails', 'links', 'images']) {
    assert.ok(data[field].length > 0, field)
  }
  assert.equal(typeof data.links[0].url, 'string')
  assert.equal(typeof data.text, 'string')
  assert.equal(typeof data.logo.url, 'string')
  assert.equal(typeof data.heading, 'string')
  assert.ok(Array.isArray(data.insights.technologies))
})

test('live: extract returns the player of a video', run, async () => {
  const { embed } = await invoke('microlink_extract', {
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    embed: true
  })
  assert.match(embed.html, /<iframe/)
})

test('live: sitemap matches its output schema', run, async () => {
  const data = await invoke('microlink_sitemap', {
    url: 'https://en.wikipedia.org',
    limit: 2
  })
  assert.equal(data.pages.length, 2)
  assert.equal(typeof data.cursor, 'string')
})

test('live: every site action answers its own example', run, async t => {
  const recipes = Object.entries(SITE_RECIPES).flatMap(([site, actions]) =>
    Object.entries(actions).map(([action, { input }]) => ({
      site,
      action,
      url: input.example
    }))
  )
  await Promise.all(
    recipes.map(({ site, action, url }) =>
      t.test(`${site}.${action}`, async () => {
        const data = await invoke(`microlink_${site}`, { action, url })
        assert.notEqual(data, null)
        if (action === 'tweets') assert.ok(data.count > 0)
      })
    )
  )
})

test('live: load metrics matches its output schema', run, async () => {
  const data = await invoke('microlink_load_metrics', {
    url: 'https://example.com'
  })
  assert.ok(data.requests > 0)
})
