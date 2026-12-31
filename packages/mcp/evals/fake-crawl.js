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

const ANSWER_TITLE = 'Harbour Lamp'

const pages = createPages(PAGES, index => ({
  data:
    index === PAGES - 1
      ? { title: ANSWER_TITLE, description: 'A lamp with a kingfisher on it.' }
      : { title: `Lamp ${index}`, description: 'A lamp.' }
}))

const { endpoint } = await serveCrawl(
  { teardown: close => process.stdin.once('end', close) },
  {
    pages,
    retryAfter: SECONDS_BETWEEN_CHECKS,
    lasts: CRAWL_DURATION_MS,
    answerSize: MOST_PAGES_PER_ANSWER
  }
)

const isSitemap = params =>
  [...params.keys()].some(name => name.split('.')[0] === 'sitemap')

const SITEMAP = {
  total: PAGES,
  pages: pages.map(({ url }) => ({ url, lastmod: null })),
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
  if (searchParams.has('crawl.limit')) return realFetch(`${endpoint}/${search}`)
  return isSitemap(searchParams)
    ? Response.json({ status: 'success', data: { sitemap: SITEMAP } })
    : Response.json(ONLY_CRAWLS, { status: 403 })
}
