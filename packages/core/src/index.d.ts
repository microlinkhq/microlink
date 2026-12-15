// @ts-ignore puppeteer-core is an optional peer dependency: without it, Page and HTTPResponse are any
import type { HTTPResponse as PuppeteerHTTPResponse, Page as PuppeteerPage } from 'puppeteer-core' with { 'resolution-mode': 'import' }
import createGoogleClient = require('@microlink/google')
import mql = require('@microlink/mql')

type GoogleClient = ReturnType<typeof createGoogleClient>

type WebhookDetach = { webhook: string }

type BrandGroup = 'logo' | 'colors' | 'typography' | 'layout' | 'components'

/** `false` skips a group; every group not set to `false` is extracted. */
type BrandGroups = { [G in BrandGroup]?: boolean }

/**
 * Transport & top-level API query params. Unknown keys fall through
 * to the API query string, so an index signature is provided.
 */
interface Options {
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
  colorScheme: 'light' | 'dark'
  logo?: BrandLogo
  colors?: BrandColors
  typography?: BrandTypography
  layout?: BrandLayout
  components?: BrandComponents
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
  [key: string]: unknown
}

/** Same shape as `?data=` / `microlink.extract` rules. */
interface ExtractRule {
  attr?: string | string[] | ExtractRules
  evaluate?: string | (() => unknown)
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

interface ExtractRules {
  [field: string]: ExtractRule | ExtractRule[]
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

type BinaryOptions = Options & ({ embed: string } | { stream: string })

type JsonOptions = Options & { embed?: never; stream?: never }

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
  apiUrl (url: string, options?: Options): string
  metadata<O extends Options = {}> (url: string, options?: O): Answer<C, O, Metadata>
  logo<O extends LogoOptions = {}> (url: string, options?: O): Answer<C, O, Asset | null>
  markdown (url: string): Answer<C, {}, MarkdownValue<C, {}>>
  markdown<O extends MarkdownCallOptions<C> | undefined> (url: string, options: O): Answer<C, O, MarkdownValue<C, O>>
  html<O extends ContentOptions = {}> (url: string, options?: O): Answer<C, O, string | null>
  text<O extends ContentOptions = {}> (url: string, options?: O): Answer<C, O, string | null>
  video<O extends Options = {}> (url: string, options?: O): Answer<C, O, Asset | null>
  audio<O extends Options = {}> (url: string, options?: O): Answer<C, O, Asset | null>
  emails<O extends Options = {}> (url: string, options?: O): Answer<C, O, string[]>
  links<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  images<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  videos<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  audios<O extends CollectionOptions = {}> (url: string, options?: O): Answer<C, O, string[]>
  extract<O extends Options = {}> (
    url: string,
    rules: ExtractRules,
    options?: O
  ): Answer<C, O, Record<string, unknown>>
  screenshot<O extends ScreenshotOptions = {}> (url: string, options?: O): Answer<C, O, Asset>
  pdf<O extends PdfOptions = {}> (url: string, options?: O): Answer<C, O, Asset>
  brand<O extends BrandOptions = {}> (url: string, options?: O): Answer<C, O, Brand | null>
  embed<O extends EmbedOptions = {}> (url: string, options?: O): Answer<C, O, Embed>
  technologies<O extends Options = {}> (url: string, options?: O): Answer<C, O, unknown[]>
  lighthouse<O extends LighthouseOptions = {}> (
    url: string,
    options?: O
  ): Answer<C, O, Record<string, unknown>>
  search: GoogleClient
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: Options & { detach: WebhookDetach }
  ): Promise<FunctionResult<T> | undefined>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: Options & { detach: boolean }
  ): Promise<FunctionResult<T>>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options?: Options & { detach?: boolean }
  ): Answer<C, {}, FunctionResult<T>>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: Options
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
  type MarkdownChunk = mql.MarkdownChunk
  type MarkdownChunkOptions = mql.MarkdownChunkOptions
  type HTTPResponse = PuppeteerHTTPResponse
  type Page = PuppeteerPage

  type FunctionArgs = {
    page: Page & {
      metadata(): Promise<Metadata>
      extract(rules: ExtractRules): Promise<Record<string, unknown>>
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
    response: MicrolinkHTTPResponse<Omit<MicrolinkResponse<T>, 'response'>>
  }

  /** The `202` answer of a request queued with `detach: { webhook }`. */
  interface MicrolinkPendingResponse {
    status: 'pending'
    response: MicrolinkHTTPResponse<{ status: 'pending' }>
  }
}

export = create
