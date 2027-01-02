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
    date: z.string().nullable().optional(),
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

// `Sitemap` (packages/mql/src/index.d.ts), with the hint of the tool.
const sitemapSchema = z
  .object({
    total: z.number(),
    source: z
      .string()
      .optional()
      .describe(
        '`sitemap`, or `links` when no sitemap could be read: the pages are only the links of the page at `url`. Absent in an answer cached before the API had it.'
      ),
    hint: z
      .string()
      .optional()
      .describe('What to do or say about the pages that are not here.'),
    cursor: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Pass it back to read the next pages. `null` when there are no more, absent when pages of this answer were cut.'
      ),
    errors: z
      .array(
        z
          .object({
            url: z.string(),
            code: z
              .string()
              .optional()
              .describe('One that ends in TIMEOUT: the call was partial.'),
            message: z.string()
          })
          .catchall(z.unknown())
      )
      .describe(
        'The sitemaps that could not be read, and counts of the ones left out.'
      ),
    pages: z.array(
      z
        .object({ url: z.string(), lastmod: z.string().nullable() })
        .catchall(z.unknown())
    )
  })
  .catchall(z.unknown())

// `CrawlResult` (packages/core/src/index.d.ts), with the hint of the tool.
const crawlSchema = z
  .object({
    status: z
      .enum(['pending', 'ended'])
      .describe('`pages` comes when it is "ended".'),
    hint: z.string().optional().describe('What to do or to say next.'),
    total: z
      .number()
      .nullable()
      .describe(
        'The pages found, up to `limit`. `null` while they are listed. With `depth` it grows until `status` is "ended".'
      ),
    completed: z.number().describe('The pages that worked.'),
    failed: z.number().describe('The pages that failed.'),
    stopped: z
      .string()
      .nullable()
      .optional()
      .describe('Why the crawl ended early: "quota", "time" or "error".'),
    cursor: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Pass it back to read the next pages. `null` when there are no more, absent when pages of this answer were cut.'
      ),
    errors: z
      .array(
        z
          .object({ url: z.string(), code: z.string(), message: z.string() })
          .catchall(z.unknown())
      )
      .optional()
      .describe('The parts of the site that could not be listed.'),
    truncated: z
      .boolean()
      .optional()
      .describe('Whether the site can have pages that are not in the crawl.'),
    disallowed: z
      .number()
      .optional()
      .describe('The pages robots.txt refused. `total` does not count them.'),
    endedAt: z
      .string()
      .nullable()
      .optional()
      .describe('When the crawl ended, so how old its pages are.'),
    expiresAt: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Until when the pages can be read: 24 hours after `endedAt`, or the `ttl` of the call that started the crawl. Reading them does not move it.'
      ),
    pages: z
      .array(
        z
          .object({
            url: z.string(),
            statusCode: z.number().nullable(),
            data: z.record(z.string(), z.unknown()).nullable(),
            error: z
              .object({ code: z.string(), message: z.string() })
              .catchall(z.unknown())
              .nullable()
          })
          .partial()
          .catchall(z.unknown())
      )
      .optional()
  })
  .catchall(z.unknown())

// Content rules return null when the selector matches nothing
// (verified against the live API: data.markdown is null on no match).
const stringSchema = z.string().nullable()
const markdownChunkSchema = z
  .object({
    text: z.string(),
    tokens: z.number(),
    headings: z.array(z.string())
  })
  .catchall(z.unknown())
const markdownSchema = z.union([stringSchema, z.array(markdownChunkSchema)])
const recordSchema = z.record(z.string(), z.unknown())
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
  brand: brandSchema,
  markdown: markdownSchema,
  screenshot: assetSchema,
  pdf: assetSchema,
  lighthouse: lighthouseSchema,
  search: searchPageSchema,
  sitemap: sitemapSchema,
  crawl: crawlSchema,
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
