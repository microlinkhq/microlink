<div align="center">
  <a href="https://microlink.io"><img src="https://raw.githubusercontent.com/microlinkhq/microlink/master/.github/logo.svg" alt="Microlink logo" width="140"></a>
  <h1>microlink.io</h1>
  <p><b>Turn any URL into data.</b><br>The <a href="https://microlink.io">Microlink API</a> organized into products, each returning a direct result.</p>
  <p>
    <a href="https://www.npmjs.com/package/microlink.io"><img src="https://img.shields.io/npm/v/microlink.io.svg?style=flat-square&color=ea407b" alt="npm version"></a>
    <a href="https://www.npmjs.com/package/microlink.io"><img src="https://img.shields.io/npm/dm/microlink.io.svg?style=flat-square&color=654ea3" alt="npm downloads"></a>
    <a href="https://github.com/microlinkhq/microlink/blob/master/LICENSE.md"><img src="https://img.shields.io/npm/l/microlink.io.svg?style=flat-square&color=654ea3" alt="MIT license"></a>
  </p>
  <p>
    <a href="https://microlink.io">Website</a> ·
    <a href="https://microlink.io/docs/api/getting-started/overview">Docs</a> ·
    <a href="https://microlink.io/integrations">Integrations</a> ·
    <a href="https://microlink.io/pricing">Pricing</a> ·
    <a href="https://dashboard.microlink.io/signup">Get a free API key</a>
  </p>
</div>

Turning a page into markdown, taking a screenshot, or getting every link on a page shouldn't require hand-writing query parameters. Here every product is one method call, from Node or the CLI:

```mjs
import createClient from 'microlink.io'

const microlink = createClient()

const markdown = await microlink.markdown('https://example.com')
console.log(markdown) // → the page content as a Markdown string
```

```bash
npx microlink.io markdown https://example.com
```

## Install

```bash
npm install microlink.io
```

That also installs the `microlink` binary. Run it without installing anything via `npx microlink.io`, or install globally with `npm install -g microlink.io`. See [CLI](#cli) for every product as a subcommand.

## Usage

The export is a single factory. Call it once to get a client; the optional argument carries `apiKey` and any other client-wide defaults:

```mjs
import createClient from 'microlink.io'

// free client
const microlink = createClient()

// pro client
const microlinkPro = createClient({ apiKey: process.env.MICROLINK_API_KEY })
```

Whatever you pass to the factory is merged into every call, and per-call options can override it.

### Passing options

Every product method takes a single options object: `product(url, options)`. The library routes each key to the right destination automatically:

- `headers` travels as real HTTP request headers (never in the URL). The API forwards any `x-api-header-<name>` header to the target fetch as `<name>` — the right way to pass secrets like cookies.
- `fetch` replaces the `fetch` implementation that sends each API request (never in the URL). It receives the final request, headers and API key included, so it can log, route or retry it.
- Well-known capability keys nest under the product (for example `fullPage` for `screenshot`, `format` for `pdf`, `selector` for `markdown`).
- Everything else goes as a top-level API query parameter (`device`, `waitUntil`, `prerender`, `ttl`, `proxy`, ...).

```mjs
await microlink.screenshot('https://example.com', {
  fullPage: true, // nests under `screenshot`
  device: 'iPhone 11' // top-level query param
})
```

## Products

Every [microlink.io](https://microlink.io) product maps to a client method:

| Product | Method |
|---|---|
| Link preview / Metadata | `metadata(url)` |
| Markdown / HTML / Text | `markdown(url)` / `html(url)` / `text(url)` |
| Screenshot | `screenshot(url)` |
| Animated Screenshot | `screenshot(url, { animated: true })` |
| PDF | `pdf(url)` |
| Logo | `logo(url)` |
| Brand | `brand(url)` |
| Embed | `embed(url)` |
| Video / Audio | `video(url)` / `audio(url)` |
| Network | `network(url, patterns)` |
| Sitemap | `sitemap(url)` |
| Crawl | `crawl(url, { limit, depth })` |
| Lighthouse | `lighthouse(url)` |
| Technologies | `technologies(url)` |
| Search | `search(query)` |
| Function | `function(url, code)` |

Plus library extras: `links` / `images` / `videos` / `audios` / `emails` / `phones` collections and `extract` for custom data rules.

### metadata(url, options)

The unified metadata object (title, description, image, publisher, ...):

```mjs
const { title, description } = await microlink.metadata('https://vercel.com')
console.log(title, description)
```

### markdown(url, options) / html(url, options) / text(url, options)

The page content as Markdown, HTML or plain text. Use `selector` to scope it:

```mjs
const markdown = await microlink.markdown('https://example.com', { selector: 'article' })
console.log(markdown)
```

`markdown` also takes four options to trim the output, for example before it goes to an LLM:

- `exclude`: CSS selector(s), up to 50, of elements to remove before conversion.
- `toc`: `false` skips the table of contents.
- `images`: `false` removes images.
- `links`: `false` keeps each link's text and drops its URL.

```mjs
const markdown = await microlink.markdown('https://docs.stripe.com/api', {
  selector: 'main',
  exclude: ['nav', 'footer'],
  toc: false,
  links: false
})
```

```bash
npx microlink.io markdown https://docs.stripe.com/api --selector=main --exclude=nav,footer --no-toc --no-links
```

`chunk` answers a list of `{ text, tokens, headings }` ready to embed, instead of one string. A chunk never spans two headings, `tokens` is the exact `o200k_base` count, and `headings` is the path of headings it sits under. `chunk: true` uses 512 tokens with 64 of overlap; pass `{ tokens, overlap }` to change them (`tokens` from 256 to 8192, `overlap` from 0 to 1024 and at most half of `tokens`). `toc: true` with `chunk` answers `EINVALDATA`. `createClient({ chunk })` chunks every `markdown()` call until a call sets `chunk: false`, and a call's `chunk` settings merge over the client's.

```mjs
const chunks = await microlink.markdown('https://docs.stripe.com/api', {
  selector: 'main',
  chunk: { tokens: 1024, overlap: 128 }
})
// → [{ text: 'The Stripe API is organized around…', tokens: 278, headings: [] },
//    { text: '## Just getting started?…', tokens: 29, headings: ['Just getting started?'] }, …]
```

```bash
npx microlink.io markdown https://docs.stripe.com/api --selector=main --chunk.tokens=1024 --chunk.overlap=128
```

### screenshot(url, options)

Takes a screenshot and returns the asset object (`url`, `type`, `width`, `height`, `size`, ...):

```mjs
const { url } = await microlink.screenshot('https://example.com', { fullPage: true })
console.log(url)
```

### pdf(url, options)

Generates a PDF and returns the asset object:

```mjs
const { url } = await microlink.pdf('https://example.com', { format: 'A4' })
console.log(url)
```

### logo(url, options)

The brand logo of the site. Pass `square: true` to prefer the square variant:

```mjs
const { url } = await microlink.logo('https://github.com', { square: true })
console.log(url)
```

### brand(url, options)

The design of the site, ready to replicate: `logo` (`icon`, `wordmark`, `dark`), `colors` (roles such as `primary`, `background` and `text`, the `palette` by usage, and the CSS `variables`), `typography` (`fonts` and a type `scale` from `display` to `code`), `layout` (spacing, radius, shadows, breakpoints, motion) and `components` (button, link, input, card and nav, with `hover` and `focus` states). It is `null` when the URL is not HTML.

Every group is on; set one to `false` to skip it. `colorScheme: 'dark'` reads the dark theme:

```mjs
const { colors, typography } = await microlink.brand('https://stripe.com', {
  colorScheme: 'dark',
  logo: false,
  components: false
})
console.log(colors.primary, typography.scale.h1)
// → '#533AFD' { font: 'sohne-var', size: 48, weight: 300, lineHeight: 55.2, letterSpacing: -0.96 }
```

```bash
npx microlink.io brand https://stripe.com --colorScheme=dark --no-components
```

`brand` also works next to the metadata, as `metadata(url, { brand: true })` or `microlink https://stripe.com --brand`, and `request(url, { brand: true, embed: 'brand.logo.icon.url' })` answers an HTTP response whose `body` is the icon file as an `ArrayBuffer`.

### embed(url, options)

The oEmbed-style embeddable iframe (`{ html, scripts }`), e.g. for a YouTube video or a Tweet. Constrain with `maxWidth`/`maxHeight`:

```mjs
const { html } = await microlink.embed('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
console.log(html)
```

### video(url, options) / audio(url, options)

The primary video or audio of the page (e.g. the video of a Vimeo page or a Tweet), detected by the API and returned as the asset object:

```mjs
const { url } = await microlink.video('https://vimeo.com/76979871')
console.log(url) // → direct .mp4 URL
```

### links / images / videos / audios — (url, options)

Every media URL on the page as a clean `string[]` — absolute, junk-filtered and deduped. Scope with `selectorAll`:

```mjs
const links = await microlink.links('https://example.com', { selectorAll: 'nav a' })
console.log(links) // → ['https://example.com/docs', ...]
```

### emails(url, options)

Every email address present on the page — from `mailto:` links and plain text alike. It's a preset over the API's `email` rule type, which extracts and validates addresses server-side:

```mjs
const emails = await microlink.emails('https://microlink.io')
console.log(emails) // → ['hello@microlink.io']
```

### phones(url, options)

Every phone number present on the page, from `tel:` links and text alike, in international format and without duplicates. No numbers returns `[]`.

A number written without `+` does not say its country, so it is skipped unless `country` says how to read it. `country` is a two-letter code or a list of up to 5, where the first country that accepts a number wins. A local number without separators, such as `6175425942`, is only read from a `tel:` link, since in text it looks like any other number:

```mjs
const phones = await microlink.phones('https://www.mit.edu/contact/', { country: ['US', 'ES'] })
console.log(phones) // → ['+16172531000']
```

```bash
npx microlink.io phones https://www.mit.edu/contact/ --country=US --country=ES
```

### extract(url, rules, options)

Custom data rules with full [MQL rule grammar](https://microlink.io/docs/mql/getting-started/overview) parity — the same `data` rules object you'd write for raw MQL, with the result unwrapped:

```mjs
const { image } = await microlink.extract('https://microlink.io', {
  image: { selector: 'meta[property="og:image"]', attr: 'content', type: 'image' }
})
console.log(image) // → { url, type, size, size_pretty, width, height }
```

Five types check or parse the value and, in TypeScript, set the type of the field:

| `type` | Returns |
|---|---|
| `'price'` | `{ amount, currency, symbol }`, where `currency` is `null` when several share the symbol, such as `$` |
| `['enum', ['S', 'M', 'L']]` | the listed value the page shows |
| `['range', { min, max }]` | a number within the limits, one or both |
| `['pattern', '^SKU-\\d+$']` | the text, when the regular expression matches it. Write it as text in RE2 syntax, not as a `RegExp` |
| `'phone'` or `['phone', { country }]` | a list of phone numbers in international format |

The field is `null` when the value does not match, and a list when the rule uses `selectorAll`:

```mjs
const { price, stock } = await microlink.extract(
  'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html',
  {
    price: { selector: '.price_color', attr: 'text', type: 'price' },
    stock: { selector: '.instock', attr: 'text', type: ['range', { min: 0 }] }
  }
)
console.log(price, stock) // → { amount: 51.77, currency: 'GBP', symbol: '£' } 22
```

When a page repeats an image in several sizes, `['image', { dedupe: true }]` keeps only the largest and answers a list of URLs. It requires an `apiKey` (the free one works) and `selectorAll`, and `page.extract` inside a function does not take it:

```mjs
const { photos } = await microlinkPro.extract('https://commons.wikimedia.org/wiki/File:Example.jpg', {
  photos: { selectorAll: '#file img, .filehistory img', attr: 'src', type: ['image', { dedupe: true }] }
})
console.log(photos) // → ['https://upload.wikimedia.org/…/Example.jpg', …]
```

When no type fits, `type` takes your own function. It gets the text of the value, once per match with `selectorAll`, and returns the final one, or `null` to reject it. It requires an `apiKey` (the free one works):

```mjs
const book = 'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html'
const { upc, crumbs } = await microlinkPro.extract(book, {
  upc: { selector: 'table td', attr: 'text', type: value => value.toUpperCase().match(/.{4}/g).join('-') },
  crumbs: { selectorAll: '.breadcrumb li', attr: 'text', type: async value => value.toLowerCase() }
})
console.log(upc, crumbs) // → 'A897-FE39-B105-3632' ['home', 'books', 'poetry', 'a light in the attic']
```

The function runs on Microlink, not in your process: write an arrow or a function expression, and use nothing from outside it. Write `catch {` with no binding, since the API firewall blocks `catch (error) {`. When it fails, its field is `null`, a list leaves out the values that failed, and `request` says why in `warnings`:

```mjs
const { data, warnings } = await microlinkPro.request(book, {
  meta: false,
  data: { title: { selector: 'h1', attr: 'text', type: value => value + suffix } }
})
console.log(data.title, warnings) // → null { 'data.title.type': 'ReferenceError: suffix is not defined' }
```

It is refused next to `evaluate`, on Markdown, on a rule with nested rules (set it on each nested rule) and in `page.extract` inside a function.

Nested and array rules work the same way — every named product above is just a preset over this engine.

### network(url, patterns, options)

The data a page loads in the background: every `xhr` and `fetch` response whose URL matches a pattern, usually clean JSON from the site's own API. Requires an `apiKey`; the free one works.

A pattern is a full `http(s)` URL where `*` matches anything. Pass one, or a list of up to 10, which is still one request:

```mjs
const [first] = await microlinkPro.network(
  'https://quotes.toscrape.com/scroll',
  'https://quotes.toscrape.com/api/quotes*'
)
console.log(first.body.quotes.length) // → 10

const responses = await microlinkPro.network('https://shop.com/product/123', [
  'https://shop.com/api/products/*',
  'https://shop.com/api/stock/*'
])
const stock = responses.find(({ url }) => url.includes('/stock/'))?.body
```

Each response is `{ url, status, headers, body }`. `body` is parsed when it is JSON. When a body can't be answered, such as one over 2 MiB or a redirect, `body` is `null` and `error` says why. No match returns `[]`.

```bash
npx microlink.io network https://quotes.toscrape.com/scroll --network='https://quotes.toscrape.com/api/quotes*'
```

Repeat `--network` for several patterns. `metadata` and `extract` also take `network` as an option: `metadata(url, { network })` answers the metadata with the responses as `network`.

### sitemap(url, options)

Every page of a site, from its sitemaps, or only the links of the page when no sitemap could be read. The listed pages are never opened:

```mjs
const { pages, total, errors } = await microlink.sitemap('https://shop.com')
console.log(total, pages[0]) // → 248 { url: 'https://shop.com/about', lastmod: '2026-12-01' }
```

`lastmod` is copied from the sitemap, and `null` when it has none. `errors` lists what could not be read as `{ url, code, message }`: when it is not empty, pages can be missing. Each request reads at most 500 sitemaps, and `errors` says how many were left out. A very large site can take 90 seconds per request.

`source` says where the pages come from: `'sitemap'`, or `'links'` when no sitemap could be read. A request that answers `'links'` gives only the links of the page you send, so the site can have more pages, even when `errors` is empty. When a list takes several requests, one such answer is enough for the whole list to say `'links'`. An answer cached before the API had this field does not have it:

```mjs
const { pages, source } = await microlink.sitemap('https://books.toscrape.com')
if (source === 'links') console.warn('The site may have more pages')
```

`total` can change between calls, because the site can answer each one differently.

`include` and `exclude` take paths where `*` matches anything, one or a list, and `exclude` wins. `subdomains: true` adds the pages of the subdomains. `limit` is the most pages you want in total, and `total` still counts every page that matches:

```mjs
const { pages } = await microlink.sitemap('https://shop.com', {
  include: '/shoes/*',
  limit: 100
})
```

Each request answers up to 50,000 pages, and the method sends as many as the list needs: 120,000 pages usually cost 3 requests, or a few more when the URLs are very long. Use `for await` to start before the whole list is there and without keeping it in memory. The next request is sent only when the current pages run out, so leaving the loop stops it, and each loop asks for the list again:

```mjs
const list = microlink.sitemap('https://shop.com')
for await (const page of list) {
  console.log(page.url, page.lastmod)
}
if (list.errors.length > 0) console.warn('Pages can be missing', list.errors)
```

`errors` is the place that says that pages are missing: the call does not reject, and the loop ends as usual. After `await` it is in the result, and after a loop it is in the list, so read it once at the end. `list.total` is there too, the highest `total` of the requests so far, and so is `list.source`. If a list without `limit` ends with fewer pages than `total`, the site stopped answering part way, even when `errors` is empty: run it again later.

The first request is sent when you `await` or loop, not when you call the method. If a later request fails, `await` rejects with its error, and `for await` throws it after the pages it already gave. With `detach: { webhook }`, a queued call resolves `undefined` and the webhook gets one answer of up to 50,000 pages, with a `cursor` when there are more. `for await` has no pages to give then, so it throws `EDETACHED`. When the first answer is already cached, the call waits for the whole list and no webhook follows.

When a list takes several requests and one runs out of time before every sitemap is read, or has a `total` under half of the highest one so far because the site blocked or failed it, going on from it would skip pages. The method repeats that request first, up to 3 times per list, and each repeat counts as one more request. If that does not help, the list goes on without those pages, or ends there, and `errors` says so with what failed: with an entry whose `code` ends in `TIMEOUT`, such as `ETIMEOUT`, when it ran out of time. When the first request is partial and has no more pages after it, it is not repeated: `errors` says so too.

```bash
npx microlink.io sitemap https://shop.com --include='/shoes/*' --limit=100
```

Repeat `--include` or `--exclude` for several paths.

### crawl(url, options)

The same request on every page of a site. `limit` is required: it is the most pages to request, from 1 to 10,000, and each page counts as one request. The pages that robots.txt refuses are not requested. When no sitemap could be read, the pages are only the ones that the URL you send links to, and `truncated` is `true`, since the site may have more: pass a [`depth`](#follow-links) of 2 or more to follow their links too. `include` and `exclude` choose the pages by path, as in `sitemap`. Set `exclude` in the call: one set in the client is only for Markdown. Every other option goes to each page:

```mjs
const { pages } = await microlink.crawl('https://shop.com', {
  limit: 500,
  include: '/shoes/*',
  meta: false,
  data: { price: { selector: '.price', attr: 'text', type: 'price' } }
})
console.log(pages[0].url, pages[0].data)
// → 'https://shop.com/shoes/1' { price: { amount: 51.77, currency: 'GBP', symbol: '£' } }
```

`data` adds your fields to the metadata of each page, and `meta: false` leaves the metadata out. For the text of every page, pass `meta: false` and `data: { markdown: { attr: 'markdown' } }`.

A page is `{ url, statusCode, data, error }`. When a page fails, its `data` is `null` and its `error` is `{ code, message }`: one bad page does not stop the others. Next to `pages`, the result has:

| Field | What it says |
|---|---|
| `total` | the pages that were found, up to `limit`. In `sitemap` it counts every page of the site |
| `completed`, `failed` | how many of them worked, and how many did not |
| `stopped` | why the crawl ended early, or `null`. With `'quota'` your quota ran out, and the pages after that are not in `pages`. With `'time'` (24 hours) or `'error'`, the pages without a result are in `pages`, failed with `ECRAWLFAILED` |
| `truncated` | `true` when the site has, or may have, pages that are not in the crawl: over `limit`, in a part that could not be listed, or because no sitemap could be read and only the links of the URL are in it. With `depth`, see [Follow links](#follow-links) |
| `disallowed` | how many pages robots.txt refused. `total` does not count them |
| `errors` | the parts of the site that could not be listed, as `{ url, code, message }`. With `EROBOTS`, the robots.txt of that host failed, so none of its pages is in the crawl. When it fails only later, while `depth` follows links, the pages already read stay, and no more of that host are added |
| `endedAt` | when the crawl ended, as an ISO date, or `null` when the site has no page |
| `expiresAt` | until when the pages can be read again, as an ISO date, or `null` when the site has no page |

#### Follow links

Without `depth`, a crawl reads only the pages that the site lists. With it, a whole number from 1 to 5, the crawl starts from the page at the URL and the listed pages, then follows their links, and the links of those pages, up to that many levels:

```mjs
const { pages, truncated } = await microlink.crawl('https://shop.com', {
  limit: 50,
  depth: 2
})
```

It follows links on the same site, under the path of the URL, that robots.txt allows and that `include` and `exclude` want: a crawl of `https://shop.com/blog` stays in `/blog`. `include` and `exclude` do not leave out the page at the URL. A sitemap file as the URL is not read as a page, and sets no path. The crawl ends at `limit`, at `depth`, or when no page adds a link.

When no sitemap could be read, the pages that the URL links to are the first level, so a `depth` of 1 reaches no further than them. Use 2 or more.

- **`total` grows while the crawl runs.** It is final only in the result, once the crawl ended. Until then, `completed + failed` can reach `total` with more pages still to come, so never take that for the end.
- **`truncated` is `true`** when `limit` or a limit of the API left a page or a link out, when `errors` names a part that could not be listed, when the links of a page were lost, or when the crawl stopped before it followed them. It is never `true` because of `depth`, nor only because no sitemap could be read.
- **Each page costs one request**, and its links cost nothing more. A page already cached by an ordinary request is read again.
- **`pages` come in order** of the round of links that found them, then depth, then address. The order is the same on a site that did not change, except when the quota runs out in the middle of a round.

A site that makes endless addresses that look exactly like its own sections can take most of `limit`: leave them out with `exclude`. A `depth` that is not a whole number from 1 to 5 rejects with `EINVALQUERY`.

#### Show the progress

A crawl can take seconds or hours, up to 24, and its pages come when it ends. Until then, the object that `crawl` returns says how far it is:

```mjs
import createClient from 'microlink.io'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })
const crawl = microlink.crawl('https://shop.com', { limit: 500 })

const timer = setInterval(() => {
  process.stdout.write(`\r${crawl.completed + crawl.failed} of ${crawl.total ?? '?'} pages`)
}, 1000)

const { pages, failed } = await crawl.finally(() => clearInterval(timer))
console.log(`\nDone: ${pages.length} pages, ${failed} failed`)
```

The numbers change when the method checks the crawl, which can be minutes apart in a long one. `total` is `null` until every page is listed, and with `depth` it grows until the crawl ends. The other fields are there too: read them after the loop, or after `await`.

#### Save the pages to a file, and stop and start again

`for await` also waits for the end, then gives one page at a time, so a big crawl does not have to fit in memory:

```mjs
import { open } from 'fs/promises'
import createClient from 'microlink.io'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })
const crawl = microlink.crawl('https://shop.com', { limit: 10_000 })

const file = await open('pages.jsonl', 'w')
for await (const page of crawl) {
  await file.write(JSON.stringify(page) + '\n')
}
await file.close()

console.log(`Saved ${crawl.completed + crawl.failed} pages`)
if (crawl.stopped) console.warn(`It ended early: ${crawl.stopped}`)
if (crawl.truncated) console.warn('Pages can be missing', crawl.errors)
```

You can stop this program at any moment and run it again. The crawl runs in the API, not in your program, so the second run joins it, or reads its pages if it ended. The pages are not requested or paid for again.

That works while the call is the same: the same URL, options, `x-api-header-*` headers and API key. A change to an option that changes what a page answers starts another crawl. A change in the site does not: the pages are the ones the crawl read, until it expires. `start`, `pageSize`, `detach`, `timeout`, `retry`, `ttl` and `staleTtl` never do.

It also works until `expiresAt`. A crawl is kept for its `ttl`, like any other response, counted from its end, or 24 hours without one. To keep it for longer, pass `ttl` in the call that starts it, which needs an `apiKey`:

```mjs
const { pages, expiresAt } = await microlink.crawl('https://shop.com', {
  limit: 500,
  ttl: '7d'
})
```

Only the `ttl` of that first call counts. Reading the pages, a webhook or a later call with another `ttl` does not move `expiresAt`, which is never later than 30 days and 1 hour after the crawl started: only a `ttl` over 28 days can reach that.

Until then the same call always gives the same pages, and there is no way to ask for new ones: look at `endedAt` to know how old they are. After that, it starts a new crawl and pays for it. `for await` asks for the pages as it goes, so a loop that is still reading when the crawl expires rejects with `ECRAWLNOTFOUND`.

To be sure that a call never starts a crawl, pass `start: false`: it reads the crawl if there is one, and rejects with `ECRAWLNOTFOUND` if not:

```mjs
const { pages } = await microlink.crawl('https://shop.com', {
  limit: 10_000,
  start: false
})
```

One object never pays twice by itself. Once the API says that the crawl started, its next calls only read. If your computer sleeps for days in the middle, the call reads the pages when it wakes up, or rejects with `ECRAWLNOTFOUND` when they are not kept anymore. It does not start again.

#### What it costs

The call that starts a crawl is one request, each call that checks it or reads its pages is one request, also when that call fails, and each page is one request, except pages served from the edge cache. With `depth`, the links of a page cost nothing more, and a page already cached by an ordinary request is read again. An answer holds about 8 MB of pages, or `pageSize` pages if you set it, and `for await` asks for the next one only when the current pages run out. A second loop over the same object asks for the pages again.

The API says when to check again, and the method never checks sooner: after a tenth of the time the crawl has taken, from 30 seconds to 15 minutes, and never more than half the `ttl`. A crawl of one minute takes about 2 checks, one of an hour about 36, and one of 24 hours about 130. A crawl of 10 pages or fewer is checked every 5 seconds for its first 30 seconds, so a short one ends sooner for you.

To pay for no checks, use a webhook: with `detach: { webhook }` and an `apiKey`, the call resolves `undefined` once the crawl is queued, and the API posts the result when it ends, with a `cursor` when the pages do not fit in one post. To read all of them, make the same call without `detach` and with `start: false`. The post does not move `expiresAt`. `for await` has no pages to give for a queued crawl, so it throws `EDETACHED`. If the crawl already ended, the call reads its pages as usual and nothing is posted. A crawl that is running keeps the webhook it started with: adding one, or changing it, rejects with `EINVALQUERY`.

#### When something fails

A lost connection, a busy API or a server error is tried again, with a longer pause each time. Before the API has answered once, the call rejects after 5 retries, and after that, after 12 retries in a row. That is about a minute and about half an hour, unless the API says how long to pause. Any other error rejects at once:

| `code` | What happened, and what to do |
|---|---|
| `ERATE`, `ECREDITS` | Your quota ran out, and a check needs quota too. A crawl that started is kept until its `expiresAt`: when you have quota, make the same call with `start: false`, which never pays for the pages again. It can expire before your quota is back, and then its pages are lost: a call without `start: false` starts the crawl again and pays for it. A `ttl` in the first call that outlasts the wait avoids that, and so does a webhook for the pages that fit in its post, which you need no quota to read. Both need an `apiKey` |
| `EINVALTTL` | `ttl` is not valid, or is over the limit of your plan |
| `EDETACHPENDING` | The crawl was still running after 25 hours of waiting. Make the same call later |
| `ECRAWLNOTFOUND` | There is no crawl to read: it is not kept anymore, or with `start: false` it never started. A call without `start: false` starts one, and pays for every page |
| `EINVALQUERY` | An option is not valid, or `limit` is missing |

When the crawl is known to be kept, the message of the error says so.

To stop waiting sooner, pass a `signal`. The call rejects with its reason at once, and the crawl goes on in the API:

```mjs
const { pages } = await microlink.crawl('https://shop.com', {
  limit: 500,
  signal: AbortSignal.timeout(10 * 60_000)
})
```

```bash
npx microlink.io crawl https://shop.com --limit=500 --include='/shoes/*' > pages.json
npx microlink.io crawl https://shop.com --limit=50 --depth=2 > linked-pages.json
```

Any other flag goes to each page, and `--data` takes the rules as JSON. While it waits, stderr says how many of the pages found are done. With `--detach.webhook` it prints the progress once and ends. Stop the command and run it again to go on, as with the program above.

### technologies(url, options) / lighthouse(url, options)

The tech stack behind a site, or a full Lighthouse report:

```mjs
const technologies = await microlink.technologies('https://microlink.io')
console.log(technologies) // → [{ name: 'Cloudflare', ... }]
```

### search(query, options)

Google as structured data (via [@microlink/google](https://github.com/microlinkhq/google)) — built for agents, RAG pipelines, and anything that needs fresh Google results without parsing SERP HTML. Requires an `apiKey`. [Google search operators](https://ahrefs.com/blog/google-advanced-search-operators/) (`site:`, `filetype:`, quotes, ...) work as-is:

```mjs
const page = await microlink.search('Lotus Elise S2')
console.log(page.results)
// → [{ title: 'Lotus Elise - Wikipedia', url, description }, ...]
console.log(page.knowledgeGraph) // entity card, when Google shows one
console.log(page.peopleAlsoAsk) // related questions
console.log(page.relatedSearches) // query expansion ideas
```

`type` routes the query to any of the 10 Google verticals, each returning fields normalized for that surface:

| `type` | Returns |
|---|---|
| `search` (default) | web results + knowledge graph, related questions/searches |
| `news` | articles with `publisher`, `date`, thumbnail |
| `images` | full-resolution image URLs with dimensions |
| `videos` | video metadata with duration |
| `places` / `maps` | local entities with address, phone, coordinates, ratings, hours |
| `shopping` | products with parsed `price` and ratings |
| `scholar` | papers with citation counts and PDF links |
| `patents` | filings with ISO 8601 dates |
| `autocomplete` | query suggestions |

```mjs
const news = await microlink.search('open source llm', { type: 'news', period: 'week' })
console.log(news.results[0])
// → { title: 'DeepSeek open sources DSpark...', publisher: 'VentureBeat', date: '2026-06-30T...' }

const shopping = await microlink.search('macbook pro', { type: 'shopping' })
console.log(shopping.results[0].price) // → { symbol: '$', amount: 1999 }

const autocomplete = await microlink.search('how to fine tune', { type: 'autocomplete' })
console.log(autocomplete.results.map(r => r.value)) // → ['how to fine tune llm', ...]
```

`location` (ISO 3166-1 country code) localizes ranking and language; `period` (`hour`/`day`/`week`/`month`/`year`) constrains freshness; `limit` caps results per page; `page` selects which page to fetch (1 default):

```mjs
await microlink.search('recetas de pasta', { location: 'es', limit: 10 })
await microlink.search('node.js frameworks', { page: 2 })
```

`from` and `to` limit the results to dates, both days included, and either one works alone. `include` and `exclude` limit them to domains, as a string or a list, up to 10 between the two:

```mjs
const page = await microlink.search('web scraping', {
  from: '2026-11-01',
  to: '2026-11-30',
  include: ['github.com', 'news.ycombinator.com'],
  exclude: 'gist.github.com'
})
```

Dates work with the `search`, `news`, `videos` and `images` types, and not together with `period`. Domains work with `search`, `videos` and `images`. Anything else rejects with `EINVALQUERY`. `next()` keeps the filters. The `html()` and `markdown()` of the page itself do not apply them. A web result has a `date` when Google gives one. For older `news` and `videos` results, `date` is approximate and can fall outside the range. An `exclude` passed to the factory is the CSS selector option of `markdown`, so `search` ignores it: pass the domains on each call.

Results compose in depth: every result with a `url` exposes lazy `.html()` and `.markdown()` for fetching the full page content only when needed — the source-expansion pattern for RAG:

```mjs
const page = await microlink.search('site:openai.com function calling guide')
await Promise.all(
  page.results.slice(0, 3).map(async result => ({
    title: result.title,
    url: result.url,
    markdown: await result.markdown()
  }))
)
```

The page itself serializes too: `page.html()` and `page.markdown()` return the whole Google results page as HTML or Markdown — useful for feeding a SERP straight to an LLM or building your own parser on top:

```mjs
const page = await microlink.search('Lotus Elise S2')
const markdown = await page.markdown() // the SERP as Markdown
const html = await page.html() // the SERP as HTML
```

Pages chain with `.next()`, or jump ahead with `{ page: 2 }`:

```mjs
let page = await microlink.search('node.js frameworks')
while (page) {
  for (const result of page.results) console.log(result.title)
  page = await page.next()
}
```

### function(url, code, options)

Run any JavaScript remotely in a sandboxed runtime — no Lambda bundle, no browser fleet, no server ([guide](https://microlink.io/docs/guides/function)). You write a plain function; the library handles serialization, compression and the API call for you. Requires an `apiKey`; the free one works ([sign up](https://dashboard.microlink.io/signup)). Without one, the call rejects with [`EFUNCTION`](https://microlink.io/efunction). When the code doesn't reference `page`, no browser is started, making execution faster and cheaper:

```mjs
import createClient from 'microlink.io'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })

const { value } = await microlink.function('https://example.com', () => 40 + 2)
console.log(value) // → 42
```

When it references `page`, Microlink starts a headless browser and navigates to the URL first, handing your code the full [puppeteer `page`](https://pptr.dev/api/puppeteer.page) for clicks, waits, evaluation and navigation ([browser interaction](https://microlink.io/docs/guides/function/browser-interaction)):

```mjs
const { value } = await microlink.function('https://example.com', async ({ page }) => {
  await page.waitForSelector('title')
  return page.$eval('title', el => el.textContent)
})
console.log(value) // → 'Example Domain'
```

The function runs on Microlink, so `puppeteer-core` is not needed at runtime. For TypeScript to type `page` and `response` as Puppeteer's `Page` and `HTTPResponse`, install `puppeteer-core` and `@types/node` (Puppeteer's types reference Node.js) as dev dependencies. Without `puppeteer-core` they are typed `any`.

Any extra option you pass is forwarded into the function scope — the simplest way to make one function reusable across requests ([custom parameters](https://microlink.io/docs/guides/function/writing-functions)):

```mjs
const { value } = await microlink.function(
  'https://example.com',
  ({ page, selector }) => page.$eval(selector, el => el.textContent),
  { selector: 'title' }
)
console.log(value)
```

You can `require()` any npm package inside the function — dependencies are detected, installed on the fly into the sandbox, and cached for subsequent runs. Pin a version with `require('cheerio@1.0.0')`:

```mjs
const { value } = await microlink.function('https://news.ycombinator.com', async ({ page }) => {
  const cheerio = require('cheerio')
  const $ = cheerio.load(await page.content())
  return $('.titleline > a').map((i, el) => $(el).text()).toArray()
})
console.log(value) // → ['Top HN story', ...]
```

The result carries more than the return value — `console.log` calls are captured in `logging`, and `profiling` reports peak cpu/memory plus per-phase timings (`install`/`build`/`spawn`/`run`) so you can spot the bottleneck ([profiling](https://microlink.io/docs/guides/function/profiling-and-performance)):

```mjs
const { isFulfilled, value, logging, profiling } = await microlink.function('https://example.com', ({ page }) => {
  console.log('visiting page')
  return page.title()
})
console.log(isFulfilled) // → true
console.log(value) // → 'Example Domain'
console.log(logging.log) // → [['visiting page']]
console.log(profiling.phases) // → { install: 0, build: 7.8, spawn: 68.5, run: 0.02, total: 73.7 }
```

When the code throws, the promise still resolves: `isFulfilled` is `false` and `value` carries the error as `{ name, message }`. Resource limits surface the same way with plan-aware errors (`TimeoutError`, `MemoryError`, `CodeSizeError`, ...) — see [troubleshooting](https://microlink.io/docs/guides/function/troubleshooting). From the CLI, put the code in a file and pass extra scope variables as flags: `npx microlink.io function https://example.com --file ./fn.js --selector title`. The CLI reads the key from `--api-key`, else `microlink login`, else `MICROLINK_API_KEY`.

## Recipes

Ready-made calls for popular sites, plus SEO checks. `microlink.io/recipes` finds the right URL from a link, a handle or an id, and holds the selectors and function code each one needs:

```mjs
import createClient from 'microlink.io'
import { runRecipe } from 'microlink.io/recipes'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })

const transcript = await runRecipe(microlink, 'youtube', 'transcript', 'dQw4w9WgXcQ')
const readme = await runRecipe(microlink, 'github', 'readme', 'microlinkhq/browserless')
```

`runRecipe(client, site, action, input, options)` takes the options of the client method behind it. It rejects with a `MicrolinkError`: `EINVALINPUT`, before any request, for an input of another kind, an `authToken` the recipe cannot use, an audit `limit` that is not a number, or a `cursor` that is `null`; or the error a function threw. A site or action that does not exist is a `TypeError`. `RECIPES[site][action]` holds the request itself (`method`, `options`, `rules`, `code`).

| Site, action | Input | Result |
|---|---|---|
| `seo`, `audit` | site URL | facts of every page in the sitemaps (status, title, description, headings, noindex, canonicals, words), a batch per call |
| `seo`, `page` | page URL | search tags, headings, structured data, social tags and image alt text of one page, with its issues |
| `seo`, `crawlers` | site URL | which search and AI crawlers robots.txt allows (Googlebot, GPTBot, ClaudeBot…) |
| `seo`, `links` | page URL | broken links among up to 500 same-site links of a page |
| `x`, `tweet` | tweet URL or id | text, author, likes, replies, media and quoted tweet |
| `x`, `screenshot` | tweet URL or id | image of the tweet card alone |
| `x`, `tweets` | X handle or profile URL | latest tweets of a profile, pinned first: about 5, or dozens with `authToken`; `unread` lists the ones X did not return in time |
| `x`, `profile` | X handle or profile URL | name, bio, avatar, banner and follower counts |
| `x`, `article` | X article URL, or the tweet that shares it | a long-form article as Markdown |
| `instagram`, `post` | Instagram post or reel URL | caption, author, likes, comments and cover image |
| `instagram`, `embed` | Instagram post or reel URL | official embed HTML |
| `instagram`, `screenshot` | Instagram post or reel URL | image of the post card alone |
| `instagram`, `profile` | Instagram handle or profile URL | name, bio, avatar, follower, following and post counts |
| `youtube`, `transcript` | YouTube video URL or id | what is said in the video, as Markdown |
| `youtube`, `metadata` | YouTube video URL or id | title, channel, description, publish date and thumbnail |
| `youtube`, `video` | YouTube video URL or id | direct video file URL |
| `youtube`, `audio` | YouTube video URL or id | direct audio file URL |
| `youtube`, `embed` | YouTube video URL or id | official player HTML |
| `tiktok`, `metadata` | TikTok video URL | caption, author, date and cover image of a video |
| `tiktok`, `audio` | TikTok video URL | the sound of a video as an audio file URL |
| `tiktok`, `embed` | TikTok video URL | official embed HTML |
| `tiktok`, `screenshot` | TikTok video URL | image of the video in its player; needs the full video URL |
| `tiktok`, `profile` | TikTok handle or profile URL | name, bio and avatar |
| `facebook`, `post` | Facebook post, reel or video URL | text, views, reactions and image of a public post, reel or video |
| `facebook`, `embed` | Facebook post, reel or video URL | official player HTML |
| `facebook`, `screenshot` | Facebook post, reel or video URL | image of a public post, reel or page |
| `facebook`, `page` | Facebook page URL | name, description, followers and avatar of a public page |
| `amazon`, `product` | Amazon product URL or ASIN | title, price, currency, rating, review count and image |
| `amazon`, `screenshot` | Amazon product URL or ASIN | image of the product page |
| `linkedin`, `profile` | LinkedIn profile, company, school or showcase URL | name, headline and avatar of a person, or a company page with followers |
| `linkedin`, `post` | LinkedIn post URL | text, author and image of a public post |
| `linkedin`, `screenshot` | LinkedIn post URL | image of the post card alone |
| `substack`, `article` | Substack post URL, custom domains included | full text of a post as Markdown |
| `substack`, `metadata` | Substack post URL, custom domains included | title, subtitle, author, date and cover image |
| `substack`, `screenshot` | Substack post URL, custom domains included | image of the post |
| `spotify`, `metadata` | Spotify link or URI | title, artist and cover art of a track, album, playlist or episode |
| `spotify`, `audio` | Spotify link or URI | 30 second preview as an MP3 URL |
| `spotify`, `embed` | Spotify link or URI | official player HTML |
| `github`, `repo` | GitHub repository URL or owner/repo | description, owner and social image of a repository |
| `github`, `readme` | GitHub repository URL or owner/repo | README of a repository as Markdown |
| `github`, `profile` | GitHub user or organization | name, bio and avatar of a user or organization |
| `github`, `screenshot` | GitHub repository URL or owner/repo | image of the repository page |
| `page`, `loadMetrics` | page URL | requests, transfer size, TTFB, FCP, DOMContentLoaded and load time |

The `seo` recipes and the `tweet`, `tweets` and `profile` of `x` need a paid plan. `loadMetrics` needs an API key; the free one works.

`seo.audit` reads a batch of pages per call (`limit`, 50 by default). Pass `next` back as `cursor` until it is `null`:

```mjs
const pages = []
const skippedSitemaps = []
let cursor
do {
  const batch = await runRecipe(microlink, 'seo', 'audit', 'https://example.com', { cursor })
  pages.push(...batch.pages)
  skippedSitemaps.push(...(batch.skippedSitemaps ?? []))
  cursor = batch.next
} while (cursor)
```

The first page is the site URL itself, with `source: 'start'`. It comes again when a sitemap lists it, so leave one of them out before you count. `url`, `robots` and `guessedSitemap` come with the first call only. A sitemap that could not be read has a `problem` and is not tried again, and one that changes between calls can repeat or miss pages. `skippedSitemaps` lists the sitemaps whose address is too long to ask for in a later call: the pages they still had are not in the audit.

`x` `tweets` and `profile` take `authToken`, the `auth_token` cookie of an X session, to read X as that account. It travels in a header, never in the URL.

## Raw requests

When a product method is not enough, `request` sends the options verbatim as API query params, routes `headers` as HTTP request headers, and resolves the full payload: `status`, `data`, `statusCode`, `redirects`, `headers` and the HTTP `response`. `apiUrl` returns the URL that same call would hit, without sending it:

```mjs
import createClient from 'microlink.io'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })

const { data, response } = await microlink.request('https://github.com', {
  screenshot: true,
  palette: true
})

console.log(createClient().apiUrl('https://github.com', { screenshot: true }))
```

A keyed client points `apiUrl` at `pro.microlink.io`. The key itself travels as a header, never in the URL.

With `embed` or `stream`, the API answers with the asset itself as binary content, so `request` resolves the HTTP response instead: `statusCode`, `headers` and the binary `body` as an `ArrayBuffer`.

## Background requests

Add `detach: true` to any call to run it in the background (`crawl` always does, with [its own waits and costs](#what-it-costs)), with up to 5 minutes for the request instead of the usual limit. The method resolves with the same value as without it: the API answers `202` while the request is queued or running, and the method sends the same request again until the result is ready.

```mjs
import createClient from 'microlink.io'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })

const { url } = await microlink.screenshot('https://example.com', {
  fullPage: true,
  detach: true
})
```

The wait follows the `Retry-After` the API sends, growing up to 30 seconds between tries, and only the first try and the one that gets the result count as requests: the tries in between are answered at the edge and are free. A request the API could not queue (`EDETACHQUEUE`) is sent again; any other error rejects as usual. After an hour the call rejects with `EDETACHPENDING`. The request keeps running, and the same call made later picks up its result. Pass an AbortSignal as `signal` to stop waiting sooner, and `detach` to the factory to use it on every call. See [background requests](https://microlink.io/docs/guides/common/background-requests).

To have the result sent to you instead of waiting for it, pass `detach: { webhook }` with an `https` URL and an API key. The call sends one request and resolves `undefined` once it is queued (`request` resolves the `202` answer itself), and the API posts the outcome to the webhook, signed with your API key. A result that is already cached resolves as usual, and no webhook follows. Only that one request counts. On the CLI, the flag is `--detach.webhook=<url>`, and a queued request prints `{ "status": "pending" }`.

```mjs
const shot = await microlink.screenshot('https://example.com', {
  detach: { webhook: 'https://example.com/microlink' }
})

if (shot === undefined) console.log('queued: the result goes to the webhook')
```

A search with dates or domains can take longer than a minute, so it is a good case for `detach`. With `detach: true`, `next()` and the `html()` and `markdown()` of the page and its results run in the background too:

```mjs
const page = await microlink.search('web scraping', {
  from: '2026-11-01',
  to: '2026-11-30',
  detach: true
})
const nextPage = await page.next()
```

With `detach: { webhook }`, a search that is not cached resolves `undefined`, so there is no page and no `next()`: ask for another page with the `page` option, and the `html` and `markdown` options request nothing for it. On a cached page, `next()`, `html()` and `markdown()` resolve `undefined` when what they ask for is not cached.

See [detach](https://microlink.io/docs/api/parameters/detach#webhook) for the payload and how to verify its signature.

## Authenticated requests

Secrets stay out of URLs: `apiKey` is sent as the `x-api-key` header, and `headers` travel as real request headers:

```mjs
import createClient from 'microlink.io'

const microlink = createClient({ apiKey: process.env.MICROLINK_API_KEY })

console.log(await microlink.markdown('https://x.com/some/article', {
  headers: { 'x-api-header-cookie': 'auth_token=...' } // forwarded to the target as `cookie`
}))
```

## Error handling

Any API error rejects with a `MicrolinkError` carrying `code`, `statusCode` and a human-readable `description`:

```mjs
import createClient, { MicrolinkError } from 'microlink.io'

const microlink = createClient()

try {
  await microlink.screenshot('https://example.com')
} catch (error) {
  if (error instanceof MicrolinkError) console.error(error.code, error.description)
}
```

A `2xx` answer that is not JSON, such as a block page from something in front of the API, rejects with `EFATALCLIENT`. The error keeps the `statusCode`, the `headers`, the whole body in `data.url` and the parse error in `cause`. `description` has the first 1,000 characters of the body. `data.url` keeps the raw body, so treat it as sensitive.

An error never repeats the credentials its request carried: the API key, the `authorization` and `cookie` headers, the headers forwarded to the target, and the user and password of a proxy, the target or the endpoint. They are replaced with `[redacted]` in `message`, `description`, `data` and `headers`, where they appear as sent or percent, form or JSON encoded. In `url` the value is masked and the rest stays, so you can still read what was asked, but sending that `url` again is not the same request: `microlink.last.requestUrl` has it as sent. Two fields keep what was sent: `cause`, the error of the HTTP client, and the raw body in `data.url` of an `EFATALCLIENT`. Do not log them.

## CLI

Every product is a `microlink` subcommand — `npx microlink.io` works without a global install. Run `microlink buy` to purchase an API key, then `microlink login` to save it. The CLI uses `--api-key` first, then the saved login, then `MICROLINK_API_KEY`, the same order as the MCP server: signing in always replaces a stale env key, and `--api-key` overrides both for one call. `microlink setup` detects the coding agents on this machine, installs the Microlink skill for them and adds the remote MCP server (`https://mcp.microlink.io`, OAuth, no API key) to Claude Code, Codex, Cursor, Gemini CLI and VS Code. It never replaces a `microlink` server you already configured.

```bash
npx microlink.io buy
npx microlink.io login
npx microlink.io setup
npx microlink.io markdown https://example.com
npx microlink.io screenshot https://example.com --fullPage
npx microlink.io logo https://github.com --square
npx microlink.io links https://example.com
npx microlink.io sitemap https://example.com --include='/blog/*' --limit=100
npx microlink.io crawl https://example.com --include='/blog/*' --limit=100
npx microlink.io search "best coffee" --limit 10 --location es
npx microlink.io search "web scraping" --from 2026-11-01 --include github.com --include dev.to
npx microlink.io extract https://microlink.io --data '{"image":{"selector":"meta[property=og:image]","attr":"content","type":"image"}}'
npx microlink.io function https://example.com --file ./fn.js
```

## Related

- [@microlink/mql](https://github.com/microlinkhq/mql) — the low-level Microlink Query Language client (raw envelopes, `buffer`/`stream` access).
- [@microlink/google](https://github.com/microlinkhq/google) — structured Google data, powering `search`.
- [@microlink/function](https://github.com/microlinkhq/function) — remote JavaScript functions, powering `function` ([guides](https://microlink.io/docs/guides/function)).

## License

**microlink.io** © [microlink.io](https://microlink.io), released under the [MIT](https://github.com/microlinkhq/microlink/blob/master/LICENSE.md) License.

> [microlink.io](https://microlink.io) · GitHub [microlinkhq](https://github.com/microlinkhq) · X [@microlinkhq](https://x.com/microlinkhq)
