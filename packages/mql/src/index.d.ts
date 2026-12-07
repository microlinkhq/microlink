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

type MqlRuleBase = {
  selector?: string | string[]
  selectorAll?: string | string[]
  type?:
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
    | 'publisher'
    | 'regexp'
    | 'string'
    | 'title'
    | 'url'
    | 'video'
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
  type ColorScheme = 'dark' | 'light' | 'no-preference'

  type MicrolinkApiOptions = {
    adblock?: boolean
    animations?: boolean
    audio?: boolean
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
    palette?: boolean
    pdf?: boolean | PdfOptions
    ping?: boolean | object
    prerender?: boolean | 'auto'
    proxy?: string | { url: string } | { location: string }
    retry?: number
    screenshot?: boolean | ScreenshotOptions
    scripts?: string | string[]
    scroll?: string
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
    date?: string | null
    description?: string | null
    function?: MqlFunctionResult
    iframe?: IframeInfo | null
    image?: MediaInfo | null
    lang?: string | null
    logo?: MediaInfo | null
    publisher?: string | null
    screenshot?: MediaInfo | null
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
