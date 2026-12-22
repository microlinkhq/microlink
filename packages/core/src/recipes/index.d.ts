import create = require('../index')

type Method = (...args: any[]) => Promise<any>

/** The client methods the recipes call. Any `microlink.io` client has them. */
type Client = Record<
  'function' | 'extract' | 'metadata' | 'markdown' | 'screenshot' | 'embed' | 'video' | 'audio',
  Method
>

type ClientOptions = Parameters<typeof create>[0]

type Site<Action extends string> = Readonly<Record<Action, recipes.Recipe>>

declare namespace recipes {
  interface RecipeInput {
    /** What the recipe takes, for people: "YouTube video URL". */
    readonly label: string
    readonly example: string
    /** The URL to request, or `null` when the input is of another kind. */
    resolve (input: string): string | null
  }

  interface Recipe {
    readonly description: string
    readonly input: RecipeInput
    /** The client method it calls. */
    readonly method: string
    readonly options?: Readonly<Record<string, unknown>>
    /** The function source, for `method: 'function'`. */
    readonly code?: string
    /** The data rules, for `method: 'extract'`. */
    readonly rules?: Readonly<Record<string, unknown>>
    /** Whether it takes `authToken`. */
    readonly takesSession?: boolean
  }

  interface Recipes {
    seo: Site<'audit' | 'page' | 'sitemap' | 'crawlers' | 'links'>
    x: Site<'tweet' | 'screenshot' | 'tweets' | 'profile' | 'article'>
    instagram: Site<'post' | 'embed' | 'screenshot' | 'profile'>
    youtube: Site<'transcript' | 'metadata' | 'video' | 'audio' | 'embed'>
    tiktok: Site<'metadata' | 'audio' | 'embed' | 'screenshot' | 'profile'>
    facebook: Site<'post' | 'embed' | 'screenshot' | 'page'>
    amazon: Site<'product' | 'screenshot'>
    linkedin: Site<'profile' | 'post' | 'screenshot'>
    substack: Site<'article' | 'metadata' | 'screenshot'>
    spotify: Site<'metadata' | 'audio' | 'embed'>
    github: Site<'repo' | 'readme' | 'profile' | 'screenshot'>
    page: Site<'loadMetrics'>
  }

  type RecipeSite = keyof Recipes
  type RecipeAction<S extends RecipeSite> = Extract<keyof Recipes[S], string>

  /** Where the next call of a site audit starts. Pass it back unchanged. */
  interface AuditCursor {
    sitemaps?: string[]
    /** Entries already read of a sitemap that was half read. */
    skips?: Record<string, number>
    done?: string[]
    skip?: number
    links?: boolean
    foundPages?: boolean
  }

  interface AuditBatch {
    /**
     * The `cursor` of the next call, or `null` when nothing is left to read. A
     * sitemap that could not be read has a `problem` and is not tried again, and
     * one that changes between calls can repeat or miss pages.
     */
    next: AuditCursor | null
    /** Where the site URL redirects to. Only on the first call. */
    url?: string
    /** Only on the first call. */
    robots?: Record<string, unknown>
    /** Only on the first call. */
    guessedSitemap?: string
    sitemaps: Array<Record<string, unknown>>
    /** Sitemaps not read, or not to the end: their address is too long to request. */
    skippedSitemaps?: string[]
    /**
     * The first call starts with the site URL itself, `source: 'start'`. It comes
     * again when a sitemap lists it.
     */
    pages: Array<Record<string, unknown>>
  }

  type RecipeOptions = NonNullable<Parameters<typeof create>[0]> & {
    [option: string]: unknown
  }

  interface AuditOptions {
    /** Pages to read in this call. 50 by default. */
    limit?: number
    cursor?: AuditCursor
  }

  type RecipeCall = {
    [S in RecipeSite]: [site: S, action: RecipeAction<S>]
  }[RecipeSite]

  interface SessionOptions {
    /** The `auth_token` cookie of an X session, to read X as that account. */
    authToken?: string
  }

  type SeoLimit =
    | 'runMs'
    | 'requestMs'
    | 'concurrency'
    | 'redirects'
    | 'pageBytes'
    | 'sitemapBytes'
    | 'sitemapEntries'
    | 'urlLength'
    | 'robotsBytes'
    | 'robotsMatchWork'
    | 'depth'
    | 'attributes'
    | 'charsWithoutParserEvent'
    | 'parserChunk'
    | 'textLength'
    | 'valuesPerTag'
    | 'jsonLdTypes'
    | 'robotsTags'
    | 'headings'
    | 'sniffBytes'
    | 'links'
    | 'checkedLinks'
    | 'sitemapFiles'
    | 'issueItems'
    | 'listedItems'
    | 'jsonLdLength'
    | 'pageLinks'
    | 'pageLinksLength'
    | 'textBuffer'
    | 'countedWords'
    | 'auditPages'
    | 'auditChildren'
    | 'auditSitemapsPerCall'
    | 'auditResultLength'
    | 'requestUrlLength'
    | 'auditCodeInUrl'

  interface SeoCrawler {
    readonly name: string
    readonly operator: string
    readonly purpose: string
    readonly docsUrl: string
    /** A robots.txt name that controls use of the content: no crawler sends it. */
    readonly controlOnly?: boolean
  }

  const RECIPES: Recipes

  /**
   * Run a recipe with a `microlink.io` client. It rejects with a
   * `MicrolinkError`: `EINVALINPUT` when the input is of another kind, the
   * recipe cannot use the `authToken`, `limit` is not a number or `cursor` is
   * null; or the name of the error a function threw. A site or action that
   * does not exist is a `TypeError`.
   */
  function runRecipe<
    C extends ClientOptions,
    O extends RecipeOptions & AuditOptions = {}
  > (
    client: create.Client<C>,
    site: 'seo',
    action: 'audit',
    input: string,
    options?: O
  ): create.ClientAnswer<C, O, AuditBatch>
  function runRecipe (
    client: Client,
    site: 'seo',
    action: 'audit',
    input: string,
    options?: RecipeOptions & AuditOptions
  ): Promise<AuditBatch | undefined>
  function runRecipe<T = unknown> (
    client: Client,
    ...call: [
      ...recipe: RecipeCall,
      input: string,
      options?: RecipeOptions & SessionOptions
    ]
  ): Promise<T>

  const AMAZON_PRODUCT_RULES: Readonly<Record<string, Readonly<Record<string, unknown>>>>
  const SEO_CRAWLERS: readonly SeoCrawler[]
  const SEO_LIMITS: Readonly<Record<SeoLimit, number>>
  const AUDIT_LIMITS: Readonly<{ chainRedirects: number }>
  const AUDIT_ARGS: Readonly<Record<'sitemaps' | 'skip' | 'limit' | 'links', string>>
  const NOINDEX_ANSWERS: readonly string[]
  function normalizeXAuthToken (input: string): string
  function xSessionHeaders (input: string): Record<string, string> | undefined
  function normalizeUrl (input: string): string | null
  const LOAD_METRICS_FUNCTION_CODE: string
  /** The code of the audit to read. `runRecipe` sends the minified one. */
  const SEO_AUDIT_FUNCTION_CODE: string
  /** The same code, short enough for the URL of a request. */
  const SEO_AUDIT_FUNCTION_MINIFIED_CODE: string
  const SEO_CRAWLERS_FUNCTION_CODE: string
  const SEO_LINKS_FUNCTION_CODE: string
  const SEO_PAGE_FUNCTION_CODE: string
  const SEO_SITEMAP_FUNCTION_CODE: string
  const HTMLPARSER_VERSION: string
  const ROBOTS_PARSER_VERSION: string
  const AUDIT_TOOL: string
  const LINKS_SOURCE: string
  const START_SOURCE: string
  const REDIRECT_LOOP: string
  function resolveYouTubeVideoUrl (input: string): string | null
  function resolveInstagramPostUrl (input: string): string | null
  function resolveInstagramEmbedUrl (input: string): string | null
  function resolveInstagramProfileUrl (input: string): string | null
  function resolveTikTokVideoUrl (input: string): string | null
  function resolveTikTokPlayerUrl (input: string): string | null
  function resolveTikTokProfileUrl (input: string): string | null
  function resolveFacebookUrl (input: string): string | null
  function resolveAmazonProductUrl (input: string): string | null
  function resolveLinkedInProfileUrl (input: string): string | null
  function resolveLinkedInPostUrl (input: string): string | null
  function resolveLinkedInPostEmbedUrl (input: string): string | null
  function resolveSubstackPostUrl (input: string): string | null
  function resolveSpotifyUrl (input: string): string | null
  function resolveGitHubRepoUrl (input: string): string | null
  function resolveGitHubProfileUrl (input: string): string | null
  const INSTAGRAM_EMBED_ELEMENT: string
  const LINKEDIN_EMBED_ELEMENT: string
  const GITHUB_README_ELEMENT: string
  const MAX_X_TWEETS: number
  const X_TWEET_EMBED_ELEMENT: string
  const X_TWEET_UNCROP_STYLES: string
  const X_SESSION_HEADER: string
  function resolveXProfileUrl (input: string): string | null
  function resolveXTweetUrl (input: string): string | null
  function resolveXTweetEmbedUrl (input: string): string | null
  function resolveXArticleUrl (input: string): string | null
  const X_TWEET_FUNCTION_CODE: string
  const X_TWEETS_FUNCTION_CODE: string
  const X_PROFILE_FUNCTION_CODE: string
}

export = recipes
