'use strict'

const { default: test } = require('ava')

const { buildUrl, DOMAIN } = require('../src')

test('returns URL with correct domain', t => {
  const url = buildUrl('test')
  t.is(url.hostname, DOMAIN)
  t.is(url.protocol, 'https:')
})

test('sets pathname from buildPath', t => {
  const url = buildUrl('hello world', { limit: 10, location: 'en' })
  t.is(url.pathname, '/hello+world/10/en')
})

test('sets type param', t => {
  const url = buildUrl('q', { type: 'news' })
  t.is(url.searchParams.get('type'), 'news')
})

test('omits type when not provided', t => {
  const url = buildUrl('q')
  t.is(url.searchParams.get('type'), null)
})

test('sets period param', t => {
  const url = buildUrl('q', { period: 'last_year' })
  t.is(url.searchParams.get('period'), 'last_year')
})

test('omits falsy params', t => {
  const url = buildUrl('q')
  t.is(url.searchParams.get('type'), null)
  t.is(url.searchParams.get('period'), null)
})

test('sets page param when greater than 1', t => {
  const url = buildUrl('q', { page: 2 })
  t.is(url.searchParams.get('page'), '2')
})

test('omits page on the first page', t => {
  t.is(buildUrl('q').searchParams.get('page'), null)
  t.is(buildUrl('q', { page: 1 }).searchParams.get('page'), null)
})

test('combines all options', t => {
  const url = buildUrl('q', {
    limit: 5,
    location: 'fr',
    type: 'images',
    period: 'last_month',
    page: 3
  })
  t.is(url.pathname, '/q/5/fr')
  t.is(url.searchParams.get('type'), 'images')
  t.is(url.searchParams.get('period'), 'last_month')
  t.is(url.searchParams.get('page'), '3')
})

test('sets each date filter on its own', t => {
  t.is(buildUrl('q', { from: '2026-11-01' }).search, '?from=2026-11-01')
  t.is(buildUrl('q', { to: '2026-11-30' }).search, '?to=2026-11-30')
})

for (const name of ['include', 'exclude']) {
  test(`${name} takes one domain or a list`, t => {
    t.is(buildUrl('q', { [name]: 'github.com' }).search, `?${name}=github.com`)
    t.is(
      buildUrl('q', { [name]: ['github.com', 'dev.to'] }).search,
      `?${name}=github.com&${name}=dev.to`
    )
    t.is(buildUrl('q', { [name]: [] }).search, '')
  })
}

test('builds the address of a search with every filter', t => {
  const url = buildUrl('web scraping', {
    from: '2026-11-01',
    to: '2026-11-30',
    include: ['github.com', 'news.ycombinator.com'],
    exclude: 'gist.github.com'
  })
  t.is(
    url.href,
    'https://microlink.google/web+scraping?from=2026-11-01&to=2026-11-30&include=github.com&include=news.ycombinator.com&exclude=gist.github.com'
  )
})

test('sends an empty filter, so the API refuses it instead of ignoring it', t => {
  t.is(buildUrl('q', { from: '', include: '' }).search, '?from=&include=')
})
