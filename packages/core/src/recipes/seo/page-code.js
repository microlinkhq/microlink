'use strict'

const {
  composeFunction,
  FIND_FAILURE,
  HTML_PARSER,
  LIMITED_PARSER,
  READ_CANONICALS,
  READ_NOINDEX,
  READ_PAGE,
  READ_SIGNALS,
  READ_TEXT,
  REPORT,
  REQUESTS,
  SAME_SITE,
  SITE_OF
} = require('./code-pieces')
const { SEO_LIMITS } = require('./limits')

const PAGE = String.raw`
const short = (text = '') => clean(text.slice(0, ${SEO_LIMITS.urlLength})).slice(0, ${SEO_LIMITS.textLength})
const keep = (list, item) => list.length < ${SEO_LIMITS.listedItems} && list.push(item)
const headings = []
const social = []
const languages = []
const blocks = []
let lang = ''
let heading
let block

const collect = {
  open (name, depth, attribs, isHidden) {
    const isJsonLd = name === 'script' && /^application\/ld\+json$/i.test(clean(attribs.type))
    if (isJsonLd && !isHidden) block = { depth, text: '', isTooLarge: false }
    if (isHidden) return
    if (name === 'html') lang = short(attribs.lang)
    if (/^h[1-6]$/.test(name)) heading = { name, depth, text: '' }
    if (name === 'meta') {
      const key = clean(attribs.property ?? attribs.name)
      if (/^(og|twitter):/i.test(key)) keep(social, [short(key), short(attribs.content)])
    }
    if (name === 'link' && attribs.hreflang && attribs.href) keep(languages, [short(attribs.hreflang), attribs.href])
    if (name === 'img' && heading) heading.text += attribs.alt ?? ''
  },
  text (text) {
    if (heading && heading.text.length < ${SEO_LIMITS.urlLength}) heading.text += text
    if (!block) return
    if (block.text.length + text.length > ${SEO_LIMITS.jsonLdLength}) block.isTooLarge = true
    else block.text += text
  },
  close (name, depth) {
    if (depth === heading?.depth) {
      keep(headings, [heading.name, short(heading.text)])
      heading = undefined
    }
    if (depth === block?.depth) {
      keep(blocks, block)
      block = undefined
    }
  }
}

const typesIn = json => {
  const types = new Set()
  const queue = [json]
  while (queue.length && types.size < ${SEO_LIMITS.jsonLdTypes}) {
    const value = queue.shift()
    if (!value || typeof value !== 'object') continue
    if (!Array.isArray(value)) [value['@type']].flat().filter(type => typeof type === 'string').forEach(type => types.add(type))
    queue.push(...Object.values(value).slice(0, ${SEO_LIMITS.listedItems}))
  }
  return short([...types].join(', '))
}

const page = await readPage(url, collect)
const failure = flagFailure(url, page)
const site = siteOf(page)
const unchecked = failure?.id === 'not-checked' ? 1 : 0
const coverage = { found: 1, foundIsMinimum: false, checked: 1 - unchecked, unchecked, notTried: 0, otherSite: 0 }
const { status, redirects } = page
if (failure) return createReport('seopage', site, coverage, { status, redirects })

const address = page.url
const [title = ''] = page.titles
const [description = ''] = page.descriptions
const { noindex, noindexRules, canonicals } = readSignals(page)
const elsewhere = canonicals.find(href => href !== address)
if (![title, description, ...page.h1].every(isReadable)) {
  flag('not-checked', address, 'Some text could not be decoded')
  return createReport('seopage', site, { ...coverage, checked: 0, unchecked: 1 }, { status, redirects })
}
if (noindex !== 'no') flag(noindex === 'yes' ? 'noindex' : 'noindex-unclear', address, noindexRules)
if (canonicals.length > 1) flag('canonical-conflict', address, canonicals.join(' and '))
else if (elsewhere) flag('canonical-elsewhere', address, (isSameSite(new URL(elsewhere)) ? '' : 'another site: ') + elsewhere)
if (!title) flag('title-missing', address, page.titles.length ? 'The title is empty' : 'There is no title')
if (page.titles.length > 1) flag('title-multiple', address, page.titles.join(' | '))
if (!description) flag('description-missing', address, page.descriptions.length ? 'The description is empty' : 'There is no description')
if (!page.h1.length) flag('h1-missing', address, 'There is no h1 with text')

const resolve = href => (URL.parse(href, page.base)?.href ?? href).slice(0, ${SEO_LIMITS.urlLength})
const jsonLd = blocks.map(({ text, isTooLarge }, index) => {
  const name = 'block ' + (index + 1)
  if (isTooLarge) {
    flag('not-checked', address, 'JSON-LD ' + name + ' is too large')
    return ['', 'too large to check']
  }
  try {
    return [typesIn(JSON.parse(text)), '']
  } catch ({ message }) {
    flag('jsonld-invalid', address, name + ': ' + message)
    return ['', short(message)]
  }
})
const { missing, ...images } = page.images
missing.forEach(src => flag('image-alt-missing', src ? resolve(src) : address, src ? 'No alt attribute' : 'An image with no address'))
if (missing.length) setCount('image-alt-missing', images.withoutAlt)

return createReport('seopage', site, coverage, {
  status,
  redirects,
  title: short(title),
  description: short(description),
  canonicals,
  robots: describeRules(readRobotsRules(page)),
  headings,
  social,
  hreflang: languages.map(([language, href]) => [language, resolve(href)]),
  jsonLd,
  lang,
  images
})
`

const SEO_PAGE_FUNCTION_CODE = composeFunction('{ url }', [
  HTML_PARSER,
  SAME_SITE,
  SITE_OF,
  REQUESTS,
  FIND_FAILURE,
  REPORT,
  READ_TEXT,
  LIMITED_PARSER,
  READ_PAGE,
  READ_CANONICALS,
  READ_NOINDEX,
  READ_SIGNALS,
  PAGE
])

module.exports = { SEO_PAGE_FUNCTION_CODE }
