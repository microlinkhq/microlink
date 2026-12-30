type WaitUntilEvent =
  | 'auto'
  | 'load'
  | 'domcontentloaded'
  | 'networkidle0'
  | 'networkidle2'

type PixelUnit = string | number

type WebhookDetach = { webhook: string }

type ScreenshotOverlay = {
  background?: string
  browser?: 'dark' | 'light'
}

type PdfMargin = {
  bottom?: string | number
  left?: string | number
  right?: string | number
  top?: string | number
}

type PdfOptions = {
  displayHeaderFooter?: boolean
  footerTemplate?: string
  format?: string
  headerTemplate?: string
  height?: PixelUnit
  landscape?: string
  margin?: string | PdfMargin
  pageRanges?: string
  preferCSSPageSize?: boolean
  scale?: number
  width?: PixelUnit
}

type ScreenshotOptions = {
  animated?: boolean
  codeScheme?: string
  element?: string
  fullPage?: boolean
  omitBackground?: boolean
  optimizeForSpeed?: boolean
  overlay?: ScreenshotOverlay
  palette?: boolean
  quality?: number
  type?: 'jpeg' | 'png' | 'webp'
}

type MetaOptions = {
  author?: boolean
  date?: boolean
  description?: boolean
  image?: boolean
  lang?: boolean
  logo?: boolean | { square: boolean }
  publisher?: boolean
  title?: boolean
  url?: boolean
}

type MqlClientOptions = {
  apiKey?: string
  endpoint?: string
  retry?: number
}

type MqlQuery = {
  [field: string]: Rule
}

type NestedQuery = {
  [field: string]: PlainRule
}

type ChunkSizes = {
  /** The most tokens a chunk can have, from 256 to 8192. Defaults to 512. */
  tokens?: number
  /** Tokens repeated from the end of a chunk at the start of the next, from 0 to 1024 and at most half of `tokens`. Defaults to 64. */
  overlap?: number
}

/** The query string drops an empty object, so `{}` would not chunk: use `chunk: true` for the defaults. */
type ChunkOptions = ChunkSizes & ({ tokens: number } | { overlap: number })

type Chunk = {
  /** A piece of the Markdown. */
  text: string
  /** The `o200k_base` token count of `text`. */
  tokens: number
  /** The headings the chunk sits under, from the top level down. */
  headings: string[]
}

type MarkdownTrimOptions = {
  /** CSS selector(s), up to 50, removed before conversion. */
  exclude?: string | string[]
  /** `false` removes images. */
  images?: boolean
  /** `false` keeps each link's text and drops its URL. */
  links?: boolean
}

type MarkdownWholeOptions = {
  /** `false` keeps the Markdown as one string. */
  chunk?: false
  /** `false` skips the table of contents. */
  toc?: boolean
}

type MarkdownChunkedOptions = {
  /** Answers a list of `{ text, tokens, headings }` for embeddings instead of one string. */
  chunk: true | ChunkOptions
  /** Chunks leave out the table of contents, so `toc: true` is refused. */
  toc?: false
}

type MarkdownRuleOptions = MarkdownTrimOptions & (MarkdownWholeOptions | MarkdownChunkedOptions)

type MarkdownOptionName = keyof MarkdownTrimOptions | 'chunk' | 'toc'

type NoMarkdownOptions = { [K in MarkdownOptionName]?: never }

type PhoneOptions = {
  /** Two-letter code, or up to 5, to read numbers written without `+`. The first country that accepts a number wins. */
  country?: string | readonly string[]
}

type ImageOptions = {
  /** `true` keeps only the largest copy of each image. It needs an API key and `selectorAll`. */
  dedupe?: boolean
}

type RangeOptions =
  | { min: number; max?: number }
  | { min?: number; max: number }

type PlainRuleType =
  | 'audio'
  | 'author'
  | 'auto'
  | 'boolean'
  | 'date'
  | 'description'
  | 'email'
  | 'image'
  | 'ip'
  | 'lang'
  | 'logo'
  | 'number'
  | 'object'
  | 'phone'
  | 'price'
  | 'publisher'
  | 'regexp'
  | 'string'
  | 'title'
  | 'url'
  | 'video'

type CheckedRuleType =
  | readonly ['image', ImageOptions]
  | readonly ['phone', PhoneOptions]
  | readonly ['enum', readonly string[]]
  | readonly ['range', RangeOptions]
  | readonly ['pattern', string]

type MqlRuleBase = {
  selector?: string | string[]
  selectorAll?: string | string[]
  type?: mql.RuleType
}

type MarkdownRule = MqlRuleBase &
  MarkdownRuleOptions & {
    attr: 'markdown' | ['markdown', ...string[]]
    evaluate?: never
  }

type PlainRule = MqlRuleBase &
  NoMarkdownOptions & {
    attr?: string | string[] | NestedQuery
    evaluate?: string
  }

type Rule = MarkdownRule | PlainRule

type IframeInfo = {
  html: string
  scripts: Record<string, unknown>
}

type MediaInfo = {
  alternative_color?: string
  background_color?: string
  color?: string
  duration_pretty?: string
  duration?: number
  height?: number
  palette?: string[]
  size_pretty?: string
  size?: number
  type?: string
  url: string
  width?: number
}

type MqlFunctionResult = {
  isFulfilled: boolean
  isRejected: boolean
  value: any
}

type MqlStatus = 'success' | 'fail' | 'error'

type HTTPResponse = {
  url: string
  statusCode: number
  headers: Headers
}

type HTTPResponseWithBody = HTTPResponse & { body: mql.MqlPayload }

type MqlErrorGeneratedProps = {
  description: string
  name: string
}

type EmptyBodyOpts = mql.MqlOptions & (
  | { stream: ''; embed?: '' }
  | { embed: ''; stream?: '' }
)

type RawBodyOpts = mql.MqlOptions & ({ stream: string } | { embed: string })

interface MqlClient {
  (url: string, opts: EmptyBodyOpts, gotOpts?: object): Promise<mql.MqlResponse>
  (url: string, opts: RawBodyOpts, gotOpts?: object): Promise<mql.HTTPResponseRaw>
  (url: string, opts?: mql.MqlOptions, gotOpts?: object): Promise<mql.MqlResponse>
}

interface DetachedClient {
  (url: string, opts: EmptyBodyOpts, gotOpts?: object): Promise<mql.MqlResponse>
  (url: string, opts: RawBodyOpts, gotOpts?: object): Promise<mql.HTTPResponseRaw>
  (
    url: string,
    opts: mql.MqlOptions & { detach: WebhookDetach },
    gotOpts?: object
  ): Promise<mql.MqlResponse | mql.MqlPendingResponse>
  (
    url: string,
    opts?: mql.MqlOptions & { detach?: boolean },
    gotOpts?: object
  ): Promise<mql.MqlResponse>
  (
    url: string,
    opts: mql.MqlOptions,
    gotOpts?: object
  ): Promise<mql.MqlResponse | mql.MqlPendingResponse>
}

declare function mql(
  url: string,
  opts: EmptyBodyOpts,
  gotOpts?: object
): Promise<mql.MqlResponse>
declare function mql(
  url: string,
  opts: RawBodyOpts,
  gotOpts?: object
): Promise<mql.HTTPResponseRaw>
declare function mql(
  url: string,
  opts: mql.MqlOptions & { detach: true | WebhookDetach },
  gotOpts?: object
): Promise<mql.MqlResponse | mql.MqlPendingResponse>
declare function mql(
  url: string,
  opts?: mql.MqlOptions,
  gotOpts?: object
): Promise<mql.MqlResponse>

declare namespace mql {
  type BrandGroup = 'logo' | 'colors' | 'typography' | 'layout' | 'components'

  /** `false` skips a group; every group not set to `false` is extracted. */
  type BrandGroups = { [G in BrandGroup]?: boolean }

  interface BrandAsset {
    url: string
    type: string | null
    width: number
    height: number
  }

  interface BrandLogo {
    icon: BrandAsset | null
    wordmark: BrandAsset | null
    dark: BrandAsset | null
  }

  interface BrandSwatch {
    hex: string
    usage: number
  }

  interface BrandColors {
    primary: string | null
    accent: string | null
    background: string | null
    surface: string | null
    inverse: string | null
    text: string | null
    textMuted: string | null
    border: string | null
    palette: BrandSwatch[]
    variables: Record<string, string>
  }

  interface BrandFontFile {
    url: string
    format: string | null
    weight: string
    style: string
  }

  interface BrandFont {
    family: string
    role: 'sans' | 'serif' | 'mono' | 'display'
    fallbacks: string[]
    variable: boolean
    weights: number[]
    source: 'google' | 'adobe' | 'self-hosted' | 'system'
    files: BrandFontFile[]
  }

  interface BrandTextStyle {
    font: string
    size: number
    weight: number
    lineHeight: number
    letterSpacing: number
  }

  type BrandTextRole =
    | 'display'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'h4'
    | 'lead'
    | 'body'
    | 'small'
    | 'code'

  interface BrandTypography {
    fonts: BrandFont[]
    scale: Record<BrandTextRole, BrandTextStyle | null>
  }

  interface BrandLayout {
    spacing: { base: number | null; scale: number[] } | null
    radius: { scale: number[]; full: boolean } | null
    shadows: string[]
    maxWidth: number | null
    breakpoints: number[]
    motion: { durations: number[]; easings: string[] } | null
  }

  /** Only the properties that change in that state. */
  interface BrandState {
    background?: string | null
    color?: string | null
    borderColor?: string | null
    decoration?: string
    outline?: string | null
    shadow?: string | null
  }

  interface BrandInteractive {
    hover?: BrandState
    focus?: BrandState
  }

  interface BrandButton extends BrandInteractive {
    background: string | null
    color: string | null
    radius: number
    padding: number[]
    size: number
    weight: number
    border: string | null
  }

  interface BrandLink extends BrandInteractive {
    color: string | null
    decoration: string
  }

  interface BrandInput extends BrandInteractive {
    background: string | null
    color: string | null
    radius: number
    padding: number[]
    size: number
    border: string | null
  }

  interface BrandCard {
    background: string | null
    radius: number
    padding: number[]
    border: string | null
    shadow: string | null
  }

  interface BrandNav {
    height: number
    background: string | null
    sticky: boolean
  }

  interface BrandComponents {
    button: { primary: BrandButton; secondary: BrandButton | null } | null
    link: BrandLink | null
    input: BrandInput | null
    card: BrandCard | null
    nav: BrandNav | null
  }

  /** The design of a page. A group turned off with `false` is absent. */
  interface Brand {
    colorScheme?: 'light' | 'dark'
    logo?: BrandLogo
    colors?: BrandColors
    typography?: BrandTypography
    layout?: BrandLayout
    components?: BrandComponents
  }

  /** One `xhr` or `fetch` response of the page. */
  interface NetworkResponse {
    url: string
    status: number
    headers: Record<string, string>
    /** Parsed when it is JSON, text otherwise, `null` when `error` says why it is missing. */
    body: unknown
    error?: string
  }

  /** `true` uses every default. */
  interface SitemapOptions {
    /** Only the pages whose path matches, where `*` matches anything, such as `/shoes/*`. */
    include?: string | string[]
    /** Leaves out the pages whose path matches. It wins over `include`. */
    exclude?: string | string[]
    /** Also the pages of the subdomains. Off by default. */
    subdomains?: boolean
    /** The most pages in the answer, up to 50,000. 10,000 by default. */
    limit?: number
    /** The `cursor` of the answer before, with the same filters. */
    cursor?: string
  }

  interface SitemapPage {
    url: string
    /** As the sitemap writes it, `null` when it has none. */
    lastmod: string | null
  }

  /** A sitemap that could not be read, or a count of the ones left out. */
  interface SitemapError {
    url: string
    /** Ends in `TIMEOUT`, such as `ETIMEOUT`, when the request ran out of time, so it did not read or count everything. */
    code: string
    message: string
  }

  /**
   * Where the pages come from. `links` means that no sitemap could be read, so
   * they are only the links of the page sent, and the site can have more.
   */
  type SitemapSource = 'sitemap' | 'links'

  interface Sitemap {
    /** An answer cached before the API had this field does not have it. */
    source?: SitemapSource
    /** Every page that matches the filters, not only the ones in this answer. */
    total: number
    pages: SitemapPage[]
    /**
     * Asks for the pages after these, `null` when there are no more. It can pass
     * over pages when the `code` of an error ends in `TIMEOUT`: repeat the call
     * with `force` first.
     *
     * When `total` is under half of the highest one of the calls before, the
     * site blocked or failed this call: repeat it with `force` too, even when
     * this is `null`.
     */
    cursor: string | null
    errors: SitemapError[]
  }

  type ColorScheme = 'dark' | 'light' | 'no-preference'

  type MicrolinkApiOptions = {
    adblock?: boolean
    animations?: boolean
    audio?: boolean
    brand?: boolean | BrandGroups
    cacheKey?: string
    click?: string | string[]
    colorScheme?: ColorScheme
    data?: MqlQuery
    /**
     * `{ webhook }` posts the outcome to that https URL, signed with the API
     * key, instead of waiting for it.
     */
    detach?: boolean | WebhookDetach
    device?: string
    embed?: string
    filename?: string
    filter?: string
    force?: boolean
    function?: string
    headers?: Record<string, string>
    iframe?: boolean | { maxWidth?: number; maxHeight?: number }
    insights?: boolean | { lighthouse?: boolean | object; technologies?: boolean }
    javascript?: boolean
    mediaType?: string
    meta?: boolean | MetaOptions
    modules?: string | string[]
    /**
     * 1 to 10 full URL patterns, where `*` matches anything. Answers the `xhr`
     * and `fetch` responses that match, and needs an API key.
     */
    network?: string | string[]
    palette?: boolean
    pdf?: boolean | PdfOptions
    ping?: boolean | object
    prerender?: boolean | 'auto'
    proxy?: string | { url: string } | { location: string }
    retry?: number
    screenshot?: boolean | ScreenshotOptions
    scripts?: string | string[]
    scroll?: string
    /** Lists the pages of the site. */
    sitemap?: true | SitemapOptions
    staleTtl?: string | number
    stream?: string
    styles?: string | string[]
    timeout?: string | number
    ttl?: string | number
    video?: boolean
    viewport?: object
    waitForSelector?: string
    waitForTimeout?: string | number
    waitUntil?: WaitUntilEvent | WaitUntilEvent[]
  }

  type MqlResponseData = {
    audio?: MediaInfo | null
    author?: string | null
    brand?: Brand | null
    date?: string | null
    description?: string | null
    function?: MqlFunctionResult
    iframe?: IframeInfo | null
    image?: MediaInfo | null
    lang?: string | null
    logo?: MediaInfo | null
    network?: NetworkResponse[]
    publisher?: string | null
    screenshot?: MediaInfo | null
    sitemap?: Sitemap
    title?: string | null
    url?: string
    video?: MediaInfo | null
  }

  type MqlPayload = {
    status: MqlStatus
    data: MqlResponseData
    statusCode?: number
    redirects: { statusCode: number; url: string }[]
    headers: { [key: string]: string }
    /** Why a `type` function failed, by query parameter, such as `data.price.type`. */
    warnings?: { [parameter: string]: string }
  }

  type HTTPResponseRaw = HTTPResponse & { body: ArrayBuffer }

  type MqlResponse = MqlPayload & { response: HTTPResponseWithBody }

  type MqlPendingResponse = {
    status: 'pending'
    response: HTTPResponse
  }

  type MqlOptions = MqlClientOptions & MicrolinkApiOptions

  type MqlErrorProps = {
    code: string
    status: MqlStatus
    message: string
    cause?: Error
    data?: MqlResponseData
    headers?: { [key: string]: string }
    more?: string
    statusCode?: number
    url?: string
  }

  type MqlError = MqlErrorProps & MqlErrorGeneratedProps
  type MqlRule = Rule

  /** The value of a `type: 'price'` rule. */
  interface Price {
    amount: number
    /** ISO 4217 code, `null` when several currencies share the symbol, such as `$`. */
    currency: string | null
    /** As the page writes it, `null` when it writes only the code. */
    symbol: string | null
  }

  /**
   * Gets the text of the value and returns the final one, or `null` to reject it. Needs an API key.
   * It is sent as text, so it cannot use variables from outside. `prototype` refuses `Number`, `Date` and the like.
   */
  type RuleFunction = ((value: string) => unknown) & { prototype?: never }

  /** A type name, `[type, options]` for the types that take options, or your own function. */
  type RuleType = PlainRuleType | CheckedRuleType | RuleFunction
  type MarkdownOptions = MarkdownRuleOptions
  type MarkdownChunk = Chunk
  type MarkdownChunkOptions = ChunkOptions

  class MicrolinkError extends Error {
    constructor(props: MqlErrorProps)
    readonly code: string
    readonly status: MqlStatus
    readonly message: string
    readonly description: string
    readonly name: string
    readonly data?: MqlResponseData
    readonly headers?: { [key: string]: string }
    readonly more?: string
    readonly statusCode?: number
    readonly url?: string
  }

  const version: string

  const arrayBuffer: (
    url: string,
    opts?: MqlOptions,
    gotOpts?: object
  ) => Promise<HTTPResponseRaw>

  const buffer: typeof arrayBuffer

  const detached: DetachedClient

  function extend(gotOpts?: object): MqlClient

  function getApiUrl(
    url: string,
    opts?: MqlOptions,
    gotOpts?: object
  ): [
    apiUrl: string,
    fetchOpts: {
      responseType: string
      headers: Record<string, string>
      [key: string]: unknown
    }
  ]

  function fetchFromApi(
    apiUrl: string,
    opts: { responseType: 'arrayBuffer'; [key: string]: unknown }
  ): Promise<HTTPResponseRaw>
  function fetchFromApi(
    apiUrl: string,
    opts: { responseType: 'json'; [key: string]: unknown }
  ): Promise<MqlResponse>
  function fetchFromApi(
    apiUrl: string,
    opts: { responseType: string; [key: string]: unknown }
  ): Promise<MqlResponse | HTTPResponseRaw>

  function mapRules(rules?: MqlQuery): Record<string, string> | undefined

  function stream(input: RequestInfo, init?: RequestInit): Promise<ReadableStream | null>
}

export = mql
