// @ts-ignore puppeteer-core is an optional peer dependency: without it, Page and HTTPResponse are any
import type { HTTPResponse as PuppeteerHTTPResponse, Page as PuppeteerPage } from 'puppeteer-core' with { 'resolution-mode': 'import' }
import createGoogleClient = require('@microlink/google')

type GoogleClient = ReturnType<typeof createGoogleClient>

/**
 * Transport & top-level API query params. Unknown keys fall through
 * to the API query string, so an index signature is provided.
 */
interface Options {
  apiKey?: string
  endpoint?: string
  headers?: Record<string, string>
  signal?: AbortSignal
  adblock?: boolean
  animations?: boolean
  audio?: boolean
  cacheKey?: string
  click?: string | string[]
  colorScheme?: 'light' | 'dark' | 'no-preference'
  detach?: boolean | { webhook: string }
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

interface MarkdownOptions extends ContentOptions {
  /** CSS selector(s), up to 50, of elements to remove before conversion. */
  exclude?: string | string[]
  /** `false` skips the table of contents. */
  toc?: boolean
  /** `false` removes images. */
  images?: boolean
  /** `false` keeps each link's text and drops its URL. */
  links?: boolean
}

interface CollectionOptions extends Options {
  selector?: string
  selectorAll?: string | string[]
  attr?: string
  type?: string
}

interface ScreenshotOptions extends Options {
  fullPage?: boolean
  type?: 'jpeg' | 'png'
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

type WebhookDetach = { webhook: string }

type Answer<O, T> = Promise<
  'detach' extends keyof O ? (WebhookDetach extends O['detach'] ? T | undefined : T) : T
>

type BinaryOptions = Options & ({ embed: string } | { stream: string })

type JsonOptions = Options & { embed?: never; stream?: never }

interface MicrolinkClient {
  request (
    url: string,
    options: BinaryOptions
  ): Promise<create.MicrolinkHTTPResponse<ArrayBuffer>>
  request<T = Record<string, unknown>> (
    url: string,
    options?: JsonOptions
  ): Promise<create.MicrolinkResponse<T>>
  apiUrl (url: string, options?: Options): string
  metadata<O extends Options = {}> (url: string, options?: O): Answer<O, Metadata>
  logo<O extends LogoOptions = {}> (url: string, options?: O): Answer<O, Asset | null>
  markdown<O extends MarkdownOptions = {}> (url: string, options?: O): Answer<O, string | null>
  html<O extends ContentOptions = {}> (url: string, options?: O): Answer<O, string | null>
  text<O extends ContentOptions = {}> (url: string, options?: O): Answer<O, string | null>
  video<O extends Options = {}> (url: string, options?: O): Answer<O, Asset | null>
  audio<O extends Options = {}> (url: string, options?: O): Answer<O, Asset | null>
  emails<O extends Options = {}> (url: string, options?: O): Answer<O, string[]>
  links<O extends CollectionOptions = {}> (url: string, options?: O): Answer<O, string[]>
  images<O extends CollectionOptions = {}> (url: string, options?: O): Answer<O, string[]>
  videos<O extends CollectionOptions = {}> (url: string, options?: O): Answer<O, string[]>
  audios<O extends CollectionOptions = {}> (url: string, options?: O): Answer<O, string[]>
  extract<O extends Options = {}> (
    url: string,
    rules: ExtractRules,
    options?: O
  ): Answer<O, Record<string, unknown>>
  screenshot<O extends ScreenshotOptions = {}> (url: string, options?: O): Answer<O, Asset>
  pdf<O extends PdfOptions = {}> (url: string, options?: O): Answer<O, Asset>
  embed<O extends EmbedOptions = {}> (url: string, options?: O): Answer<O, Embed>
  technologies<O extends Options = {}> (url: string, options?: O): Answer<O, unknown[]>
  lighthouse<O extends LighthouseOptions = {}> (
    url: string,
    options?: O
  ): Answer<O, Record<string, unknown>>
  search: GoogleClient
  function<T = unknown> (
    url: string,
    code: create.FunctionInput | string,
    options: Options & { detach: WebhookDetach }
  ): Promise<FunctionResult<T> | undefined>
  function<T = unknown> (
    url: string,
    code: create.FunctionInput,
    options?: Options
  ): Promise<FunctionResult<T>>
  function<T = unknown> (
    url: string,
    code: string,
    options?: Options
  ): Promise<FunctionResult<T>>
}

declare function create (options?: Options): MicrolinkClient

declare namespace create {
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
}

export = create
