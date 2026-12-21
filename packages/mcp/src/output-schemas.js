import { z } from 'zod'

// Output schemas for every tool's `structuredContent.data` value.
// URL-processing schemas mirror the TypeScript definitions that ship with
// the library (packages/core/src/index.d.ts, packages/search/src/index.d.ts).
// `docs` is the product markdown string from microlink.io. Index signatures
// map to `.catchall(z.unknown())` so forward-compatible API fields always
// validate.

// `Asset` (packages/core/src/index.d.ts).
const assetSchema = z
  .object({
    url: z.string(),
    type: z.string().optional(),
    size: z.number().optional(),
    size_pretty: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional()
  })
  .catchall(z.unknown())

// logo/video/audio return `Asset | null`: the primary media field is null
// when the page has no detectable asset.
const nullableAssetSchema = assetSchema.nullable()

// `Metadata` (packages/core/src/index.d.ts).
const metadataSchema = z
  .object({
    title: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    url: z.string().nullable().optional()
  })
  .catchall(z.unknown())

// `Brand` (packages/core/src/index.d.ts): a group turned off is absent, and
// `brand()` answers null when the URL is not HTML.
const brandSchema = z
  .object({
    colorScheme: z.enum(['light', 'dark']).optional(),
    logo: z.record(z.string(), z.unknown()).optional(),
    colors: z.record(z.string(), z.unknown()).optional(),
    typography: z.record(z.string(), z.unknown()).optional(),
    layout: z.record(z.string(), z.unknown()).optional(),
    components: z.record(z.string(), z.unknown()).optional()
  })
  .catchall(z.unknown())
  .nullable()

// `Embed` (packages/core/src/index.d.ts). `embed()` returns `data.iframe`
// verbatim; a successful response omits it when oEmbed discovery fails,
// and asToolResult stores that as null.
const embedSchema = z
  .object({
    html: z.string(),
    scripts: z.array(z.unknown()).optional()
  })
  .catchall(z.unknown())
  .nullable()

// `FunctionResult<unknown>` (packages/core/src/index.d.ts); profiling and
// logging are optional because the API may omit them.
const functionResultSchema = z
  .object({
    isFulfilled: z.boolean(),
    value: z.unknown(),
    profiling: z.record(z.string(), z.unknown()).optional(),
    logging: z.record(z.string(), z.unknown()).optional()
  })
  .catchall(z.unknown())

// Search pages (packages/search/src/index.d.ts) projected to JSON: the lazy
// helpers (`html()`, `markdown()`, `next()`) are functions and never reach
// the wire. One tolerant shape covers every vertical, including autocomplete
// (`{ value }` results).
const searchResultSchema = z
  .object({
    title: z.string().optional(),
    url: z.string().optional(),
    description: z.string().optional(),
    value: z.string().optional()
  })
  .catchall(z.unknown())

const searchPageSchema = z
  .object({
    results: z.array(searchResultSchema),
    knowledgeGraph: z.record(z.string(), z.unknown()).optional(),
    peopleAlsoAsk: z.array(z.record(z.string(), z.unknown())).optional(),
    relatedSearches: z.array(z.record(z.string(), z.unknown())).optional()
  })
  .catchall(z.unknown())

// Content rules return null when the selector matches nothing
// (verified against the live API: data.markdown/text are null on no match).
const stringSchema = z.string().nullable()
const markdownChunkSchema = z
  .object({
    text: z.string(),
    tokens: z.number(),
    headings: z.array(z.string())
  })
  .catchall(z.unknown())
const markdownSchema = z.union([stringSchema, z.array(markdownChunkSchema)])
const stringArraySchema = z.array(z.string())
const recordSchema = z.record(z.string(), z.unknown())
const unknownArraySchema = z.array(z.unknown())
// Default Lighthouse JSON is an object; `output: 'html' | 'csv'` returns a string.
const lighthouseSchema = z.union([z.string(), recordSchema])

// The LOAD_METRICS_FUNCTION_CODE recipe (packages/core/src/recipes): null is a
// milestone the page never reached.
const millisecondsSchema = z.number().nullable()
const loadMetricsSchema = z.object({
  requests: z.number(),
  transferSize: z.number(),
  resourcesSize: z.number(),
  ttfb: millisecondsSchema,
  fcp: millisecondsSchema,
  domContentLoaded: millisecondsSchema,
  loadEventEnd: millisecondsSchema
})

// A site tool answers with what its action returns: Markdown, an asset, a
// report, or null when the page has none.
const siteSchema = z.union([z.string(), recordSchema]).nullable()

const planSchema = z
  .object({
    id: z.string(),
    limit: z.number(),
    price: z.number(),
    currency: z.string()
  })
  .catchall(z.unknown())

const plansSchema = z
  .object({
    plans: z.array(planSchema)
  })
  .catchall(z.unknown())

const checkoutSessionSchema = z
  .object({
    sessionId: z.string(),
    connectUrl: z.string().url(),
    idempotencyKey: z.string(),
    expiresAt: z.number().optional(),
    checkoutUrl: z.string().url().optional()
  })
  .catchall(z.unknown())

const checkoutStatusSchema = z
  .object({
    state: z.enum(['open', 'expired', 'paid', 'ready']),
    connectUrl: z.string().url().optional(),
    checkoutUrl: z.string().url().optional(),
    saved: z.boolean().optional(),
    configPath: z.string().optional()
  })
  .catchall(z.unknown())

const loginSchema = z
  .object({
    sessionId: z.string(),
    state: z.enum(['open', 'choose', 'ready', 'expired']),
    connectUrl: z.string().url().optional(),
    expiresAt: z.number().optional(),
    keys: z
      .array(z.object({ label: z.string(), maskedKey: z.string() }))
      .optional(),
    label: z.string().optional(),
    maskedKey: z.string().optional(),
    configPath: z.string().optional()
  })
  .catchall(z.unknown())

export const outputSchemas = {
  login: loginSchema,
  list_plans: plansSchema,
  create_checkout_session: checkoutSessionSchema,
  get_checkout_session: checkoutStatusSchema,
  docs: z.string(),
  metadata: metadataSchema,
  logo: nullableAssetSchema,
  brand: brandSchema,
  markdown: markdownSchema,
  html: stringSchema,
  text: stringSchema,
  screenshot: assetSchema,
  pdf: assetSchema,
  embed: embedSchema,
  video: nullableAssetSchema,
  audio: nullableAssetSchema,
  links: stringArraySchema,
  images: stringArraySchema,
  videos: stringArraySchema,
  audios: stringArraySchema,
  emails: stringArraySchema,
  technologies: unknownArraySchema,
  lighthouse: lighthouseSchema,
  search: searchPageSchema,
  function: functionResultSchema,
  extract: recordSchema,
  load_metrics: loadMetricsSchema,
  seo: recordSchema,
  x: siteSchema,
  instagram: siteSchema,
  youtube: siteSchema,
  tiktok: siteSchema,
  facebook: siteSchema,
  amazon: siteSchema,
  linkedin: siteSchema,
  substack: siteSchema,
  spotify: siteSchema,
  github: siteSchema
}
