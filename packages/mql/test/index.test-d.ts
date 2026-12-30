import { expectAssignable, expectError, expectNotAssignable, expectType } from 'tsd'
import mql, { MicrolinkError, version } from '@microlink/mql'
import type {
  MarkdownChunk,
  MarkdownChunkOptions,
  MarkdownOptions,
  MqlError,
  MqlRule
} from '@microlink/mql'

/** version */

;(async () => {
  console.log(version)
})()


/** error  */

;(async () => {
  const error = new MicrolinkError({
    status: 'fail',
    data: { url: 'something goes wrong' },
    more: 'https://microlink.io/einvalurlclient',
    code: 'EINVALURLCLIENT',
    message: 'something goes wrong',
    url: 'https://example.com'
  })

  console.log(error.status)
  console.log(error.data)
  console.log(error.more)
  console.log(error.code)
  console.log(error.url)
  console.log(error.description)
})()

/** mql */

;(async () => {
  const result = await mql('https://example.com', {
    endpoint: 'https://pro.microlink.io',
    apiKey: '123',
    retry: 2
  })

  console.log(result.status)
  console.log(result.data)
  console.log(result.headers)
  console.log(result.response)
  console.log(result.response.statusCode)
})()

;(async () => {
  const response = await mql('https://example.com', {
    stream: 'screenshot',
    screenshot: true
  })
  console.log(response.url)
  console.log(response.body)
  console.log(response.headers)
  console.log(response.statusCode)
})()

;(async () => {
  const response = await mql('https://example.com', {
    embed: 'screenshot.url',
    screenshot: true
  })
  console.log(response.body.byteLength)
  console.log(response.headers.get('content-type'))
})()

/** data */

mql('https://example.com', {
  data: {
    version: {
      evaluate: 'window.next.version',
      type: 'string'
    }
  }
})

mql('https://github.com/microlinkhq', {
  data: {
    stats: {
      selector: '.application-main',
      attr: {
        followers: {
          selector: '.js-profile-editable-area a[href*="tab=followers"] span',
          type: 'number'
        },
        following: {
          selector: '.js-profile-editable-area a[href*="tab=following"] span',
          type: 'number'
        },
        stars: {
          selector: '.js-responsive-underlinenav a[data-tab-item="stars"] span',
          type: 'number'
        }
      }
    }
  }
})

mql('https://docs.stripe.com/api', {
  meta: false,
  data: {
    markdown: {
      selector: 'main',
      attr: 'markdown',
      exclude: ['nav', 'footer'],
      toc: false,
      images: false,
      links: false
    }
  }
})

mql('https://example.com', {
  data: { markdown: { attr: 'markdown', exclude: 'nav' } }
})

/** types with options */

mql('https://shop.com/product/123', {
  data: {
    price: { selector: '.price', attr: 'text', type: 'price' },
    size: { selector: '.size', attr: 'text', type: ['enum', ['S', 'M', 'L', 'XL']] },
    rating: { selector: '.rating', attr: 'text', type: ['range', { min: 0, max: 5 }] },
    phones: { selector: 'body', type: ['phone', { country: ['US', 'ES'] }] },
    sku: { selector: '.sku', attr: 'text', type: ['pattern', '^SKU-\\d+$'] },
    allPhones: { selector: 'body', type: 'phone' },
    photos: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: true }] },
    allSizes: { selectorAll: 'img', attr: 'src', type: ['image', { dedupe: false }] },
    images: { selectorAll: 'img', attr: 'src', type: ['image', {}] },
    amount: { selector: '.price', attr: 'text', type: value => Number(value.slice(1)) },
    lengths: { selectorAll: 'td', attr: 'text', type: async value => value.length }
  }
})
expectAssignable<mql.RuleType[]>([
  'audio',
  'author',
  'auto',
  'boolean',
  'date',
  'description',
  'email',
  'image',
  'ip',
  'lang',
  'logo',
  'number',
  'object',
  'phone',
  'price',
  'publisher',
  'regexp',
  'string',
  'title',
  'url',
  'video'
])
expectError(mql('https://shop.com', { data: { a: { type: (value: number) => value } } }))
expectError(mql('https://shop.com', { data: { a: { type: 'value => value.length' } } }))
expectError(mql('https://shop.com', { data: { a: { type: ['phone', { country: 5 }] } } }))
expectError(
  mql('https://shop.com', { data: { a: { type: ['phone', { country: 'US', min: 1 }] } } })
)
expectError(mql('https://shop.com', { data: { a: { type: ['range', { min: 'a' }] } } }))
expectError(mql('https://shop.com', { data: { a: { type: ['range', {}] } } }))
expectError(mql('https://shop.com', { data: { a: { type: 'enum' } } }))
expectError(mql('https://shop.com', { data: { a: { type: ['image', { dedupe: 'yes' }] } } }))
expectError(mql('https://shop.com', { data: { a: { type: ['pattern', /^SKU/] } } }))
expectError(mql('https://shop.com', { data: { a: { type: ['range', { min: 0, mx: 5 }] } } }))

/** markdown chunk */

mql('https://docs.stripe.com/api', {
  meta: false,
  data: { markdown: { selector: 'main', attr: 'markdown', chunk: true } }
})

mql('https://docs.stripe.com/api', {
  meta: false,
  data: { markdown: { attr: 'markdown', chunk: { tokens: 1024, overlap: 128 }, toc: false, links: false } }
})

mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: { tokens: 256 } } } })
mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: false, toc: true } } })

expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: true, toc: true } } }))
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: 512 } } }))
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: {} } } }))
mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: { overlap: 0 } } } })
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: { size: 512 } } } }))
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: { tokens: '512', overlap: 64 } } } }))
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', chunk: { tokens: 512, overlap: '64' } } } }))
expectError(mql('https://example.com', { data: { title: { attr: 'text', chunk: true } } }))
expectError(
  mql('https://example.com', {
    data: { posts: { selectorAll: 'article', attr: { body: { attr: 'markdown', chunk: true } } } }
  })
)

const chunkOptions: MarkdownChunkOptions = { tokens: 512, overlap: 64 }
const chunkedRule: MqlRule = { attr: 'markdown', chunk: chunkOptions }
mql('https://example.com', { data: { chunkedRule } })

declare const chunk: MarkdownChunk
expectType<string>(chunk.text)
expectType<number>(chunk.tokens)
expectType<string[]>(chunk.headings)

/** markdown options belong to markdown rules only */

expectError(mql('https://example.com', { data: { title: { attr: 'text', toc: false } } }))
expectError(mql('https://example.com', { data: { title: { selector: 'h1', images: false } } }))
expectError(mql('https://example.com', { data: { title: { attr: 'html', exclude: 'nav' } } }))
expectError(mql('https://example.com', { data: { title: { attr: 'text', links: false } } }))
expectError(mql('https://example.com', { data: { title: { attr: ['text', 'markdown'], toc: false } } }))
expectError(
  mql('https://example.com', { data: { markdown: { attr: 'markdown', evaluate: 'x', toc: false } } })
)
expectError(
  mql('https://example.com', {
    data: { posts: { selectorAll: 'article', attr: { body: { attr: 'markdown', toc: false } } } }
  })
)
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', toc: 'no' } } }))
expectError(mql('https://example.com', { data: { markdown: { attr: 'markdown', tocs: false } } }))

const markdownRule: MqlRule = { attr: 'markdown', toc: false, exclude: ['nav'] }
const fallbackMarkdownRule: MqlRule = { attr: ['markdown', 'text'], links: false }
const itemsRule: MqlRule = { selectorAll: 'h2, p', attr: 'markdown', type: 'string', images: false }
const evaluatedMarkdownRule: MqlRule = { attr: 'markdown', evaluate: 'document.body' }
const textRule: MqlRule = { attr: 'text', selector: 'h1', type: 'title' }
const fallbackRule: MqlRule = { selector: 'img', attr: ['src', 'data-src'], type: 'image' }
const nestedRule: MqlRule = { selectorAll: 'li', attr: { name: { attr: 'text' } } }
const options: MarkdownOptions = { images: false, links: false }
mql('https://example.com', {
  data: { markdownRule, fallbackMarkdownRule, itemsRule, evaluatedMarkdownRule, textRule, fallbackRule, nestedRule }
})
expectType<boolean | undefined>(options.images)

/** meta */

mql('https://example.com')
mql('https://example.com', { meta: true })
mql('https://example.com', { meta: { logo: { square: true } } })
mql('https://example.com', { meta: { logo: { square: false } } })
expectError(mql('https://example.com', { meta: { logo: {} } }))
mql('https://example.com', { meta: { author: true, title: true, image: false } })
mql('https://example.com', { cacheKey: 'variant-a' })

/** pdf */

mql('https://example.com', { pdf: true })
mql('https://example.com', {
  pdf: {
    format: 'A4',
    width: '480px',
    displayHeaderFooter: true,
    headerTemplate: '<span class="title"></span>',
    footerTemplate: '<span class="pageNumber"></span>',
    preferCSSPageSize: true,
    margin: {
      top: '4mm',
      bottom: '4mm',
      left: '4mm',
      right: '4mm'
    }
  }
})

/** screenshot */

mql('https://example.com', { screenshot: true })
mql('https://example.com', {
  screenshot: {
    codeScheme: 'atom-dark',
    type: 'png',
    optimizeForSpeed: true,
    overlay: {
      background: '#000',
      browser: 'light'
    }
  }
})
mql('https://example.com', { screenshot: { type: 'webp', quality: 80, omitBackground: true } })
expectError(mql('https://example.com', { screenshot: { type: 'avif' } }))

/** brand */

;(async () => {
  const { data } = await mql('https://stripe.com', { brand: true, meta: false })
  expectType<mql.Brand | null | undefined>(data.brand)
  expectType<'light' | 'dark' | undefined>(data.brand?.colorScheme)
  if (data.brand != null) {
    expectType<'light' | 'dark' | undefined>(data.brand.colorScheme)
  }
  expectType<string | null | undefined>(data.brand?.colors?.primary)
  expectType<number | undefined>(data.brand?.colors?.palette[0].usage)
  expectType<string | undefined>(data.brand?.logo?.wordmark?.url)
  expectType<number | undefined>(data.brand?.typography?.scale.h1?.size)
})()
mql('https://stripe.com', { brand: false })
mql('https://stripe.com', { brand: { logo: true, components: false } })
expectError(mql('https://stripe.com', { brand: 'all' }))
expectError(mql('https://stripe.com', { brand: { logo: 'no' } }))
expectError(mql('https://stripe.com', { brand: { wordmark: false } }))

/** network */

;(async () => {
  const { data } = await mql('https://example.com', {
    network: ['https://example.com/api/*', 'https://example.com/stock/*'],
    meta: false
  })
  expectType<mql.NetworkResponse[] | undefined>(data.network)
})()
mql('https://example.com', { network: 'https://example.com/api/*' })
expectError(mql('https://example.com', { network: true }))

/** sitemap */

;(async () => {
  const { data } = await mql('https://example.com', {
    sitemap: { include: '/shoes/*', exclude: ['/a', '/b'], subdomains: true, limit: 100, cursor: 'abc' }
  })
  expectType<mql.Sitemap | undefined>(data.sitemap)
  expectType<string | null | undefined>(data.sitemap?.cursor)
  expectType<string | null | undefined>(data.sitemap?.pages[0].lastmod)
  expectType<string | undefined>(data.sitemap?.pages[0].url)
  expectType<number | undefined>(data.sitemap?.total)
  expectType<'sitemap' | 'links' | undefined>(data.sitemap?.source)
  expectType<mql.SitemapError[] | undefined>(data.sitemap?.errors)
  expectType<string | undefined>(data.sitemap?.errors[0].url)
  expectType<string | undefined>(data.sitemap?.errors[0].code)
})()
mql('https://example.com', { sitemap: true })
expectError(mql('https://example.com', { sitemap: false }))
expectError(mql('https://example.com', { sitemap: { depth: 2 } }))

/** others */

mql('https://example.com', { click: ['div'] })
mql('https://example.com', { proxy: 'http://user:pass@proxy.example:8080' })
mql('https://example.com', { proxy: { url: 'http://user:pass@proxy.example:8080' } })
mql('https://example.com', { proxy: { location: 'US' } })
mql('https://example.com', {
  adblock: true,
  animations: false,
  audio: true,
  video: true
})

console.log(MicrolinkError)
console.log(mql.version)

/** response */

const result = await mql('https://example.com', { meta: true })
console.log(result.status)
console.log(result.data)
console.log(result.statusCode)
console.log(result.headers)
expectType<{ [parameter: string]: string } | undefined>(result.warnings)

/** error */

;({
  status: 'error',
  data: { url: 'fetch failed' },
  more: 'https://microlink.io/efatalclient',
  code: 'EFATALCLIENT',
  url: 'https://localhost.microlink.io?url=https%3A%2F%2Fexample.com%23t%3D1696503516588',
  statusCode: undefined,
  headers: {},
  name: 'MicrolinkError',
  message: 'EFATALCLIENT, fetch failed',
  description: 'fetch failed'
} as MqlError)

;({
  status: 'fail',
  code: 'EAUTH',
  more: 'https://microlink.io/eauth',
  url: 'https://pro.microlink.io?url=https%3A%2F%2Fexample.com%23t%3D1696503754740',
  statusCode: 403,
  headers: {
    'alt-svc': 'h3=":443"; ma=86400',
    'cf-cache-status': 'BYPASS',
    'cf-ray': '81152c548f405e54-MAD',
    connection: 'keep-alive',
    'content-encoding': 'br',
    'content-type': 'application/json',
    date: 'Thu, 05 Oct 2023 11:02:35 GMT',
    nel: '{"success_fraction":0,"report_to":"cf-nel","max_age":604800}',
    'report-to':
      '{"endpoints":[{"url":"https:\\/\\/a.nel.cloudflare.com\\/report\\/v3?s=6tEv%2Fk7XkC0so782muCCxAfbFeaMusFvyv839c8Xv74aKQFy1jD%2Fd8hRrldtfntrhuzCi5HG8W%2FlBxk1a9qKqxHObl79FhxBnK6pAOF6gGXc9Vi0wHnXb1hayCkTxolfpR7yoH89el9W34r1T8E%3D"}],"group":"cf-nel","max_age":604800}',
    server: 'cloudflare',
    'transfer-encoding': 'chunked',
    vary: 'Accept-Encoding',
    via: '1.1 2d741086cf4a760a29245ab77d5fa70a.cloudfront.net (CloudFront)',
    'x-amz-apigw-id': 'MUynzHpvIAMEtpA=',
    'x-amz-cf-id': 'YPxW5fWYSiPgHuOiocQyYkCFoxWDsuV4MtRBh1Yiym3m1b361Q2fgQ==',
    'x-amz-cf-pop': 'MAD56-P2',
    'x-amzn-errortype': 'ForbiddenException',
    'x-amzn-requestid': '7990f38f-d004-49cc-a406-f7cd0cb7df07',
    'x-cache': 'Error from cloudfront'
  },
  name: 'MicrolinkError',
  message:
    'EAUTH, Invalid API key. Make sure you are attaching your API key as `x-api-key` header.',
  description:
    'Invalid API key. Make sure you are attaching your API key as `x-api-key` header.'
} as MqlError)

/* extend */

mql.extend({ responseType: 'text' })

/* stream */

await mql.stream('https://example.com', { headers: { 'user-agent': 'foo' } })

/* arrraBuffer */

{
  const response = await mql.arrayBuffer('https://example.com', { meta: false })
  console.log(response.body)
}

/* buffer */

{
  const response = await mql.buffer('https://example.com', { meta: false })
  console.log(response.body)
}

/* redirects */

{
  const response = await mql('https://example.com', { meta: false })
  console.log(response.redirects)
}

/* detached */

{
  const result = await mql.detached('https://example.com', {
    screenshot: true,
    detach: true
  })
  const response: mql.MqlResponse = result
  console.log(response.data)
}

{
  const result = await mql.detached('https://example.com', {
    screenshot: true,
    detach: { webhook: 'https://example.com/microlink' }
  })
  const answer: mql.MqlResponse | mql.MqlPendingResponse = result
  if (answer.status === 'pending') console.log(answer.response.statusCode)

  const opts: mql.MqlOptions = {}
  expectType<mql.MqlResponse | mql.MqlPendingResponse>(
    await mql.detached('https://example.com', opts)
  )
  expectType<mql.MqlResponse>(
    await mql.detached('https://example.com', { detach: true })
  )
}

{
  const result = await mql('https://example.com', {
    detach: { webhook: 'https://example.com/microlink' }
  })
  expectType<mql.MqlResponse | mql.MqlPendingResponse>(result)
}

{
  const result = await mql('https://example.com', { detach: true })
  if (result.status === 'pending') console.log(result.response.headers)
  else console.log(result.data)
}

/* your own function as the type of a rule */
expectAssignable<mql.RuleFunction>((value: string) => Number(value))
expectAssignable<mql.RuleFunction>(async (value: string) => value.length)
expectAssignable<mql.RuleFunction>(function (value: string) { return value })
expectNotAssignable<mql.RuleFunction>(Number)
expectNotAssignable<mql.RuleFunction>(String)
expectNotAssignable<mql.RuleFunction>(Date)
expectNotAssignable<mql.RuleFunction>((value: number) => value)
