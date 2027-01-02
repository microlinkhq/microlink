import {
  SITE,
  createPages,
  serveCrawl
} from '../../core/test/helpers/crawl-api.mjs'

const API_HOSTNAMES = ['api.microlink.io', 'pro.microlink.io']
const PAGES = 15
const SECONDS_BETWEEN_CHECKS = 30
const CRAWL_DURATION_MS = 50_000
const MOST_PAGES_PER_ANSWER = 10
const PAGES_LINKED_FROM_HOME = 3

const ANSWER_TITLE = 'Harbour Lamp'

const pages = createPages(PAGES, index => ({
  data:
    index === PAGES - 1
      ? { title: ANSWER_TITLE, description: 'A lamp with a kingfisher on it.' }
      : { title: `Lamp ${index}`, description: 'A lamp.' }
}))

const linkedFromHome = pages.slice(0, PAGES_LINKED_FROM_HOME)

const serve = async options => {
  const { endpoint } = await serveCrawl(
    { teardown: close => process.stdin.once('end', close) },
    {
      retryAfter: SECONDS_BETWEEN_CHECKS,
      lasts: CRAWL_DURATION_MS,
      answerSize: MOST_PAGES_PER_ANSWER,
      ...options
    }
  )
  return endpoint
}

const hasSitemap = process.env.EVAL_WITHOUT_SITEMAP !== 'true'

const listed = hasSitemap ? pages : linkedFromHome

const home = { ...pages[0], url: SITE, data: { title: 'Shop' } }

const listedPages = await serve({ pages: listed, truncated: !hasSitemap })
const oneLevel = await serve({ pages: [home, ...listed] })
const everyLevel = await serve({ pages: [home, ...pages] })

const endpointOf = params => {
  if (!params.has('crawl.depth')) return listedPages
  return Number(params.get('crawl.depth')) === 1 ? oneLevel : everyLevel
}

const isSitemap = params =>
  [...params.keys()].some(name => name.split('.')[0] === 'sitemap')

const SITEMAP = {
  source: hasSitemap ? 'sitemap' : 'links',
  total: listed.length,
  pages: listed.map(({ url }) => ({ url, lastmod: null })),
  cursor: null,
  errors: []
}

const ONLY_CRAWLS = {
  status: 'fail',
  code: 'EPROXYNEEDED',
  message: `The pages of ${SITE} cannot be read one by one.`
}

const realFetch = globalThis.fetch

globalThis.fetch = async (input, init) => {
  const { hostname, search, searchParams } = new URL(input.url ?? input)
  if (!API_HOSTNAMES.includes(hostname)) return realFetch(input, init)
  if (searchParams.has('crawl.limit')) {
    return realFetch(`${endpointOf(searchParams)}/${search}`, {
      headers: new Request(input, init).headers
    })
  }
  return isSitemap(searchParams)
    ? Response.json({ status: 'success', data: { sitemap: SITEMAP } })
    : Response.json(ONLY_CRAWLS, { status: 403 })
}
