// @ts-ignore puppeteer-core is an optional peer dependency: without it, Page and HTTPResponse are any
import type { HTTPResponse as PuppeteerHTTPResponse, Page as PuppeteerPage } from 'puppeteer-core' with { 'resolution-mode': 'import' }
import createGoogleClient = require('@microlink/google')
import mql = require('@microlink/mql')

type WebhookDetach = { webhook: string }

type BrandGroups = mql.BrandGroups

type Brand = mql.Brand

/**
 * Transport & top-level API query params. Unknown keys fall through
 * to the API query string, or to the scope of a `function`, so an index
 * signature is provided.
 */
interface FunctionOptions {
  apiKey?: string
  endpoint?: string
  headers?: Record<string, string>
  signal?: AbortSignal
  fetch?: typeof globalThis.fetch
  adblock?: boolean
  animations?: boolean
  audio?: boolean
  brand?: boolean | BrandGroups
  cacheKey?: string
  click?: string | string[]
  colorScheme?: 'light' | 'dark' | 'no-preference'
  detach?: boolean | WebhookDetach
  device?: string
  filename?: string
  filter?: string
  force?: boolean
  javascript?: boolean
  mediaType?: string
  meta?: boolean | { logo?: boolean | { square: boolean } }
  modules?: string | string[]
  prerender?: boolean | 'auto'
  proxy?: string | { url: string } | { location: string }
  retry?: number
  scripts?: string | string[]
  scroll?: string
  staleTtl?: string | number
  styles?: string | string[]
  timeout?: number
  ttl?: string | number
  video?: boolean
  viewport?: Record<string, unknown>
  waitForSelector?: string
  waitForTimeout?: number
  waitUntil?: string | string[]
  [key: string]: unknown
}

interface Options extends FunctionOptions {
  /** 1 to 10 full URL patterns of the `xhr` and `fetch` responses to answer as `network`, where `*` matches anything. Needs an API key. */
  network?: string | string[]
}

interface ContentOptions extends Options {
  selector?: string
  selectorAll?: string | string[]
  type?: string
}

interface MarkdownTrimOptions extends ContentOptions {
  /** CSS selector(s), up to 50, of elements to remove before conversion. */
  exclude?: string | string[]
  /** `false` removes images. */
  images?: boolean
  /** `false` keeps each link's text and drops its URL. */
  links?: boolean
}

type DottedChunkKey = `chunk.${string}`

type UnsafeSegment = '__proto__' | 'constructor' | 'prototype'

type DiscardedChunkPath =
  | `chunk.${UnsafeSegment}`
  | `chunk.${UnsafeSegment}.${string}`
  | `chunk.${string}.${UnsafeSegment}`
  | `chunk.${string}.${UnsafeSegment}.${string}`

type ChunkPathOf<O> = Exclude<Extract<keyof O, DottedChunkKey>, DiscardedChunkPath>

interface MarkdownWholeOptions extends MarkdownTrimOptions {
  /** `false` keeps the Markdown as one string. */
  chunk?: false
  /** `false` skips the table of contents. */
  toc?: boolean
  [key: DottedChunkKey]: never
}

interface MarkdownChunkedOptions extends MarkdownTrimOptions {
  /** A list of `{ text, tokens, headings }` for embeddings instead of one string: `true` for 512 tokens with 64 of overlap. */
  chunk: true | mql.MarkdownChunkOptions
  /** Chunks leave out the table of contents, so `toc: true` is refused. */
  toc?: false
}

interface MarkdownDottedChunkOptions extends MarkdownTrimOptions {
  chunk?: boolean | mql.MarkdownChunkOptions
  /** Chunks leave out the table of contents, so `toc: true` is refused. */
  toc?: false
  /** `chunk.tokens` and `chunk.overlap` set one chunk option each, as the CLI flags do. */
  [key: DottedChunkKey]: unknown
}

type MarkdownOptions =
  | MarkdownWholeOptions
  | MarkdownChunkedOptions
  | MarkdownDottedChunkOptions

type ChunkKeySetting<O> = 'chunk' extends keyof O
  ? unknown extends O['chunk' & keyof O]
    ? 'unset'
    : O extends { chunk: false }
      ? 'off'
      : O extends { chunk: true | mql.MarkdownChunkOptions }
        ? 'on'
        : 'either'
  : 'unset'

type DottedChunkSetting<O> = false extends O['chunk' & keyof O]
  ? 'either'
  : {} extends Pick<O, ChunkPathOf<O>>
    ? O extends { chunk: true | mql.MarkdownChunkOptions }
      ? 'on'
      : 'either'
    : 'on'

type ChunkSetting<O> = O extends unknown
  ? [ChunkPathOf<O>] extends [never]
      ? ChunkKeySetting<O>
      : DottedChunkSetting<O>
  : never

type EffectiveChunkSetting<C, O> =
  | Exclude<ChunkSetting<O>, 'unset'>
  | ('unset' extends ChunkSetting<O> ? ChunkSetting<C> : never)

type MarkdownCallOptions<C> = ChunkSetting<C> extends 'on'
  ? MarkdownOptions & ({ chunk: false } | { toc?: false })
  : C extends { toc: true }
    ? MarkdownOptions & (MarkdownWholeOptions | { toc: false })
    : MarkdownOptions

type MarkdownValue<C, O> = {
  on: mql.MarkdownChunk[] | null
  off: string | null
  unset: string | null
  either: string | mql.MarkdownChunk[] | null
}[EffectiveChunkSetting<C, O>]

interface CollectionOptions extends Options {
  selector?: string
  selectorAll?: string | string[]
  attr?: string
  type?: string
}

interface PhonesOptions extends CollectionOptions {
  /** Two-letter code, or up to 5, to read numbers written without `+`. The first country that accepts a number wins. `country` replaces `type`. `null` turns off the country of the client. */
  country?: string | string[] | null
}

interface ScreenshotOptions extends Options {
  fullPage?: boolean
  type?: 'jpeg' | 'png' | 'webp'
  overlay?: Record<string, unknown>
  element?: string
  omitBackground?: boolean
  optimizeForSpeed?: boolean
  codeScheme?: string
  animated?: boolean
  palette?: boolean
}

interface PdfOptions extends Options {
  format?: string
  margin?: string | Record<string, string | number>
  scale?: number
  landscape?: boolean
  pageRanges?: string
  width?: string | number
  height?: string | number
  printBackground?: boolean
  displayHeaderFooter?: boolean
  headerTemplate?: string
  footerTemplate?: string
  preferCSSPageSize?: boolean
}

interface EmbedOptions extends Options {
  maxWidth?: number
  maxHeight?: number
}

interface LogoOptions extends Options {
  square?: boolean
}

interface BrandOptions extends Options, BrandGroups {}

interface SitemapOptions extends Options {
  /** Only the pages whose path matches, where `*` matches anything, such as `/shoes/*`. */
  include?: string | string[]
  /** Leaves out the pages whose path matches. It wins over `include`. */
  exclude?: string | string[]
  /** Also the pages of the subdomains. Off by default. */
  subdomains?: boolean
  /** The most pages in total, whatever the number of requests. Every page by default. */
  limit?: number
}

type CrawlDepth = 1 | 2 | 3 | 4 | 5

/** Every other option goes to the request made on each page, such as `data`, `screenshot` or `meta`. */
interface CrawlOptions extends Options {
  /** Only the pages whose path matches, where `*` matches anything, such as `/blog/*`. */
  include?: string | string[]
  /** Leaves out the pages whose path matches. It wins over `include`. */
  exclude?: string | string[]
  /** The most pages to request, from 1 to 10,000. Each one is a request. Required. */
  limit?: number
  /**
   * Follows the links of the pages, up to this many levels from the page at the
   * URL and the listed pages. It stays on the site and under the path of the
   * URL, and follows only what robots.txt, `include` and `exclude` allow.
   * Without it, only the listed pages are read. On a site with no sitemap, the
   * links of the URL are the first level, so use 2 or more.
   */
  depth?: CrawlDepth
  'crawl.depth'?: CrawlDepth
  crawl?: object & { depth?: CrawlDepth }
  /** The most pages in one answer, 1 to 10,000. Each answer costs a request. As many as fit in about 8 MB by default. */
  pageSize?: number
  /** `false` only reads a crawl that exists: it never starts one, nor pays for its pages. */
  start?: boolean
  /** The rules to read from each page, as in `extract`. */
  data?: ExtractRules
  /** `true` changes nothing: a crawl always runs in the background. */
  detach?: true | WebhookDetach
  /** The API refuses it in a crawl. */
  force?: never
  /** The API refuses it in a crawl. */
  embed?: never
  /** The API refuses it in a crawl. */
  stream?: never
  /** The API refuses it in a crawl. */
  sitemap?: never
}

type CrawlLimit =
  | { limit: number }
  | { 'crawl.limit': number }
  | { crawl: { limit: number } }

type CrawlCallOptions<C> = CrawlOptions &
  (C extends CrawlLimit ? unknown : CrawlLimit)

type NamedFields<Rules> = keyof {
  [Field in keyof Rules as string extends Field ? never : Field]: Field
}

type MetadataWithout<Fields> = {
  [Field in keyof Metadata as Field extends Fields ? never : Field]: Metadata[Field]
}

type CrawlData<O> = O extends { data: infer Rules }
  ? MetadataWithout<NamedFields<Rules>> & ExtractData<Rules>
  : Metadata

type KnownCrawlRules<O> = O extends { data: infer Rules }
  ? { data: KnownRulesKeys<Rules> }
  : unknown

interface LighthouseOptions extends Options {
  onlyCategories?: string[]
  onlyAudits?: string[]
  skipAudits?: string[]
  output?: string | string[]
}

/** Rich asset object (screenshot, pdf, logo, image rules, ...). */
interface Asset {
  url: string
  type?: string
  size?: number
  size_pretty?: string
  width?: number
  height?: number
  [key: string]: unknown
}

interface Metadata {
  title?: string | null
  description?: string | null
  url?: string | null
  author?: string | null
  lang?: string | null
  publisher?: string | null
  date?: string | null
  image?: Asset | null
  logo?: Asset | null
  brand?: Brand | null
  network?: mql.NetworkResponse[]
  [key: string]: unknown
}

/** Same shape as `?data=` / `microlink.extract` rules. */
interface ExtractRule {
  attr?: string | readonly string[] | ExtractRules
  evaluate?: string | (() => unknown)
  selector?: string | readonly string[]
  selectorAll?: string | readonly string[]
  type?: mql.RuleType
  chunk?: boolean | mql.MarkdownChunkOptions
  exclude?: string | readonly string[]
  images?: boolean
  links?: boolean
  toc?: boolean
}

interface ExtractRules {
  [field: string]: ExtractRule | readonly ExtractRule[]
}

type OptionName<TypeName> = keyof Extract<mql.RuleType, readonly [TypeName, unknown]>[1]

type KnownKeys<T, Name> = T extends readonly unknown[]
  ? T
  : { [K in keyof T]: K extends Name ? T[K] : never }

type DedupeRule = readonly ['image', { dedupe: true }]

type RefusedDedupe<R, InData> = InData extends true
  ? R extends
      | { evaluate: {} }
      | { attr: ExtractRules | 'markdown' | readonly ['markdown', ...unknown[]] }
    ? DedupeRule
    : 'selectorAll' extends keyof R ? never : DedupeRule
  : DedupeRule

type RefusedFunction<R, InData> = InData extends true
  ? R extends
      | { evaluate: {} }
      | { attr: ExtractRules | UntypedFormat | readonly [UntypedFormat, ...unknown[]] }
    ? mql.RuleFunction
    : never
  : mql.RuleFunction

type KnownTypeOptions<T, Refused> = T extends Refused
  ? never
  : T extends readonly [infer Name, infer O]
    ? readonly [Name, KnownKeys<O, OptionName<Name>>]
    : T

type IsAny<T> = 0 extends 1 & T ? true : false

type KnownType<R, T, InData> = IsAny<T> extends true
  ? T
  : [T] extends [RefusedFunction<R, InData>]
    ? never
    : KnownTypeOptions<T, RefusedDedupe<R, InData>>

type KnownAttr<Attr, InData> = Attr extends ExtractRules ? KnownRulesKeys<Attr, InData> : Attr

type KnownRuleKeys<R, InData> = R extends readonly unknown[]
  ? { [I in keyof R]: KnownRuleKeys<R[I], InData> }
  : {
      [K in keyof R]: K extends 'attr'
        ? KnownAttr<R[K], InData>
        : K extends 'type'
          ? KnownType<R, R[K], InData>
          : K extends 'chunk'
            ? KnownKeys<R[K], keyof mql.MarkdownChunkOptions>
            : K extends keyof ExtractRule
              ? R[K]
              : never
    }

/** A generic parameter skips the check for misspelled keys, so this one refuses them. */
type KnownRulesKeys<R, InData = true> = { [Field in keyof R]: KnownRuleKeys<R[Field], InData> }

type ItemOfType<T> = T extends 'price'
  ? mql.Price
  : T extends readonly ['enum', readonly (infer Value)[]]
    ? Value
    : T extends readonly ['range', unknown]
      ? number
      : T extends readonly ['pattern' | 'image', unknown]
        ? string
        : T extends (...args: never[]) => infer Result
          ? NonNullable<AsJson<Awaited<Result>>>
          : unknown

/** The function runs on the API, so its result arrives as JSON. */
type AsJson<Value> = Value extends { toJSON (): infer Json }
  ? FieldsAsJson<Json>
  : FieldsAsJson<Value>

type FieldsAsJson<Value> = Value extends readonly unknown[]
  ? { [Key in keyof Value]: ItemAsJson<Value[Key]> }
  : Value extends object
    ? { [Key in keyof Value as Value[Key] extends NotInJson ? never : Key]: AsJson<Value[Key]> }
    : Value

/** JSON leaves these out of an object, and writes `null` for them in a list. */
type NotInJson = undefined | symbol | ((...args: never[]) => unknown)

type ItemAsJson<Value> = Value extends NotInJson ? null : AsJson<Value>

type SettingOf<R, Name> = Name extends keyof R ? Exclude<R[Name], undefined> : never

type UntypedFormat = 'markdown' | 'json'

/** The API reads only the first name of a list to know the format. */
type FirstAttr<Attr> = Attr extends readonly unknown[] ? Attr[0] : Attr

/** What makes the API answer without checking the `type`. */
type UntypedSource<R> =
  | SettingOf<R, 'evaluate'>
  | Extract<SettingOf<R, 'attr'>, ExtractRules>
  | Extract<UntypedFormat, FirstAttr<SettingOf<R, 'attr'>>>

type OneOrList<R, Value> = [SettingOf<R, 'selectorAll'>] extends [never]
  ? Value
  : R extends { selectorAll: {} }
    ? Value[]
    : Value | Value[]

type TypedValue<R> = R extends { type: 'phone' | readonly ['phone', unknown] }
  ? string[] | null
  : R extends { type: infer T }
    ? unknown extends ItemOfType<T>
      ? unknown
      : OneOrList<R, ItemOfType<T>> | null
    : unknown

type RuleValue<R> = R extends readonly (infer Alternative)[]
  ? RuleValue<Alternative>
  : [UntypedSource<R>] extends [never]
    ? TypedValue<R>
    : unknown

/** `phone`, `price`, `enum`, `range`, `pattern`, `['image', { dedupe }]` and function rules say what they answer; every other field is `unknown`. */
type ExtractData<R> = Record<string, unknown> & {
  -readonly [Field in keyof R]: RuleValue<R[Field]>
}

interface Embed {
  html: string
  scripts?: unknown[]
  [key: string]: unknown
}

interface FunctionResult<T = unknown> {
  isFulfilled: boolean
  value: T
  profiling: Record<string, unknown>
  logging: Record<string, unknown>
}

type ClientDetachOf<C> = C extends unknown
  ? 'detach' extends keyof C ? C['detach'] : never
  : never

type DetachOf<C, O> = O extends unknown
  ? 'detach' extends keyof O ? O['detach'] : ClientDetachOf<C>
  : never

type CanQueue<D> = [Extract<D, object>] extends [never] ? false : true

type PendingBy<C> = CanQueue<DetachOf<C, {}>> extends true
  ? create.MicrolinkPendingResponse
  : never

type Answer<C, O, T> = Promise<
  CanQueue<DetachOf<C, O>> extends true ? T | undefined : T
>

/** `await` joins every part of the list, `for await` gives one item at a time. */
type PagedAnswer<Joined, Item, Failure> = Joined &
  AsyncIterable<Item> & {
    /** What could not be read so far. Read it after the loop: when it is not empty, items can be missing. */
    readonly errors: Failure[]
    /** The highest `total` so far, `0` before the first answer. Without `limit`, fewer items than this after the loop means that the list ended early. */
    readonly total: number
    /** Where the items come from so far, `undefined` before the first answer. */
    readonly source?: create.SitemapSource
  }

/** `await` waits for the crawl and gives every page, `for await` gives one page at a time once it ends. */
type CrawlAnswer<Joined, Page> = Joined &
  AsyncIterable<Page> & {
    /** The pages found, `null` until every page is listed. With `depth` it grows, and is final only once the crawl ends. */
    readonly total: number | null
    /** The pages that worked, as the last check said. */
    readonly completed: number
    /** The pages that failed, as the last check said. */
    readonly failed: number
    /** Why it ended before every page had a result, `null` when none is missing. Read it after the loop. */
    readonly stopped: create.CrawlStopped
    /** What could not be listed. Read it after the loop: when it is not empty, pages can be missing. */
    readonly errors: create.CrawlError[]
    /** Whether the site has, or may have, pages that are not in the crawl. Read it after the loop. */
    readonly truncated: boolean
    /** The pages that robots.txt refused, which `total` does not count. Read it after the loop. */
    readonly disallowed: number
    /** When the crawl ended, as an ISO date. `null` before that, or when the site has no page. */
    readonly endedAt: string | null
    /**
     * Until when the pages can be read, as an ISO date: the `ttl` of the call that
     * started the crawl, counted from `endedAt`, or 24 hours without one, and never
     * later than 30 days and 1 hour after the crawl started. Reading them does not
     * move it. `null` before the crawl ends, or when the site has no page.
     */
    readonly expiresAt: string | null
  }

type RequestOptions = Options | (FunctionOptions & { function: string })

type BinaryOptions = RequestOptions & ({ embed: string } | { stream: string })

type JsonOptions = RequestOptions & { embed?: never; stream?: never }

interface MicrolinkClient<C extends Options | undefined = {}> {
  request (
    url: string,
    options: BinaryOptions
  ): Promise<create.MicrolinkHTTPResponse<ArrayBuffer>>
  request<T = Record<string, unknown>> (
    url: string,
    options: JsonOptions & { detach: WebhookDetach }
  ): Promise<create.MicrolinkResponse<T> | create.MicrolinkPendingResponse>
  request<T = Record<string, unknown>> (
    url: string,
    options: JsonOptions & { detach: boolean }
  ): Promise<create.MicrolinkResponse<T>>
  request<T = Record<string, unknown>> (
    url: string,
    options?: JsonOptions & { detach?: boolean }
  ): Promise<create.MicrolinkResponse<T> | PendingBy<C>>
  request<T = Record<string, unknown>> (
    url: string,
    options: JsonOptions
  ): Promise<create.MicrolinkResponse<T> | create.MicrolinkPendingResponse>
  apiUrl (url: string, options?: RequestOptions): string
  metadata<O extends Options = {}> (url: string, options?: O): Answer<C, O, Metadata>
  logo<O extends LogoOptions = {}> (url: string, options?: O): Answer<C, O, Asset | null>
  markdown (url: string): Answer<C, {}, MarkdownValue<C, {}>>
  markdown<O extends MarkdownCallOptions<C> | undefined> (url: string, options: O): Answer<C, O, MarkdownValue<C, O>>
  html<O extends ContentOptions = {}> (url: string, options?: O): Answer<C, O, string | null>
  text<O extends ContentOptions = {}> (url: string, options?: O): Answer<C, O, string | null>
  video<O extends Options = {}> (url: string, options?: O): Answer<C, O, Asset | null>
  audio<O extends Options = {}> (url: string, options?: O): Answer<C, O, Asset | null>
  emails<O extends Options = {}> (url: string, options?: O): Answer<C, O, string[]>
  /** The phone numbers of the page in international format, such as `+14155552671`. */
  phones<O extends PhonesOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  links<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  images<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  videos<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  audios<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  extract<O extends Options = {}, const R extends ExtractRules = ExtractRules> (
    url: string,
    rules: R & KnownRulesKeys<R>,
    options?: O
  ): Answer<C, O, ExtractData<R>>
  screenshot<O extends ScreenshotOptions = {}> (url: string, options?: O): Answer<C, O, Asset>
  pdf<O extends PdfOptions = {}> (url: string, options?: O): Answer<C, O, Asset>
  brand<O extends BrandOptions = {}> (url: string, options?: O): Answer<C, O, Brand | null>
  embed<O extends EmbedOptions = {}> (url: string, options?: O): Answer<C, O, Embed>
  /** The `xhr` and `fetch` responses of the page that match a URL pattern, `[]` when none does. Needs an API key. */
  network<O extends Options = {}> (
    url: string,
    patterns: string | string[],
    options?: O
  ): Answer<C, O, mql.NetworkResponse[]>
  /**
   * Every page of a site, from its sitemaps, or only the links of the page when
   * none could be read, which `source` says. `await` gives the whole list, and
   * `for await` one page at a time, with a request for each 50,000 pages. Nothing
   * is requested before one of the two.
   */
  sitemap<O extends SitemapOptions = {}> (
    url: string,
    options?: O
  ): PagedAnswer<
    Answer<C, O, create.SitemapResult>,
    create.SitemapPage,
    create.SitemapError
  >
  /**
   * The same request on up to `limit` pages of a site. Nothing is requested
   * before you `await` it or loop over it. It costs one request per page, and one
   * per check while it waits.
   */
  crawl (
    url: C extends CrawlLimit ? string : never
  ): CrawlAnswer<Answer<C, {}, create.CrawlResult>, create.CrawlPage>
  crawl<const O extends CrawlCallOptions<C>> (
    url: string,
    options: O & KnownCrawlRules<O>
  ): CrawlAnswer<
    Answer<C, O, create.CrawlResult<CrawlData<O>>>,
    create.CrawlPage<CrawlData<O>>
  >
  technologies<O extends Options = {}> (url: string, options?: O): Answer<C, O, unknown[]>
  lighthouse<O extends LighthouseOptions = {}> (
    url: string,
    options?: O
  ): Answer<C, O, Record<string, unknown>>
  search: createGoogleClient.Client<
    Extract<ClientDetachOf<C>, boolean | WebhookDetach | undefined>
  >
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: FunctionOptions & { detach: WebhookDetach }
  ): Promise<FunctionResult<T> | undefined>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: FunctionOptions & { detach: boolean }
  ): Promise<FunctionResult<T>>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options?: FunctionOptions & { detach?: boolean }
  ): Answer<C, {}, FunctionResult<T>>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: FunctionOptions
  ): Promise<FunctionResult<T> | undefined>
}

type ClientOptions = Options & {
  /** Chunk every `markdown()` call, unless a call sets `chunk: false`. */
  chunk?: boolean | mql.MarkdownChunkOptions
  /** `false` skips the table of contents on every `markdown()` call. */
  toc?: boolean
}

type ClientTocOptions<C> = ChunkSetting<C> extends 'on' ? { toc?: false } : unknown

declare function create (): MicrolinkClient<{}>
declare function create<C extends ClientOptions | undefined> (options: C & ClientTocOptions<C>): MicrolinkClient<C>

declare namespace create {
  type Client<C extends Options | undefined = {}> = MicrolinkClient<C>
  /** What a call gives: `undefined` too when `detach` can queue it. */
  type ClientAnswer<C, O, T> = Answer<C, O, T>
  type MarkdownChunk = mql.MarkdownChunk
  type MarkdownChunkOptions = mql.MarkdownChunkOptions
  type NetworkResponse = mql.NetworkResponse
  type Price = mql.Price
  type SitemapPage = mql.SitemapPage
  type SitemapError = mql.SitemapError
  type SitemapSource = mql.SitemapSource

  interface SitemapResult {
    /**
     * `links` when a request could read no sitemap: its pages are only the links
     * of the page sent, so the site can have more. An answer cached before the
     * API had this field does not have it.
     */
    source?: SitemapSource
    pages: SitemapPage[]
    /** Every page that matches the filters, also the ones `limit` leaves out. */
    total: number
    /** What could not be read, sitemap by sitemap or as a count: those pages are missing. */
    errors: SitemapError[]
  }

  /** `data` is what the same request on that page alone gives, `null` when it failed. */
  type CrawlPage<Data = Metadata> = {
    url: string
    /** `null` when the page gave none. */
    statusCode: number | null
  } & (
    | { data: Data; error: null }
    | { data: null; error: { code: string; message: string } }
  )

  /** A part of the site that could not be listed. */
  interface CrawlError {
    url: string
    code: string
    message: string
  }

  /**
   * Why a crawl ended before every page had a result.
   *
   * - `'quota'`: the quota of the account ran out. The pages after that are not in `pages`.
   * - `'time'`: it reached 24 hours. The pages without a result are in `pages`, failed with `ECRAWLFAILED`.
   * - `'error'`: it could not go on. The same as with `'time'`.
   */
  type CrawlStopped = 'quota' | 'time' | 'error' | null

  interface CrawlResult<Data = Metadata> {
    pages: CrawlPage<Data>[]
    /** The pages found, up to `limit`. */
    total: number
    completed: number
    failed: number
    stopped: CrawlStopped
    /** What could not be listed: those pages are missing. */
    errors: CrawlError[]
    /**
     * Whether the site has, or may have, pages that are not in the crawl: over
     * `limit`, in a part that `errors` names, or because no sitemap could be read
     * and only the links of the URL are in it. With `depth`, that last case does
     * not count, and it is also `true` when a limit of the API left a link out,
     * the links of a page were lost, or the crawl stopped before it followed
     * them. It is never `true` because of `depth`.
     */
    truncated: boolean
    /** The pages that robots.txt refused. `total` does not count them. */
    disallowed: number
    /** When the crawl ended, as an ISO date. `null` when the site has no page. */
    endedAt: string | null
    /**
     * Until when the pages can be read, as an ISO date: the `ttl` of the call that
     * started the crawl, counted from `endedAt`, or 24 hours without one, and never
     * later than 30 days and 1 hour after the crawl started. Reading them does not
     * move it. `null` when the site has no page.
     */
    expiresAt: string | null
  }

  type HTTPResponse = PuppeteerHTTPResponse
  type Page = PuppeteerPage

  type FunctionArgs = {
    page: Page & {
      metadata(): Promise<Metadata>
      extract<const R extends ExtractRules>(rules: R & KnownRulesKeys<R, false>): Promise<ExtractData<R>>
    }
    response: HTTPResponse
    headers: Record<string, string>
    url: string
    [key: string]: any
  }

  type FunctionInput = (args: FunctionArgs) => any

  class MicrolinkError extends Error {
    status?: string
    code?: string
    statusCode?: number
    description?: string
    url?: string
    headers?: Record<string, string>
    more?: string
    constructor (props: Record<string, unknown>)
  }

  interface MicrolinkHTTPResponse<Body = unknown> {
    url: string
    statusCode: number
    headers: Headers
    body: Body
  }

  interface MicrolinkResponse<T = Record<string, unknown>> {
    status: 'success' | 'fail' | 'error'
    data: T
    statusCode?: number
    redirects?: Array<{ statusCode: number; url: string }>
    headers?: Record<string, string>
    /** Why a `type` function failed, by query parameter, such as `data.price.type`. */
    warnings?: Record<string, string>
    response: MicrolinkHTTPResponse<Omit<MicrolinkResponse<T>, 'response'>>
  }

  /** The `202` answer of a request queued with `detach: { webhook }`. */
  interface MicrolinkPendingResponse {
    status: 'pending'
    response: MicrolinkHTTPResponse<{ status: 'pending' }>
  }
}

export = create
