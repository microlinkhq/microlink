import { expectAssignable, expectError, expectType } from 'tsd'
import create, { MicrolinkError } from '../src/index.js'
import type { RuleType } from '@microlink/mql'
import type {
  MarkdownChunk,
  MicrolinkHTTPResponse,
  MicrolinkResponse,
  NetworkResponse,
  Page,
  Price,
  CrawlPage,
  CrawlResult,
  SitemapPage,
  SitemapResult
} from '../src/index.js'

type FunctionResult = NonNullable<
  Awaited<ReturnType<ReturnType<typeof create>['function']>>
>

type Asset = NonNullable<
  Awaited<ReturnType<ReturnType<typeof create>['screenshot']>>
>

type Brand = NonNullable<
  Awaited<ReturnType<ReturnType<typeof create>['brand']>>
>

const client = create({ apiKey: 'MyApiToken' })

client.metadata('https://example.com', {
  proxy: { location: 'US' }
})
client.metadata('https://example.com', {
  proxy: { url: 'http://user:pass@proxy.example:8080' }
})
client.metadata('https://example.com', {
  proxy: 'http://user:pass@proxy.example:8080'
})

expectType<Promise<string | null>>(client.markdown('https://example.com'))
expectType<Promise<string | null>>(
  client.markdown('https://example.com', { selector: 'article' })
)
expectType<Promise<string | null>>(
  client.markdown('https://example.com', {
    selector: 'main',
    exclude: ['nav', 'footer'],
    toc: false,
    images: false,
    links: false
  })
)
expectType<Promise<string | null>>(
  client.markdown('https://example.com', { exclude: 'nav' })
)
expectError(client.markdown('https://example.com', { toc: 'no' }))
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', { chunk: true })
)
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', {
    selector: 'main',
    chunk: { tokens: 1024, overlap: 128 },
    toc: false
  })
)
expectType<Promise<string | null>>(
  client.markdown('https://example.com', { chunk: false, toc: true })
)
declare const chunked: boolean
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', { chunk: chunked })
)
expectError(client.markdown('https://example.com', { chunk: true, toc: true }))
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', { 'chunk.tokens': 1024 })
)
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', { chunk: false, 'chunk.tokens': 1024 })
)
expectType<Promise<MarkdownChunk[] | null>>(create({ chunk: true }).markdown('https://example.com'))
const chunkingClient = create({ chunk: { tokens: 1024 } })
expectType<Promise<MarkdownChunk[] | null>>(chunkingClient.markdown('https://example.com'))
expectType<Promise<MarkdownChunk[] | null>>(
  chunkingClient.markdown('https://example.com', { selector: 'main' })
)
expectType<Promise<string | null>>(
  chunkingClient.markdown('https://example.com', { chunk: false })
)
expectType<Promise<MarkdownChunk[] | null>>(
  create({ chunk: false }).markdown('https://example.com', { 'chunk.overlap': 0 })
)
expectError(client.markdown('https://example.com', { 'chunk.tokens': 1024, toc: true }))
declare const unionOptions: { chunk: true } | { selector: string }
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', unionOptions)
)
declare const optionalDotted: { 'chunk.tokens'?: number }
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', optionalDotted)
)
for (const discarded of [
  client.markdown('https://example.com', { 'chunk.constructor': true }),
  client.markdown('https://example.com', { 'chunk.constructor.polluted': true }),
  client.markdown('https://example.com', { 'chunk.a.prototype': true }),
  client.markdown('https://example.com', { 'chunk.a.__proto__.polluted': true })
]) {
  expectType<Promise<string | null>>(discarded)
}
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', { 'chunk.custom': undefined })
)
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', { 'chunk.custom.leaf': undefined })
)
declare const sizeNextToDiscarded: { 'chunk.tokens'?: number, 'chunk.constructor.polluted': true }
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', sizeNextToDiscarded)
)
declare const dottedMaybeOff: { 'chunk.tokens': number, chunk?: false }
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', dottedMaybeOff)
)
declare const dottedBoolean: { 'chunk.tokens': number, chunk: boolean }
expectType<Promise<string | MarkdownChunk[] | null>>(
  client.markdown('https://example.com', dottedBoolean)
)
declare const dottedMaybeSize: { 'chunk.tokens': number | undefined }
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', dottedMaybeSize)
)
declare const optionalDottedChunked: { 'chunk.tokens'?: number, chunk: true }
expectType<Promise<MarkdownChunk[] | null>>(
  client.markdown('https://example.com', optionalDottedChunked)
)
expectType<Promise<string | null>>(create().markdown('https://example.com'))
expectType<Promise<string | null>>(create().html('https://example.com'))
declare const maybeWhole: { chunk: false } | undefined
expectType<Promise<string | MarkdownChunk[] | null>>(
  create({ chunk: true }).markdown('https://example.com', maybeWhole)
)
expectType<Promise<string | null>>(client.markdown('https://example.com', maybeWhole))
expectType<Promise<string | null>>(client.markdown('https://example.com', undefined))
declare const maybeChunking: { chunk: true } | undefined
expectType<Promise<string | MarkdownChunk[] | null>>(
  create(maybeChunking).markdown('https://example.com')
)
expectType<Promise<string | null>>(create(undefined).markdown('https://example.com'))
declare const maybeDetached: { detach: { webhook: string } } | undefined
expectType<Promise<string | null | undefined>>(
  client.markdown('https://example.com', maybeDetached)
)
expectType<Promise<string | null | undefined>>(
  create(maybeDetached).markdown('https://example.com')
)
declare const wideOptions: Record<string, unknown>
expectType<Promise<string | null>>(create(wideOptions).markdown('https://example.com'))
expectType<Promise<string | null>>(client.markdown('https://example.com', wideOptions))
expectError(create({ chunk: true }).markdown('https://example.com', { toc: true }))
expectError(create({ 'chunk.tokens': 1024 }).markdown('https://example.com', { toc: true }))
expectType<Promise<string | null>>(
  create({ chunk: true }).markdown('https://example.com', { chunk: false, toc: true })
)
expectType<Promise<string | null>>(
  create({ chunk: false }).markdown('https://example.com', { toc: true })
)
expectType<Promise<string | MarkdownChunk[] | null>>(
  create({ chunk: chunked }).markdown('https://example.com', { toc: true })
)
expectError(create({ chunk: true, toc: true }))
expectError(create({ 'chunk.tokens': 1024, toc: true }))
expectAssignable<object>(create({ chunk: false, toc: true }))
expectAssignable<object>(create({ chunk: true, toc: false }))
expectType<Promise<MarkdownChunk[] | null>>(
  create({ toc: false }).markdown('https://example.com', { chunk: true })
)
const tocClient = create({ toc: true })
expectType<Promise<string | null>>(tocClient.markdown('https://example.com'))
expectError(tocClient.markdown('https://example.com', { chunk: true }))
expectError(tocClient.markdown('https://example.com', { 'chunk.tokens': 1024 }))
expectType<Promise<MarkdownChunk[] | null>>(
  tocClient.markdown('https://example.com', { chunk: true, toc: false })
)
expectError(client.markdown('https://example.com', { chunk: 512 }))
expectError(client.markdown('https://example.com', { chunk: {} }))
expectError(client.markdown('https://example.com', { chunk: { tokens: '512', overlap: 64 } }))
expectType<Promise<string | null>>(client.html('https://example.com'))
expectType<Promise<string | null>>(client.text('https://example.com'))

expectType<Promise<string[]>>(client.links('https://example.com'))
expectType<Promise<string[]>>(client.emails('https://example.com'))
expectType<Promise<string[]>>(client.phones('https://example.com'))
expectType<Promise<string[]>>(
  client.phones('https://example.com', { country: 'US' })
)
expectType<Promise<string[]>>(
  client.phones('https://example.com', { country: ['US', 'ES'], selector: 'footer' })
)
expectType<Promise<string[]>>(
  client.phones('https://example.com', { country: null })
)
expectError(client.phones('https://example.com', { country: 5 }))
expectError(client.phones('https://example.com', { country: ['US', 5] }))
expectType<Promise<string[]>>(
  client.images('https://example.com', { selectorAll: 'article img' })
)
expectType<Promise<NetworkResponse[]>>(
  client.network('https://example.com', 'https://example.com/api/*')
)
expectType<Promise<NetworkResponse[]>>(
  client.network(
    'https://example.com',
    ['https://example.com/api/*', 'https://example.com/stock/*'],
    { device: 'iPhone 11' }
  )
)
expectError(client.network('https://example.com'))
expectError(client.network('https://example.com', 5))
expectError(client.markdown('https://example.com', { network: true }))
expectType<Promise<FunctionResult>>(
  client.function('https://example.com', ({ network }) => network.enabled, {
    network: { enabled: true }
  })
)
expectType<Promise<FunctionResult>>(
  client.function('https://example.com', ({ network }) => network.enabled, {
    network: { enabled: true },
    detach: true
  })
)
expectType<Promise<FunctionResult | undefined>>(
  client.function('https://example.com', ({ network }) => network.enabled, {
    network: { enabled: true },
    detach: { webhook: 'https://example.com/microlink' }
  })
)
expectType<Promise<FunctionResult>>(
  create({ detach: { webhook: 'https://example.com/microlink' } }).function(
    'https://example.com',
    ({ network }) => network.enabled,
    { network: { enabled: true }, detach: true }
  )
)
expectType<string>(
  client.apiUrl('https://example.com', {
    function: '({ network }) => network.enabled',
    network: { enabled: true }
  })
)
expectType<Promise<MicrolinkResponse<Record<string, unknown>>>>(
  client.request('https://example.com', {
    function: '({ network }) => network.enabled',
    network: { enabled: true }
  })
)
expectType<Promise<MicrolinkHTTPResponse<ArrayBuffer>>>(
  client.request('https://example.com', {
    function: '({ network }) => network.enabled',
    network: { enabled: true },
    embed: 'function.value'
  })
)
expectError(client.apiUrl('https://example.com', { network: { enabled: true } }))
expectError(client.request('https://example.com', { network: { enabled: true } }))
declare const functionOptions: {
  network: { enabled: boolean }
  detach: boolean | { webhook: string }
}
expectType<Promise<FunctionResult | undefined>>(
  client.function('https://example.com', () => 1, functionOptions)
)
expectType<Promise<NetworkResponse[] | undefined>>(
  client.network('https://example.com', 'https://example.com/api/*', {
    detach: { webhook: 'https://example.com/microlink' }
  })
)
declare const response: NetworkResponse
expectType<string>(response.url)
expectType<number>(response.status)
expectType<Record<string, string>>(response.headers)
expectType<unknown>(response.body)
expectType<string | undefined>(response.error)
expectType<Promise<string[]>>(client.videos('https://example.com'))

/* sitemap */

;(async () => {
  const sitemap = await client.sitemap('https://example.com', {
    include: '/shoes/*',
    exclude: ['/shoes/old/*', '/shoes/tmp/*'],
    subdomains: true,
    limit: 100
  })
  expectType<SitemapResult>(sitemap)
  expectType<string | null>(sitemap.pages[0].lastmod)
  expectType<number>(sitemap.total)
  expectType<'sitemap' | 'links' | undefined>(sitemap.source)
  expectType<string>(sitemap.errors[0].message)
  expectType<string>(sitemap.errors[0].code)
  expectError(sitemap.cursor)
  const list = client.sitemap('https://example.com')
  expectType<'sitemap' | 'links' | undefined>(list.source)
  for await (const page of list) {
    expectType<SitemapPage>(page)
  }
  expectType<string>(list.errors[0].message)
  expectType<number>(list.total)
  expectError((list.errors = []))
  expectError((list.total = 0))
  const queued = await client.sitemap('https://example.com', {
    detach: { webhook: 'https://example.com/microlink' }
  })
  expectType<SitemapResult | undefined>(queued)
})()
expectAssignable<Promise<SitemapResult>>(client.sitemap('https://example.com'))
expectError(client.sitemap('https://example.com', { limit: '100' }))
expectError(client.sitemap('https://example.com', { include: 1 }))
expectError(client.sitemap('https://example.com', { exclude: 1 }))
expectError(client.sitemap('https://example.com', { subdomains: 'yes' }))

/* crawl */

;(async () => {
  const crawl = await client.crawl('https://example.com', {
    include: ['/blog/*', '/docs/*'],
    exclude: '/blog/old',
    limit: 100,
    screenshot: { fullPage: true },
    detach: true
  })
  expectType<CrawlResult>(crawl)
  expectType<number>(crawl.completed)
  expectType<number>(crawl.total)
  expectType<string | null>(crawl.expiresAt)
  expectType<'quota' | 'time' | 'error' | null>(crawl.stopped)
  expectType<boolean>(crawl.truncated)
  expectType<number>(crawl.disallowed)
  expectType<string | null>(crawl.endedAt)
  expectType<string>(crawl.errors[0].code)
  expectType<number | null>(crawl.pages[0].statusCode)
  expectError(crawl.cursor)
  const list = client.crawl('https://example.com', { limit: 100 })
  for await (const page of list) {
    expectType<CrawlPage>(page)
    if (page.error) {
      expectType<string>(page.error.message)
      expectType<null>(page.data)
    } else {
      expectType<string | null | undefined>(page.data.title)
    }
  }
  expectType<number | null>(list.total)
  expectType<string | null>(list.expiresAt)
  expectType<number>(list.completed)
  expectType<number>(list.failed)
  expectType<'quota' | 'time' | 'error' | null>(list.stopped)
  expectType<boolean>(list.truncated)
  expectType<number>(list.disallowed)
  expectType<string | null>(list.endedAt)
  expectType<string>(list.errors[0].message)
  expectError((list.completed = 0))
  const { pages } = await client.crawl('https://example.com', {
    limit: 100,
    data: { price: { selector: '.price', type: 'price' } }
  })
  if (pages[0].data) {
    expectType<Price | null>(pages[0].data.price)
    expectType<string | null | undefined>(pages[0].data.title)
  }
  const counted = await client.crawl('https://example.com', {
    limit: 100,
    data: { title: { selector: '.count', type: ['range', { min: 0 }] } }
  })
  if (counted.pages[0].data) {
    expectType<number | null>(counted.pages[0].data.title)
    expectType<string | null | undefined>(counted.pages[0].data.author)
  }
  const anyRules: Record<string, { selector: string }> = {}
  const widened = await client.crawl('https://example.com', { limit: 100, data: anyRules })
  if (widened.pages[0].data) {
    expectType<string | null | undefined>(widened.pages[0].data.title)
  }
  const indexedRules: { [field: string]: { selector: string; type?: 'price' }; title: { selector: string; type: 'price' } } = {
    title: { selector: '.count', type: 'price' }
  }
  const indexed = await client.crawl('https://example.com', { limit: 100, data: indexedRules })
  if (indexed.pages[0].data) {
    expectType<Price | null>(indexed.pages[0].data.title)
    expectType<string | null | undefined>(indexed.pages[0].data.author)
  }
  const queued = await client.crawl('https://example.com', {
    limit: 100,
    detach: { webhook: 'https://example.com/microlink' }
  })
  expectType<CrawlResult | undefined>(queued)
})()
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { crawl: { limit: 100 } }))
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { 'crawl.limit': 100 }))
expectAssignable<Promise<CrawlResult>>(create({ limit: 100 }).crawl('https://example.com'))
expectAssignable<Promise<CrawlResult>>(
  create({ limit: 100 }).crawl('https://example.com', { include: '/blog/*' })
)
expectError(client.crawl('https://example.com'))
expectError(client.crawl('https://example.com', { include: '/blog/*' }))
expectError(client.crawl('https://example.com', { limit: '100' }))
expectAssignable<Promise<CrawlResult>>(
  client.crawl('https://example.com', { limit: 100, pageSize: 50, start: false })
)
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { limit: 100, depth: 1 }))
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { limit: 100, depth: 3 }))
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { limit: 100, depth: 4 }))
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { limit: 100, depth: 5 }))
expectAssignable<Promise<CrawlResult>>(create({ limit: 100 }).crawl('https://example.com', { depth: 2 }))
expectError(client.crawl('https://example.com', { depth: 2 }))
expectError(client.crawl('https://example.com', { limit: 100, depth: 0 }))
expectError(client.crawl('https://example.com', { limit: 100, depth: 6 }))
expectError(client.crawl('https://example.com', { limit: 100, depth: 1.5 }))
expectError(client.crawl('https://example.com', { limit: 100, depth: '2' }))
expectAssignable<Promise<CrawlResult>>(
  client.crawl('https://example.com', { crawl: { limit: 100, depth: 2, include: '/blog/*' } })
)
expectAssignable<Promise<CrawlResult>>(client.crawl('https://example.com', { 'crawl.limit': 100, 'crawl.depth': 2 }))
expectError(client.crawl('https://example.com', { crawl: { limit: 100, depth: 6 } }))
expectError(client.crawl('https://example.com', { 'crawl.limit': 100, 'crawl.depth': 6 }))
interface CrawlOnly { include: string }
const crawlOnly: CrawlOnly = { include: '/blog/*' }
expectAssignable<Promise<CrawlResult>>(create({ limit: 100 }).crawl('https://example.com', { crawl: crawlOnly }))
expectError(client.crawl('https://example.com', { limit: 100, pageSize: '50' }))
expectError(client.crawl('https://example.com', { limit: 100, start: 'no' }))
expectError(client.crawl('https://example.com', { limit: 100, include: 1 }))
expectError(client.crawl('https://example.com', { limit: 100, exclude: 1 }))
expectError(create({ limit: 100 }).crawl('https://example.com', { limit: '100' }))
expectError(client.crawl('https://example.com', { limit: 100, data: 'h1' }))
expectError(client.crawl('https://example.com', { limit: 100, data: { title: { selector: 'h1', type: 'nubmer' } } }))
const mistypedRules = { title: { selector: 'h1', selectr: 'h2' } } as const
expectError(client.crawl('https://example.com', { limit: 100, data: mistypedRules }))
expectError(client.crawl('https://example.com', { limit: 100, force: true }))
expectError(client.crawl('https://example.com', { limit: 100, embed: 'url' }))
expectError(client.crawl('https://example.com', { limit: 100, stream: 'url' }))
expectError(client.crawl('https://example.com', { limit: 100, sitemap: true }))
expectError(client.crawl('https://example.com', { limit: 100, detach: false }))
expectError(client.crawl('https://example.com', { limit: 100, data: { title: { selectr: 'h1' } } }))

expectType<Promise<string[]>>(client.audios('https://example.com'))

async function assertions (): Promise<void> {
  const screenshot = await client.screenshot('https://example.com', {
    fullPage: true,
    device: 'iPhone 11'
  })
  expectType<string>(screenshot.url)

  const webp = await client.screenshot('https://example.com', { type: 'webp' })
  expectType<string>(webp.url)
  expectError(client.screenshot('https://example.com', { type: 'avif' }))

  const detached = await client.screenshot('https://example.com', {
    detach: true
  })
  expectType<string>(detached.url)

  const pdf = await client.pdf('https://example.com', {
    format: 'A4',
    displayHeaderFooter: true,
    headerTemplate: '<span class="title"></span>',
    footerTemplate: '<span class="pageNumber"></span>',
    preferCSSPageSize: true
  })
  expectType<string>(pdf.url)

  const brand = await client.brand('https://stripe.com', {
    logo: false,
    components: false,
    colorScheme: 'dark'
  })
  expectType<Brand | null>(brand)
  if (brand !== null) {
    expectType<'light' | 'dark' | undefined>(brand.colorScheme)
    expectType<string | null | undefined>(brand.colors?.primary)
    expectType<number | undefined>(brand.colors?.palette[0].usage)
    expectType<string | undefined>(brand.logo?.wordmark?.url)
    expectType<number | undefined>(brand.typography?.scale.h1?.size)
    expectType<number | null | undefined>(brand.layout?.maxWidth)
    expectType<string | null | undefined>(
      brand.components?.button?.primary.hover?.background
    )
  }
  expectError(client.brand('https://stripe.com', { logo: 'no' }))
  expectError(client.brand('https://stripe.com', { colors: 'no' }))
  expectError(client.brand('https://stripe.com', { typography: 'no' }))
  expectError(client.brand('https://stripe.com', { layout: 'no' }))
  expectError(client.brand('https://stripe.com', { components: 'no' }))
  await client.brand('https://stripe.com', { brand: false, logo: true })

  const withBrand = await client.metadata('https://stripe.com', {
    brand: { components: false }
  })
  expectType<string | null | undefined>(withBrand.brand?.colors?.text)
  expectError(client.metadata('https://stripe.com', { brand: 'all' }))

  const logo = await client.logo('https://example.com', { square: true })
  expectType<Asset | null>(logo)
  if (logo !== null) expectType<string>(logo.url)

  const video = await client.video('https://vimeo.com/76979871')
  expectType<Asset | null>(video)
  if (video !== null) expectType<string>(video.url)

  const audio = await client.audio('https://example.com')
  expectType<Asset | null>(audio)
  if (audio !== null) expectType<string>(audio.url)

  const metadata = await client.metadata('https://example.com')
  expectAssignable<Record<string, unknown>>(metadata)

  const embed = await client.embed('https://example.com')
  expectType<string>(embed.html)

  const data = await client.extract('https://example.com', {
    avatar: { selector: 'img', attr: 'src', type: 'image' }
  })
  expectAssignable<Record<string, unknown>>(data)
  expectAssignable<Record<string, unknown>>(
    await client.extract('https://example.com', {
      avatar: [
        { selector: 'meta[property="og:image"]', attr: 'content', type: 'image' },
        { selector: 'img', attr: 'src', type: 'image' }
      ]
    })
  )

  const product = await client.extract('https://shop.com/product/123', {
    price: { selector: '.price', attr: 'text', type: 'price' },
    size: { selector: '.size', attr: 'text', type: ['enum', ['S', 'M', 'L', 'XL']] },
    rating: { selector: '.rating', attr: 'text', type: ['range', { min: 0, max: 5 }] },
    phones: { selector: 'body', type: ['phone', { country: ['US', 'ES'] }] },
    sku: { selector: '.sku', attr: 'text', type: ['pattern', '^SKU-\\d+$'] },
    title: { selector: 'h1', attr: 'text' }
  })
  expectType<Price | null>(product.price)
  expectType<'S' | 'M' | 'L' | 'XL' | null>(product.size)
  expectType<number | null>(product.rating)
  expectType<string[] | null>(product.phones)
  expectType<string | null>(product.sku)
  expectType<unknown>(product.title)
  expectType<unknown>(product.url)
  expectType<number | undefined>(product.price?.amount)
  expectType<string | null | undefined>(product.price?.currency)
  expectType<string | null | undefined>(product.price?.symbol)

  const lists = await client.extract('https://shop.com', {
    prices: { selectorAll: '.price', attr: 'text', type: 'price' },
    sizes: { selectorAll: '.size', attr: 'text', type: ['enum', ['S', 'M']] },
    ratings: { selectorAll: '.rating', attr: 'text', type: ['range', { min: 1 }] },
    phones: { selectorAll: 'li', type: 'phone' },
    skus: { selectorAll: '.sku', type: ['pattern', '^SKU'] },
    links: { selectorAll: 'a', attr: 'href', type: 'url' }
  })
  expectType<Price[] | null>(lists.prices)
  expectType<Array<'S' | 'M'> | null>(lists.sizes)
  expectType<number[] | null>(lists.ratings)
  expectType<string[] | null>(lists.phones)
  expectType<string[] | null>(lists.skus)
  expectType<unknown>(lists.links)

  const others = await client.extract('https://shop.com', {
    fallback: [
      { selector: '.sale', type: 'price' },
      { selector: '.stock', type: ['range', { max: 9 }] }
    ],
    fallbackToText: [
      { selector: '.sale', type: 'price' },
      { selector: '.price', type: 'string' }
    ],
    evaluated: { evaluate: 'window.price', type: 'price' },
    nested: {
      selectorAll: 'article',
      attr: { price: { selector: '.price', type: 'price' } }
    }
  })
  expectType<Price | number | null>(others.fallback)
  expectType<unknown>(others.fallbackToText)
  expectType<unknown>(others.evaluated)
  expectType<unknown>(others.nested)

  const listed = await client.extract('https://shop.com', {
    price: { selector: ['.sale', '.price'], attr: ['content', 'text'], type: 'price' },
    prices: { selectorAll: ['.sale', '.price'], attr: ['content', 'text'], type: 'price' },
    fromHtml: { selector: '.price', attr: ['html', 'markdown'], type: 'price' },
    phones: { selector: 'body', type: ['phone', {}] },
    phonesOfOneCountry: { selector: 'body', type: ['phone', { country: 'US' }] }
  })
  expectType<Price | null>(listed.price)
  expectType<Price[] | null>(listed.prices)
  expectType<Price | null>(listed.fromHtml)
  expectType<string[] | null>(listed.phones)
  expectType<string[] | null>(listed.phonesOfOneCountry)

  const constantRules = {
    price: { selector: ['.sale', '.price'], attr: ['content', 'text'], type: 'price' },
    prices: { selectorAll: ['.sale', '.price'], type: 'price' },
    fallback: [{ selector: '.sale', type: 'price' }],
    size: { selector: '.size', type: ['enum', ['S', 'M']] }
  } as const
  const constants = await client.extract('https://shop.com', constantRules)
  expectType<Price | null>(constants.price)
  expectType<Price[] | null>(constants.prices)
  expectType<Price | null>(constants.fallback)
  expectType<'S' | 'M' | null>(constants.size)
  constants.price = null

  const markdownRules = {
    article: { selector: 'main', attr: 'markdown', exclude: 'nav', images: false, links: false },
    chunks: { attr: 'markdown', chunk: true, toc: false }
  }
  expectType<unknown>((await client.extract('https://shop.com', markdownRules)).article)
  await client.extract('https://shop.com', {
    chunks: { attr: 'markdown', exclude: ['nav', 'footer'], chunk: { tokens: 256 } }
  })
  expectError(client.extract('https://shop.com', { a: { attr: 'markdown', chunk: 'yes' } }))
  await client.extract('https://shop.com', {
    chunks: { attr: 'markdown', chunk: { tokens: 512, overlap: 32 } },
    whole: { attr: 'markdown', chunk: false }
  })
  expectError(
    client.extract('https://shop.com', {
      a: { attr: 'markdown', chunk: { tokens: 512, overlp: 32 } }
    })
  )

  const isNested = Boolean(product.title)
  await client.extract('https://shop.com', {
    a: { selector: 'li', attr: isNested ? { b: { selector: 'h1', attr: 'text' } } : 'text' }
  })
  expectError(
    client.extract('https://shop.com', {
      a: { selector: 'li', attr: isNested ? { b: { selector: 'h1', atr: 'text' } } : 'text' }
    })
  )

  const unset = await client.extract('https://shop.com', {
    price: { selector: '.price', selectorAll: undefined, evaluate: undefined, type: 'price' }
  })
  expectType<Price | null>(unset.price)

  const unchecked = await client.extract('https://shop.com', {
    markdown: { selector: 'h1', attr: 'markdown', type: 'price' },
    markdownFirst: { selector: 'h1', attr: ['markdown', 'text'], type: 'phone' },
    json: { attr: 'json', type: 'price' },
    jsonFirst: { attr: ['json', 'text'], type: ['pattern', '^SKU'] },
    maybeMarkdown: { selector: 'h1', attr: ['text' as 'markdown' | 'text'], type: 'price' },
    maybeJson: { attr: [] as Array<'json' | 'text'>, type: 'price' },
    anyAttr: { selector: 'h1', attr: 'text' as string, type: 'price' },
    anyAttrs: { selector: 'h1', attr: ['text'] as string[], type: 'price' }
  })
  expectType<unknown>(unchecked.markdown)
  expectType<unknown>(unchecked.markdownFirst)
  expectType<unknown>(unchecked.json)
  expectType<unknown>(unchecked.jsonFirst)
  expectType<unknown>(unchecked.maybeMarkdown)
  expectType<unknown>(unchecked.maybeJson)
  expectType<unknown>(unchecked.anyAttr)
  expectType<unknown>(unchecked.anyAttrs)

  const { photos } = await client.extract('https://commons.wikimedia.org/wiki/File:Example.jpg', {
    photos: { selectorAll: '#file img, .filehistory img', attr: 'src', type: ['image', { dedupe: true }] }
  })
  expectType<string[] | null>(photos)

  const flag = {} as { dedupe?: boolean }
  const dedupes = await client.extract('https://shop.com', {
    off: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: false }] },
    unset: { selectorAll: 'img', attr: 'src', type: ['image', {}] },
    flagged: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: flag.dedupe }] },
    one: { selector: 'img', attr: 'src', type: ['image', { dedupe: false }] },
    lazy: { selectorAll: 'img', attr: ['data-src', 'src'], type: ['image', { dedupe: true }] },
    loose: {} as { selector?: string; selectorAll?: string; evaluate?: string; attr: string; type: ['image', { dedupe: true }] },
    cards: {
      selectorAll: '.card',
      attr: { photos: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: true }] } }
    }
  })
  expectType<string[] | null>(dedupes.off)
  expectType<string[] | null>(dedupes.unset)
  expectType<string[] | null>(dedupes.flagged)
  expectType<string | null>(dedupes.one)

  expectError(client.extract('https://shop.com', { a: { selector: 'img', attr: 'src', type: ['image', { dedupe: true }] } }))
  expectError(client.extract('https://shop.com', { a: { attr: 'src', type: ['image', { dedupe: true }] } }))
  expectError(client.extract('https://shop.com', { a: { selectorAll: 'img', evaluate: '1', type: ['image', { dedupe: true }] } }))
  expectError(client.extract('https://shop.com', { a: { selectorAll: 'img', attr: 'markdown', type: ['image', { dedupe: true }] } }))
  expectError(client.extract('https://shop.com', { a: { selectorAll: 'img', attr: ['markdown', 'src'], type: ['image', { dedupe: true }] } }))
  expectError(client.extract('https://shop.com', { a: { selectorAll: 'img', attr: { src: { attr: 'src' } }, type: ['image', { dedupe: true }] } }))
  expectError(client.extract('https://shop.com', { a: [{ selector: 'img', attr: 'src', type: ['image', { dedupe: true }] }] }))
  expectError(
    client.extract('https://shop.com', {
      a: { selectorAll: '.card', attr: { b: { selector: 'img', attr: 'src', type: ['image', { dedupe: true }] } } }
    })
  )

  const reused = await client.extract('https://shop.com', {
    oneOrList: {} as { selector?: string; selectorAll?: string; type: 'price' },
    oneOrListUnset: {
      selectorAll: '.price' as string | undefined,
      type: 'price'
    },
    maybeEvaluated: {} as { evaluate?: string; type: 'price' },
    maybeNested: {} as { attr?: 'text' | { a: { selector: string } }; type: 'price' }
  })
  expectType<Price | Price[] | null>(reused.oneOrList)
  expectType<Price | Price[] | null>(reused.oneOrListUnset)
  expectType<unknown>(reused.maybeEvaluated)
  expectType<unknown>(reused.maybeNested)

  await client.function('https://shop.com', async ({ page }) => {
    const { price } = await page.extract({ price: { selector: '.price', type: 'price' } })
    expectType<Price | null>(price)
    expectError(page.extract({ a: { selector: 'h1', atr: 'text' } }))
    await page.extract({ a: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: false }] } })
    await page.extract({ a: { selectorAll: 'img', attr: 'src', type: ['image', {}] } })
    expectError(page.extract({ a: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: true }] } }))
    expectError(page.extract({ a: [{ selectorAll: 'img', attr: 'src', type: ['image', { dedupe: true }] }] }))
    expectError(
      page.extract({
        a: { selectorAll: '.card', attr: { b: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: true }] } } }
      })
    )
  })

  const own = await client.extract('https://shop.com', {
    amount: { selector: '.price', attr: 'text', type: value => Number(value.slice(1)) },
    sizes: { selectorAll: 'td', attr: 'text', type: async value => value.length },
    known: { selectorAll: 'td', attr: 'text', type: value => value.length > 0 ? value : null },
    isbn: {
      selector: '.isbn',
      attr: 'text',
      type: value => {
        expectType<string>(value)
        const digits = value.replace(/\D/g, '')
        return digits.length === 13 ? digits : null
      }
    },
    parsed: { selector: '.price', type: value => ({ amount: Number(value), raw: value }) },
    day: { selector: 'time', attr: 'datetime', type: value => new Date(value) },
    days: { selector: 'time', type: value => ({ at: new Date(value), all: [new Date(value)] }) },
    json: { selector: 'script', type: value => JSON.parse(value) },
    omitted: { selector: 'td', type: value => ({ raw: value, none: undefined, read: () => value, items: [() => value] }) },
    gaps: { selector: 'td', type: value => ({ sizes: [value, value ? value : undefined] }) },
    custom: { selector: 'time', type: value => ({ toJSON: () => ({ at: new Date(value) }) }) },
    whole: { attr: 'text', type: value => value.length },
    link: { selector: 'a', attr: ['href', 'text'], type: value => value.length },
    second: { selector: 'a', attr: ['text', 'markdown'], type: value => value.length },
    fallback: [
      { selector: '.a', type: value => Number(value) },
      { selector: '.b', type: value => value }
    ],
    cards: {
      selectorAll: '.card',
      attr: { size: { selector: '.size', attr: 'text', type: value => value.length } }
    }
  })
  expectType<number | null>(own.amount)
  expectType<number[] | null>(own.sizes)
  expectType<string[] | null>(own.known)
  expectType<string | null>(own.isbn)
  expectType<{ amount: number, raw: string } | null>(own.parsed)
  expectType<string | null>(own.day)
  expectType<{ at: string, all: string[] } | null>(own.days)
  expectType<unknown>(own.json)
  expectType<{ at: string } | null>(own.custom)
  expectType<{ sizes: (string | null)[] } | null>(own.gaps)
  expectType<{ raw: string, items: null[] } | null>(own.omitted)
  expectType<number | null>(own.whole)
  expectType<number | null>(own.link)
  expectType<number | null>(own.second)
  expectType<string | number | null>(own.fallback)

  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: (value: number) => value } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: (value: string, index: number) => index } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: 'value => value.length' } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: 'nubmer' } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: Number } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: String } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', type: Date } }))
  expectError(client.extract('https://shop.com', { a: { evaluate: '1', type: (value: string) => value } }))
  expectError(client.extract('https://shop.com', { a: { attr: 'markdown', type: (value: string) => value } }))
  expectError(client.extract('https://shop.com', { a: { attr: ['markdown', 'text'], type: (value: string) => value } }))
  expectError(client.extract('https://shop.com', { a: { attr: 'json', type: (value: string) => value } }))
  expectError(client.extract('https://shop.com', { a: [{ attr: 'json', type: (value: string) => value }] }))
  expectError(
    client.extract('https://shop.com', {
      a: { selector: '.card', attr: { b: { selector: 'h1' } }, type: (value: string) => value }
    })
  )
  const untyped: any = 'number'
  await client.extract('https://shop.com', { a: { evaluate: '1', type: untyped } })
  await client.function('https://shop.com', async ({ page }) => {
    await page.extract({ a: { selector: 'h1', type: untyped } })
    expectError(page.extract({ a: { selector: 'h1', type: (value: string) => value } }))
    expectError(page.extract({ a: { selector: '.card', attr: { b: { selector: 'h1', type: (value: string) => value } } } }))
  })

  const failed = await client.request('https://shop.com', {
    data: { a: { selector: 'h1', type: (value: string) => value.length } }
  })
  expectType<Record<string, string> | undefined>(failed.warnings)

  const sizes: string[] = ['S', 'M']
  const { size } = await client.extract('https://shop.com', {
    size: { selector: '.size', type: ['enum', sizes] }
  })
  expectType<string | null>(size)

  const anyLimits = { min: 1 } as { min: number; max?: number } | { min?: number; max: number }
  const { rating } = await client.extract('https://shop.com', {
    rating: { selector: '.rating', type: ['range', anyLimits] }
  })
  expectType<number | null>(rating)

  type ExtractRule = Exclude<Parameters<typeof client.extract>[1][string], readonly unknown[]>
  const rule: ExtractRule = { selector: '.price', type: 'price' }
  const rulesByField: Record<string, ExtractRule> = { price: rule }
  expectType<unknown>((await client.extract('https://shop.com', { price: rule })).price)
  expectType<unknown>((await client.extract('https://shop.com', rulesByField)).price)
  await client.function('https://shop.com', async ({ page }) => {
    expectType<unknown>((await page.extract(rulesByField)).price)
  })

  const anyType = { type: 'price' } as { type: RuleType }
  expectType<unknown>((await client.extract('https://shop.com', { a: anyType })).a)

  const explicitOptions = await client.extract<{ timeout: number }>(
    'https://shop.com',
    { price: { selector: '.price', type: 'price' } },
    { timeout: 1000 }
  )
  expectType<unknown>(explicitOptions.price)

  const untypedRules: Parameters<typeof client.extract>[1] = {
    price: { selector: '.price', type: 'price' }
  }
  expectType<unknown>((await client.extract('https://shop.com', untypedRules)).price)

  const queuedPrice = await client.extract(
    'https://shop.com',
    { price: { selector: '.price', type: 'price' } },
    { detach: { webhook: 'https://example.com/microlink' } }
  )
  expectType<Price | null | undefined>(queuedPrice?.price)

  expectError(client.extract('https://shop.com', { a: { type: ['phone', { country: 5 }] } }))
  expectError(client.extract('https://shop.com', { a: { type: ['range', { min: 'a' }] } }))
  expectError(client.extract('https://shop.com', { a: { type: ['range', {}] } }))
  expectError(client.extract('https://shop.com', { a: { type: 'range' } }))
  expectError(client.extract('https://shop.com', { a: { type: ['range', { min: 0, mx: 5 }] } }))
  expectError(
    client.extract('https://shop.com', { a: { type: ['phone', { country: 'US', region: 'CA' }] } })
  )
  expectError(
    client.extract('https://shop.com', { a: { type: ['phone', { country: 'US', min: 1 }] } })
  )
  expectError(
    client.extract('https://shop.com', { a: { type: ['range', { min: 0, country: 'US' }] } })
  )
  expectError(client.extract('https://shop.com', { a: { type: ['enum', [5]] } }))
  expectError(
    client.extract('https://shop.com', {
      a: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: 'yes' }] }
    })
  )
  expectError(
    client.extract('https://shop.com', {
      a: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: true, min: 1 }] }
    })
  )
  expectError(client.extract('https://shop.com', { a: { type: ['price', {}] } }))
  expectError(client.extract('https://shop.com', { a: { type: 'prices' } }))
  expectError(client.extract('https://shop.com', { a: { type: 'text' } }))
  expectError(client.extract('https://shop.com', { a: { type: 'pattern' } }))
  expectError(client.extract('https://shop.com', { a: { type: ['pattern', /^SKU/] } }))
  expectError(client.extract('https://shop.com', { a: { selector: 'h1', atr: 'text' } }))
  expectError(client.extract('https://shop.com', { a: [{ selector: 'h1', atr: 'text' }] }))
  expectError(
    client.extract('https://shop.com', {
      a: { selector: 'li', attr: { b: { selector: 'h1', atr: 'text' } } }
    })
  )

  const news = await client.search('coffee', { type: 'news', limit: 3 })
  expectAssignable<{ results: Array<{ publisher: string }> }>(news)

  const page = await client.search('coffee')
  expectType<typeof page>(await page.next())

  const fnResult = await client.function('https://example.com', '() => 1')
  expectType<boolean>(fnResult.isFulfilled)

  const title = await client.function(
    'https://example.com',
    async ({ page, response, headers, url }) => {
      expectAssignable<Page>(page)
      expectType<Promise<string>>(page.title())
      expectType<boolean>(response.ok())
      expectType<Record<string, string>>(headers)
      expectType<string>(url)
      const metadata = await page.metadata()
      expectType<string | null | undefined>(metadata.title)
      expectAssignable<Record<string, unknown>>(
        await page.extract({
          title: { selector: 'h1', type: 'string' },
          avatar: [
            { selector: 'meta[property="og:image"]', attr: 'content', type: 'image' },
            { selector: 'img', attr: 'src', type: 'image' }
          ]
        })
      )
      return page.title()
    }
  )
  expectType<boolean>(title.isFulfilled)

  const payload = await client.request<{ screenshot: { url: string } }>(
    'https://example.com',
    { screenshot: true }
  )
  expectType<'success' | 'fail' | 'error'>(payload.status)
  expectType<string>(payload.data.screenshot.url)
  expectType<number | undefined>(payload.statusCode)
  expectType<Headers>(payload.response.headers)
  expectType<string | null>(payload.response.headers.get('x-request-id'))
  expectType<string>(payload.response.body.data.screenshot.url)

  const image = await client.request('https://example.com', {
    screenshot: true,
    embed: 'screenshot.url'
  })
  expectType<ArrayBuffer>(image.body)
  expectType<Headers>(image.headers)

  expectError(
    client.request<{ title: string }>('https://example.com', {
      embed: 'screenshot.url'
    })
  )
  expectType<string>(client.apiUrl('https://example.com', { screenshot: true }))
}

void assertions()

expectAssignable<Error>(new MicrolinkError({ code: 'EFAKE' }))
expectType<typeof MicrolinkError>(create.MicrolinkError)

/* detach with a webhook */

;(async () => {
  const webhook = 'https://example.com/microlink'

  expectType<Asset | undefined>(
    await client.screenshot('https://example.com', { detach: { webhook } })
  )
  expectType<string | null | undefined>(
    await client.markdown('https://example.com', { detach: { webhook }, toc: false })
  )
  const queued = await client.function<number>('https://example.com', () => 42, {
    detach: { webhook }
  })
  expectAssignable<typeof queued>(undefined)
  expectType<Asset>(await client.screenshot('https://example.com'))
  expectType<Asset>(
    await client.screenshot('https://example.com', { detach: true, fullPage: true })
  )
  expectType<string | null>(await client.markdown('https://example.com', { toc: false }))

  const waited = await client.search('coffee', { detach: true })
  expectType<string>(waited.results[0].url)
  expectType<typeof waited>(await waited.next())
  const queuedSearch = await client.search('coffee', { detach: { webhook } })
  expectAssignable<typeof queuedSearch>(undefined)
  expectType<string | undefined>(queuedSearch?.results[0].url)
  expectType<string>((await client.search('coffee')).results[0].url)
  expectType<string>((await create({ detach: true }).search('coffee')).results[0].url)
  const queuedByClient = await create({ detach: { webhook } }).search('coffee')
  expectAssignable<typeof queuedByClient>(undefined)

  const dynamic: Parameters<typeof client.screenshot>[1] = {}
  expectType<Asset | undefined>(await client.screenshot('https://example.com', dynamic))

  expectType<create.MicrolinkResponse | create.MicrolinkPendingResponse>(
    await client.request('https://example.com', { detach: { webhook } })
  )
  expectType<create.MicrolinkResponse>(
    await client.request('https://example.com', { detach: true })
  )

  const literal = { detach: { webhook: 'https://example.com/microlink' } } as const
  expectType<Asset | undefined>(await client.screenshot('https://example.com', literal))
  expectType<Asset | undefined>(
    await create(literal).screenshot('https://example.com')
  )

  const functionOptions: Parameters<typeof client.function>[2] = {}
  expectType<FunctionResult | undefined>(
    await client.function('https://example.com', () => 1, functionOptions)
  )
  expectType<FunctionResult>(
    await client.function('https://example.com', () => 1, { detach: false })
  )
  expectType<FunctionResult>(await client.function('https://example.com', '() => 1'))

  const requestOptions: { detach?: boolean | { webhook: string } } = {}
  expectType<create.MicrolinkResponse | create.MicrolinkPendingResponse>(
    await client.request('https://example.com', requestOptions)
  )

  const queuing = create({ detach: { webhook } })
  expectType<FunctionResult>(
    await queuing.function('https://example.com', () => 1, { detach: false })
  )
  expectType<create.MicrolinkResponse>(
    await queuing.request('https://example.com', { detach: true })
  )
  expectType<create.MicrolinkResponse | create.MicrolinkPendingResponse>(
    await queuing.request('https://example.com')
  )
  expectType<Asset | undefined>(await queuing.screenshot('https://example.com'))
  expectType<Asset>(
    await queuing.screenshot('https://example.com', { detach: false })
  )
  expectType<FunctionResult | undefined>(
    await queuing.function('https://example.com', () => 1)
  )
  expectType<Asset>(
    await create({ detach: true }).screenshot('https://example.com')
  )
  expectType<FunctionResult>(
    await create({ detach: true }).function('https://example.com', () => 1)
  )
})()
