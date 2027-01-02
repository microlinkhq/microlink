import { products as DOC_PRODUCTS } from 'microlink.io/docs'
import { RECIPES } from 'microlink.io/recipes'
import { z } from 'zod'

const stringOrStringArraySchema = z.union([
  z.string(),
  z.array(z.string()).min(1)
])
const stringOrNumberSchema = z.union([z.string(), z.number()])

export function coerceJsonObjectString (value) {
  if (typeof value !== 'string') {
    return value
  }

  const input = value.trim()
  if (input.length < 2 || !input.startsWith('{') || !input.endsWith('}')) {
    return value
  }

  try {
    const parsed = JSON.parse(input)
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
    ) {
      return parsed
    }
  } catch {
    // Keep original value and let schema validation surface the error.
  }

  return value
}

// `[true]` is JSON and a CSS selector: only these starts are never CSS.
const JSON_START = /^\s*(\[\s*["{\]]|\{\s*["}])/

function parseJsonText (value, ctx) {
  if (typeof value !== 'string' || !JSON_START.test(value)) return value

  try {
    return JSON.parse(value)
  } catch {
    ctx.addIssue({
      code: 'custom',
      message: 'starts as a JSON list or object, but is not valid JSON'
    })
    return z.NEVER
  }
}

export function coerceBooleanString (value) {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') return true
    if (normalized === 'false') return false
  }

  return value
}

const booleanSchema = z.preprocess(coerceBooleanString, z.boolean())
const objectLikeSchema = schema => z.preprocess(coerceJsonObjectString, schema)
const jsonTextSchema = schema => z.preprocess(parseJsonText, schema)
const toggledObjectSchema = z.union([
  booleanSchema,
  objectLikeSchema(z.object({}).catchall(z.unknown()))
])
const proxySchema = objectLikeSchema(
  z.union([z.string().min(1), z.object({}).catchall(z.unknown())])
)

const closestIssue = ({ code, path = [], message, errors, issues }) => {
  if (code === 'invalid_key') return { path, message: issues[0].message }
  const inner =
    code === 'invalid_union' &&
    errors.flat().find(issue => issue.path.length > 0)
  if (!inner) return { path, message }
  const closest = closestIssue(inner)
  return { ...closest, path: [...path, ...closest.path] }
}

// Zod answers a failed union with "Invalid input" and hides which key is wrong.
const unionOf = (options, expected) =>
  z.union(options, {
    error: ({ code, errors }) => {
      const { path, message } = closestIssue({
        code,
        errors,
        message: expected
      })
      return path.length > 0 ? `\`${path.join('.')}\`: ${message}` : message
    }
  })

// A CSS selector or an array of selectors (ordered fallbacks / unioned matches),
// matching what the Microlink API and the microlink.io library accept.
const selectorSchema = jsonTextSchema(
  unionOf(
    [z.string().min(1), z.array(z.string().min(1)).min(1)],
    'expected a CSS selector, or a list of them'
  )
)

const nestedSelectorSchema = jsonTextSchema(z.string().min(1))

const typeItemSchema = jsonTextSchema(
  unionOf(
    [
      z.string(),
      z.array(z.string().min(1)).min(1, { abort: true }),
      z.record(z.string(), z.unknown())
    ],
    'expected text, a list of texts such as ["S", "M"], or an object of options such as { "ext": "mp4" }'
  )
)

const typeSchema = jsonTextSchema(
  unionOf(
    [
      z.string().min(1),
      z
        .array(typeItemSchema)
        .min(1, { abort: true })
        .max(2)
        .refine(([type]) => typeof type === 'string' && type !== '', {
          error: 'the first item is the name of the type, such as "url"',
          path: [0]
        })
        .refine(([type, option]) => type === 'enum' || !Array.isArray(option), {
          error: 'only the type "enum" takes a list of texts',
          path: [1]
        })
    ],
    'expected a type such as "url", or a list of a type and its option such as ["number", ","]'
  )
)

// The API rebuilds the rules from query names such as `data.posts.attr.title`:
// a dot splits a name, a number makes a list, and a name every object has is lost.
const nestedNameSchema = z
  .string()
  .refine(
    name =>
      !name.includes('.') &&
      Number.isNaN(Number(name)) &&
      name !== 'prototype' &&
      !(name in {}),
    {
      error:
        'the name of a nested rule cannot be empty, a number, contain a dot or be reserved in JavaScript'
    }
  )

// Checked at every level, but published as a plain object: a recursive JSON
// schema needs `$ref`, which some MCP clients refuse.
const nestedRulesSchema = z.preprocess(
  (rules, ctx) => {
    const { success, data, error } = z
      .record(nestedNameSchema, nestedRuleSchema)
      .safeParse(rules)
    if (success) return data
    for (const issue of error.issues) {
      ctx.addIssue({ code: 'custom', ...closestIssue(issue) })
    }
    return z.NEVER
  },
  z
    .record(z.string(), z.unknown())
    .refine(rules => Object.keys(rules).length > 0, {
      error: 'an object of nested rules needs at least one rule'
    })
)

const attrSchema = jsonTextSchema(
  unionOf(
    [z.string().min(1), z.array(z.string().min(1)).min(1), nestedRulesSchema],
    'expected text, a list of texts, or an object of nested rules such as { "title": { "selector": "h2", "attr": "text" } }'
  )
)

const hasSelector = ({ selector, selectorAll }) =>
  selector !== undefined || selectorAll !== undefined

const isNestedRules = attr => typeof attr === 'object' && !Array.isArray(attr)

// The API renders these for a top-level rule only, and answers `null` in a nested one.
const TOP_LEVEL_FORMATS = ['markdown', 'json']

const nestedRuleSchema = objectLikeSchema(
  z
    .object({
      selector: nestedSelectorSchema.optional(),
      selectorAll: nestedSelectorSchema.optional(),
      attr: attrSchema.optional(),
      type: typeSchema.optional()
    })
    .strict()
    .refine(hasSelector, {
      error: 'a nested rule needs `selector` or `selectorAll`'
    })
    .refine(
      ({ attr }) =>
        ![attr].flat().some(name => TOP_LEVEL_FORMATS.includes(name)),
      {
        error: 'a nested rule cannot read `markdown` or `json`',
        path: ['attr']
      }
    )
)

// A single data-extraction rule: CSS selector(s) + optional attr/type/evaluate/nested data.
const dataSingleRuleSchema = objectLikeSchema(
  z
    .object({
      selector: selectorSchema.optional(),
      selectorAll: selectorSchema.optional(),
      attr: attrSchema.optional(),
      type: typeSchema.optional(),
      evaluate: z.string().min(1).optional(),
      data: z.record(z.string(), z.unknown()).optional()
    })
    .catchall(z.unknown())
    .refine(rule => !isNestedRules(rule.attr) || hasSelector(rule), {
      error:
        'a rule with nested rules in `attr` needs `selector` or `selectorAll`'
    })
)

// A rule can also be an array of rules used as ordered fallback selectors.
const dataRuleSchema = unionOf(
  [dataSingleRuleSchema, z.array(dataSingleRuleSchema).min(1)],
  'a rule is an object such as { "selector": "h1", "attr": "text" }, or a list of them'
)

const waitUntilEventSchema = z.enum([
  'auto',
  'load',
  'domcontentloaded',
  'networkidle0',
  'networkidle2'
])

const viewportSchema = objectLikeSchema(
  z
    .object({
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      deviceScaleFactor: z.number().positive().optional(),
      isMobile: booleanSchema.optional(),
      hasTouch: booleanSchema.optional(),
      isLandscape: booleanSchema.optional()
    })
    .strict()
)

const screenshotOverlaySchema = objectLikeSchema(
  z
    .object({
      browser: z
        .enum(['light', 'dark'])
        .optional()
        .describe('Browser chrome theme for the overlay.'),
      background: z
        .string()
        .min(1)
        .optional()
        .describe('Overlay background color (CSS color).')
    })
    .strict()
)

export const screenshotConfigSchema = objectLikeSchema(
  z
    .object({
      animated: booleanSchema
        .optional()
        .describe('Capture an animated screenshot (MP4) instead of a still.'),
      codeScheme: z
        .string()
        .min(1)
        .optional()
        .describe(
          'Syntax-highlight theme for code pages (for example dracula).'
        ),
      element: z
        .string()
        .min(1)
        .optional()
        .describe('CSS selector of the element to capture.'),
      fullPage: booleanSchema
        .optional()
        .describe('Capture the full scrollable page.'),
      omitBackground: booleanSchema
        .optional()
        .describe('Transparent background (png, webp).'),
      optimizeForSpeed: booleanSchema
        .optional()
        .describe('Faster encode, larger file.'),
      overlay: screenshotOverlaySchema
        .optional()
        .describe('Browser chrome overlay.'),
      palette: booleanSchema
        .optional()
        .describe('Also extract dominant colors.'),
      quality: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('JPEG or WebP quality (0–100).'),
      type: z
        .enum(['jpeg', 'png', 'webp'])
        .optional()
        .describe('Image format: png, jpeg or webp. Default png.')
    })
    .strict()
)

const pdfMarginSchema = objectLikeSchema(
  z.union([
    z.string().min(1),
    z
      .object({
        top: z.string().min(1).optional(),
        bottom: z.string().min(1).optional(),
        left: z.string().min(1).optional(),
        right: z.string().min(1).optional()
      })
      .strict()
  ])
)

export const pdfConfigSchema = objectLikeSchema(
  z
    .object({
      format: z
        .enum([
          'Letter',
          'Legal',
          'Tabloid',
          'Ledger',
          'A0',
          'A1',
          'A2',
          'A3',
          'A4',
          'A5',
          'A6'
        ])
        .optional()
        .describe('Page format. Default A4.'),
      height: z
        .string()
        .min(1)
        .optional()
        .describe('Page height (CSS length).'),
      landscape: booleanSchema.optional().describe('Landscape orientation.'),
      margin: pdfMarginSchema
        .optional()
        .describe('Margin as a CSS length or { top, bottom, left, right }.'),
      pageRanges: z
        .string()
        .min(1)
        .optional()
        .describe('Pages to print, for example 1-3.'),
      scale: z.number().min(0.1).max(2).optional().describe('Scale (0.1–2).'),
      width: z.string().min(1).optional().describe('Page width (CSS length).'),
      displayHeaderFooter: booleanSchema
        .optional()
        .describe('Print headerTemplate and footerTemplate.'),
      headerTemplate: z
        .string()
        .min(1)
        .optional()
        .describe('HTML for the page header.'),
      footerTemplate: z
        .string()
        .min(1)
        .optional()
        .describe('HTML for the page footer.'),
      preferCSSPageSize: booleanSchema
        .optional()
        .describe('Use the CSS @page size instead of format, width and height.')
    })
    .strict()
)

const lighthouseOutputSchema = z.enum(['json', 'html', 'csv'])
const lighthousePresetSchema = z.enum([
  'default',
  'desktop',
  'experimental',
  'full',
  'lr-desktop',
  'lr-mobile',
  'perf'
])

const lighthouseConfigSchema = objectLikeSchema(
  z
    .object({
      output: lighthouseOutputSchema.optional(),
      onlyCategories: stringOrStringArraySchema.optional(),
      preset: lighthousePresetSchema.optional()
    })
    .catchall(z.unknown())
)

export const insightsConfigSchema = objectLikeSchema(
  z
    .object({
      lighthouse: z.union([booleanSchema, lighthouseConfigSchema]).optional(),
      technologies: booleanSchema.optional()
    })
    .strict()
)

const logoConfigSchema = objectLikeSchema(
  z.object({ square: booleanSchema.optional() }).strict()
)

const pixelsSchema = z.coerce.number().int().positive()

const embedConfigSchema = objectLikeSchema(
  z
    .object({
      maxWidth: pixelsSchema.optional(),
      maxHeight: pixelsSchema.optional()
    })
    .strict()
)

const MAX_PHONE_COUNTRIES = 5

const countryCodeSchema = z
  .string()
  .regex(/^[A-Za-z]{2}$/, 'expected a two-letter country code, such as `US`')

const phonesConfigSchema = objectLikeSchema(
  z
    .object({
      country: jsonTextSchema(
        unionOf(
          [
            countryCodeSchema,
            z.array(countryCodeSchema).min(1).max(MAX_PHONE_COUNTRIES)
          ],
          `expected a two-letter country code, such as \`US\`, or a list of up to ${MAX_PHONE_COUNTRIES}`
        )
      ).optional()
    })
    .strict()
)

const MAX_NETWORK_PATTERNS = 10
const MAX_NETWORK_PATTERN_LENGTH = 2_048
const NETWORK_PATTERN_EXPECTED =
  'expected a full URL pattern, such as `https://example.com/api/*`'

const networkPatternSchema = z
  .string()
  .regex(/^[Hh][Tt][Tt][Pp][Ss]?:\/\/[^/?#\s]/, NETWORK_PATTERN_EXPECTED)
  .max(MAX_NETWORK_PATTERN_LENGTH)

const networkSchema = jsonTextSchema(
  unionOf(
    [
      networkPatternSchema,
      z.array(networkPatternSchema).min(1).max(MAX_NETWORK_PATTERNS)
    ],
    `${NETWORK_PATTERN_EXPECTED}, or a list of up to ${MAX_NETWORK_PATTERNS}`
  )
)

export const metaConfigSchema = objectLikeSchema(
  z
    .object({
      author: booleanSchema.optional(),
      date: booleanSchema.optional(),
      description: booleanSchema.optional(),
      image: booleanSchema.optional(),
      lang: booleanSchema.optional(),
      logo: booleanSchema.optional(),
      publisher: booleanSchema.optional(),
      title: booleanSchema.optional(),
      url: booleanSchema.optional()
    })
    .strict()
)

const optionalApiKey = description =>
  z.string().min(1).optional().describe(description)

const baseSchema = z.object({
  url: z
    .string()
    .url()
    .describe(
      'Public URL of the page to process. Include the protocol, for example https://example.com.'
    ),
  apiKey: optionalApiKey(
    'Microlink PRO API key. Omit it unless you have one: requests then use the key saved by `microlink_login`, the MICROLINK_API_KEY environment variable, or the free endpoint.'
  )
})

const fullShape = {
  function: z.string().min(1).optional(),
  iframe: toggledObjectSchema.optional(),
  meta: z.union([booleanSchema, metaConfigSchema]).optional(),
  palette: booleanSchema.optional(),
  ping: toggledObjectSchema.optional()
}

// Shared Microlink API query parameters (see microlink.io/docs/api/parameters).
// Product tools layer their own fields on top; these apply to any URL fetch.
// `data` is separate: content/collection helpers overwrite it with their field rule.
// PRO parameters per the Microlink API spec (https://microlink.io/openapi.json):
// they only take effect with an API key attached to the request.
const PRO = 'PRO: requires a Microlink API key (Pro plan).'

const browserSchema = {
  adblock: booleanSchema.optional(),
  animations: booleanSchema.optional(),
  cacheKey: z
    .string()
    .min(1)
    .optional()
    .describe(`Custom cache key for the request. ${PRO}`),
  click: stringOrStringArraySchema
    .optional()
    .describe('CSS selector(s) to click before capture.'),
  colorScheme: z
    .enum(['no-preference', 'light', 'dark'])
    .optional()
    .describe('Preferred color scheme.'),
  detach: booleanSchema
    .optional()
    .describe(
      'Run the request in the background and wait for its result: it gets 5 minutes on every plan instead of the usual limit, and waits in a queue instead of timing out. The API is asked again every 5 to 30 seconds; only the first ask and the one that gets the result count as requests.'
    ),
  device: z
    .string()
    .min(1)
    .optional()
    .describe('Emulate a device, for example iPhone 12.'),
  filename: z
    .string()
    .min(1)
    .optional()
    .describe(`Custom name for the generated asset. ${PRO}`),
  filter: z.string().min(1).optional(),
  force: booleanSchema.optional().describe('Bypass cache.'),
  headers: objectLikeSchema(
    z.record(z.string(), z.union([z.string(), z.number(), booleanSchema]))
  )
    .optional()
    .describe(`Custom HTTP headers sent to the target URL. ${PRO}`),
  javascript: booleanSchema
    .optional()
    .describe('Toggle JavaScript execution on the target page.'),
  mediaType: z.enum(['screen', 'print']).optional(),
  modules: stringOrStringArraySchema.optional(),
  prerender: z.union([z.literal('auto'), booleanSchema]).optional(),
  proxy: proxySchema
    .optional()
    .describe(
      `Forces a specific proxy exit: a country ({ location: 'es' }) or your own proxy (URL or { url }). When unset, Microlink detects antibot protection and picks a proxy on its own. ${PRO}`
    ),
  retry: z.number().int().nonnegative().optional(),
  scripts: stringOrStringArraySchema.optional(),
  scroll: z
    .string()
    .min(1)
    .optional()
    .describe('CSS selector to scroll into view before capture.'),
  staleTtl: z
    .union([z.string(), z.number(), booleanSchema])
    .optional()
    .describe(
      `Serve stale cached content while refreshing it in the background. ${PRO}`
    ),
  styles: stringOrStringArraySchema.optional(),
  timeout: stringOrNumberSchema.optional(),
  ttl: stringOrNumberSchema.optional(),
  viewport: viewportSchema.optional(),
  waitForSelector: z
    .string()
    .min(1)
    .optional()
    .describe('Wait for this CSS selector before capture.'),
  waitForTimeout: stringOrNumberSchema.optional(),
  waitUntil: z
    .union([waitUntilEventSchema, z.array(waitUntilEventSchema).min(1)])
    .optional()
    .describe(
      'Navigation event to wait for: auto, load, domcontentloaded, networkidle0, networkidle2.'
    )
}

const visualSchema = {
  ...browserSchema,
  data: objectLikeSchema(z.record(z.string(), dataRuleSchema))
    .optional()
    .describe('Custom MQL data rules (selector, attr, type).')
}

export const extractInputSchema = baseSchema
  .extend(fullShape)
  .extend(visualSchema)
  .extend({
    data: visualSchema.data.describe(
      'Custom MQL data rules (selector, attr, type). With "attr": "text", the type ["enum", ["S", "M"]] returns the text only when it is one of those, or null. With `selectorAll` and "attr": "src", the type ["image", { "dedupe": true }] returns the image URLs and keeps only the largest copy of each image; it needs an API key, the free one works. When no type fits, `type` takes your own function as text, which gets the text of the value and returns the final one: { "price": { "selector": ".price", "attr": "text", "type": "value => Number(value.slice(1))" } }. It needs an API key too, and when it fails the field is `null` and `warnings` says why. For a list of items with several fields each, nest rules in `attr`: { "posts": { "selectorAll": "article", "attr": { "title": { "selector": "h2", "attr": "text" }, "href": { "selector": "a", "attr": "href", "type": "url" } } } }.'
    ),
    emails: booleanSchema
      .optional()
      .describe('Every email address on the page.'),
    phones: unionOf(
      [booleanSchema, phonesConfigSchema],
      'expected true, or an object with `country`'
    )
      .optional()
      .describe(
        `Every phone number on the page, in international format such as +16172531000. true finds only the numbers written with \`+\`. Set \`country\` to also find local numbers: a two-letter code, or a list of up to ${MAX_PHONE_COUNTRIES} in order of preference, as in { country: ["US", "ES"] }.`
      ),
    links: booleanSchema
      .optional()
      .describe(
        'Every link on the page, as { url, text }: the absolute URL once, and its text or null.'
      ),
    images: booleanSchema.optional().describe('Every image URL on the page.'),
    videos: booleanSchema
      .optional()
      .describe('Every video file URL on the page.'),
    audios: booleanSchema
      .optional()
      .describe('Every audio file URL on the page.'),
    text: booleanSchema
      .optional()
      .describe(
        'The readable text. When the answer is too long it is cut to the space the other fields leave, and `textTruncated` is true.'
      ),
    html: booleanSchema
      .optional()
      .describe(
        'The HTML of the page. When the answer is too long it is cut to the space the other fields leave, and `htmlTruncated` is true.'
      ),
    logo: z
      .union([booleanSchema, logoConfigSchema])
      .optional()
      .describe(
        'The logo of the site, or null. { square: true } prefers the icon-shaped one.'
      ),
    embed: z
      .union([booleanSchema, embedConfigSchema])
      .optional()
      .describe(
        'The embeddable player or post of the page, as { html, scripts }, or null. Takes { maxWidth, maxHeight } in pixels.'
      ),
    audio: booleanSchema
      .optional()
      .describe('The primary playable audio, or null.'),
    video: booleanSchema
      .optional()
      .describe('The primary playable video, or null.'),
    pdf: z.union([booleanSchema, pdfConfigSchema]).optional(),
    screenshot: z.union([booleanSchema, screenshotConfigSchema]).optional(),
    network: networkSchema
      .optional()
      .describe(
        'The data the page loads in the background: the `xhr` and `fetch` responses whose URL matches a pattern, as [{ url, status, headers, body }], usually clean JSON from the API of the site. A pattern is a full URL where `*` matches any text, such as https://example.com/api/products/*, or a list of up to 10. To find the URL of the data, ask for https://* and read each `url`. [] when nothing matches. A `body` is null when `error` says why. A body cut to fit has `bodyTruncated: true` next to it, and `networkTruncated: true` says that the last responses were left out. Requires an API key; the free one works. The headers can hold cookies and tokens: never repeat them.'
      ),
    insights: z
      .union([booleanSchema, insightsConfigSchema])
      .optional()
      .describe(
        '{ technologies: true, lighthouse: false } returns the technologies the site is built with. true also runs Lighthouse, which is slow.'
      ),
    product: booleanSchema
      .optional()
      .describe(
        "true returns `product: { name, sku, offers }`, read from the page's product JSON-LD: the variant the URL names, or every variant with `itemOffered` on each offer when the URL names none. Each offer carries `shownOnPage`: whether its price appears in the visible text. When it does not, and one visible price equals it plus a VAT rate, `priceWithVat` is that visible price. null when the page has no matching product JSON-LD. Takes the place of a `data` rule named `product`."
      )
  })
  .strict()

export const screenshotInputSchema = baseSchema
  .extend(visualSchema)
  .extend({
    screenshot: z
      .union([booleanSchema, screenshotConfigSchema])
      .optional()
      .describe(
        'true for defaults, or an object (fullPage, element, type, overlay, animated).'
      )
  })
  .strict()

export const pdfInputSchema = baseSchema
  .extend(visualSchema)
  .extend({
    pdf: z
      .union([booleanSchema, pdfConfigSchema])
      .optional()
      .describe('true for defaults, or an object (format, margin, landscape).')
  })
  .strict()

const brandGroupSchema = description =>
  booleanSchema.optional().describe(`false skips ${description}.`)

export const brandInputSchema = baseSchema
  .extend(visualSchema)
  .extend({
    logo: brandGroupSchema('the icon, wordmark and dark logo'),
    colors: brandGroupSchema('the color roles, palette and CSS variables'),
    typography: brandGroupSchema('the fonts and the type scale'),
    layout: brandGroupSchema(
      'spacing, radius, shadows, breakpoints and motion'
    ),
    components: brandGroupSchema(
      'buttons, links, inputs, cards and nav with hover and focus'
    )
  })
  .strict()

export const metadataInputSchema = baseSchema
  .extend(visualSchema)
  .extend({
    meta: z
      .union([booleanSchema, metaConfigSchema])
      .optional()
      .describe(
        'true to include metadata, false to skip, or an object to include/exclude fields.'
      ),
    palette: booleanSchema.optional()
  })
  .strict()

const MAX_EXCLUDE_SELECTORS = 50

const CHUNK_DEFAULTS = { tokens: 512, overlap: 64 }

const toNumber = value =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value

const integerSchema = (min, max) =>
  z.preprocess(toNumber, z.number().int().min(min).max(max))

const chunkOptionsSchema = z
  .object({
    tokens: integerSchema(256, 8192)
      .optional()
      .describe(
        'The most tokens a chunk can have, from 256 to 8192 (default 512).'
      ),
    overlap: integerSchema(0, 1024)
      .optional()
      .describe(
        'Tokens from the end of a chunk repeated at the start of the next, from 0 to 1024 and at most half of tokens (default 64).'
      )
  })
  .strict()
  .refine(
    ({ tokens = CHUNK_DEFAULTS.tokens, overlap = CHUNK_DEFAULTS.overlap }) =>
      overlap <= tokens / 2,
    { message: 'overlap must be at most half of tokens', path: ['overlap'] }
  )

const chunkSchema = z.union([
  booleanSchema,
  objectLikeSchema(chunkOptionsSchema)
])

const markdownShapeSchema = baseSchema
  .extend(browserSchema)
  .extend({
    selector: selectorSchema
      .optional()
      .describe('CSS selector to scope the extracted content.'),
    selectorAll: selectorSchema.optional(),
    type: z.string().min(1).optional(),
    exclude: z
      .union([
        z.string().min(1),
        z.array(z.string().min(1)).min(1).max(MAX_EXCLUDE_SELECTORS)
      ])
      .optional()
      .describe(
        'CSS selector(s), up to 50, of elements to remove before conversion (cookie banners, nav, footer).'
      ),
    toc: booleanSchema
      .optional()
      .describe(
        'false skips the table of contents; it repeats every heading, so turn it off for LLMs.'
      ),
    images: booleanSchema.optional().describe('false removes images.'),
    links: booleanSchema
      .optional()
      .describe("false keeps each link's text and drops its URL."),
    chunk: chunkSchema
      .optional()
      .describe(
        'Split the Markdown into a list of { text, tokens, headings } for embeddings instead of one string. true uses 512 tokens with 64 of overlap, or pass { tokens, overlap }. A chunk never spans two headings.'
      )
  })
  .strict()

const refuseTocWithChunk = schema =>
  schema.refine(({ chunk, toc }) => !(chunk && toc === true), {
    message:
      'toc: true does not apply with chunk; chunks leave out the table of contents',
    path: ['toc']
  })

export const markdownInputSchema = refuseTocWithChunk(markdownShapeSchema)

export const lighthouseInputSchema = baseSchema
  .extend(visualSchema)
  .extend({
    onlyCategories: z
      .array(z.string().min(1))
      .optional()
      .describe('Limit the report to these Lighthouse categories.'),
    onlyAudits: z.array(z.string().min(1)).optional(),
    skipAudits: z.array(z.string().min(1)).optional(),
    output: z
      .union([z.string().min(1), z.array(z.string().min(1))])
      .optional()
      .describe('Report format: json, html, or csv.')
  })
  .strict()

const MAX_SEARCH_DOMAINS = 10

const searchDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected a date such as `2026-11-01`')

const searchDomainsSchema = jsonTextSchema(
  unionOf(
    [
      z.string().min(1),
      z.array(z.string().min(1)).min(1).max(MAX_SEARCH_DOMAINS)
    ],
    `expected a domain such as \`github.com\`, or a list of up to ${MAX_SEARCH_DOMAINS}`
  )
)

const DATE_FILTER_TYPES =
  'Only for the types search, news, videos and images, and not with `period`.'
const DOMAIN_FILTER_TYPES = `Up to ${MAX_SEARCH_DOMAINS} domains between \`include\` and \`exclude\`. Only for the types search, videos and images.`

export const searchInputSchema = z
  .object({
    query: z
      .string()
      .min(1)
      .describe(
        'Google search query. Operators like site:, filetype: or quotes work as-is.'
      ),
    apiKey: optionalApiKey(
      'Microlink API key. Required for this tool: Google search runs on the PRO endpoint. Omit it to use the key saved by `microlink_login` or MICROLINK_API_KEY.'
    ),
    type: z
      .enum([
        'search',
        'news',
        'images',
        'videos',
        'places',
        'maps',
        'shopping',
        'scholar',
        'patents',
        'autocomplete'
      ])
      .optional()
      .describe('Search vertical. Default search.'),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .optional()
      .describe('Maximum number of results.'),
    page: z.coerce
      .number()
      .int()
      .positive()
      .optional()
      .describe('Results page. Default 1.'),
    location: z
      .string()
      .min(1)
      .optional()
      .describe('Country or locale, for example es.'),
    period: z
      .enum(['hour', 'day', 'week', 'month', 'year'])
      .optional()
      .describe('Recency filter. Not with `from` or `to`.'),
    from: searchDateSchema
      .optional()
      .describe(
        `First day of the results, included, such as "2026-11-01". Works alone or with \`to\`. ${DATE_FILTER_TYPES}`
      ),
    to: searchDateSchema
      .optional()
      .describe(
        `Last day of the results, included, such as "2026-11-30". Works alone or with \`from\`. ${DATE_FILTER_TYPES}`
      ),
    include: searchDomainsSchema
      .optional()
      .describe(
        `Only results from these domains: "github.com" or ["github.com", "news.ycombinator.com"]. ${DOMAIN_FILTER_TYPES}`
      ),
    exclude: searchDomainsSchema
      .optional()
      .describe(
        `No results from these domains: "gist.github.com" or ["gist.github.com", "reddit.com"]. ${DOMAIN_FILTER_TYPES}`
      ),
    html: booleanSchema
      .optional()
      .describe(
        'Also fetch the HTML of the first Google results page of the query and of every result, one more request each: set `limit`. The results page ignores the filters. A page that fails is `null`, with the error code in `htmlError`. When the answer is too long the pages are cut first, and each cut one has `htmlTruncated`.'
      ),
    markdown: booleanSchema
      .optional()
      .describe(
        'Also fetch the first Google results page of the query and every result as Markdown, one more request each: set `limit`. The results page ignores the filters. A page that fails is `null`, with the error code in `markdownError`. When the answer is too long the pages are cut first, and each cut one has `markdownTruncated`.'
      )
  })
  .strict()

const DEFAULT_SITEMAP_PAGES = 100
const MAX_SITEMAP_PAGES = 50_000

const pathPatternsSchema = jsonTextSchema(stringOrStringArraySchema)

export const sitemapInputSchema = baseSchema
  .extend({
    url: baseSchema.shape.url.describe(
      'URL of the site, with the protocol, for example https://example.com.'
    ),
    include: pathPatternsSchema
      .optional()
      .describe(
        'Only the pages with these paths, which start with `/` and where `*` matches anything: "/blog/*" or ["/blog/*", "/docs/*"].'
      ),
    exclude: pathPatternsSchema
      .optional()
      .describe(
        'Not the pages with these paths, as in `include`. It wins over `include`.'
      ),
    subdomains: booleanSchema
      .optional()
      .describe('true to list the pages of the subdomains too.'),
    limit: integerSchema(1, MAX_SITEMAP_PAGES)
      .default(DEFAULT_SITEMAP_PAGES)
      .describe(
        `Pages in this answer, ${DEFAULT_SITEMAP_PAGES} by default, about 3,000 tokens. A tool result has room for about 1,000.`
      ),
    cursor: z
      .string()
      .min(1)
      .optional()
      .describe(
        'The `cursor` of the last answer, unchanged, to read the next pages, with the same `url`, `include`, `exclude` and `subdomains`. Each call is one request.'
      ),
    force: browserSchema.force
  })
  .strict()

const DEFAULT_CRAWL_PAGE_SIZE = 10
const MAX_CRAWL_PAGES = 10_000
const MAX_CRAWL_DEPTH = 5

export const crawlInputSchema = baseSchema
  .extend({
    url: baseSchema.shape.url.describe(
      'URL of the site, with the protocol, for example https://example.com. On a site with no sitemap, only the pages it links to are read, unless you set `depth` to 2 or more.'
    ),
    limit: integerSchema(1, MAX_CRAWL_PAGES).describe(
      `The most pages to read, from 1 to ${MAX_CRAWL_PAGES.toLocaleString(
        'en-US'
      )}. Each one is a request of the user, so ask for no more than the task needs.`
    ),
    depth: integerSchema(1, MAX_CRAWL_DEPTH)
      .optional()
      .describe(
        `How many levels of links to follow, from 1 to ${MAX_CRAWL_DEPTH}, to pages of the same site under the path of \`url\`: 2 reads the page at \`url\`, the pages it links to, and the pages those link to, up to \`limit\`. \`include\` and \`exclude\` do not leave out the page at \`url\`. The pages of a sitemap count like it. A sitemap file as \`url\` is not read as a page and sets no path. Use it when the site has no sitemap, or when its sitemap misses pages. With no sitemap, 1 only adds the page at \`url\`, so set 2 or more. Leave it out to read only the listed pages.`
      ),
    ttl: stringOrNumberSchema
      .optional()
      .describe(
        'How long the pages can be read after the crawl ends, such as "7d": 24 hours without it, and about 30 days at most, or less on some plans. Only the one in the call that starts the crawl counts, so set it there when the user will come back to the pages later. It needs an API key.'
      ),
    include: sitemapInputSchema.shape.include,
    exclude: sitemapInputSchema.shape.exclude,
    markdown: booleanSchema
      .optional()
      .describe('true to also get the content of each page as Markdown.'),
    data: visualSchema.data.describe(
      'Your own fields of each page, as the `data` rules of a single page: { "price": { "selector": ".price", "attr": "text" } }.'
    ),
    meta: z
      .union([booleanSchema, metaConfigSchema])
      .optional()
      .describe(
        'false to leave out the metadata of each page (title, description, image...).'
      ),
    start: booleanSchema
      .optional()
      .describe(
        'false to only check or read the crawl of the same arguments: it never starts one, so it never pays for one. Leave it out in the first call.'
      ),
    pageSize: integerSchema(1, MAX_CRAWL_PAGES)
      .default(DEFAULT_CRAWL_PAGE_SIZE)
      .describe(
        `Pages in each answer once the crawl ended, ${DEFAULT_CRAWL_PAGE_SIZE} by default. It can change between calls. Each answer is one request: with metadata only, about 100 fit in a tool result.`
      ),
    cursor: z
      .string()
      .min(1)
      .optional()
      .describe(
        'The `cursor` of the last answer, unchanged, to read the next pages, with the other arguments as they were.'
      )
  })
  .strict()

const FUNCTION_KEY =
  'Microlink API key. Required for this tool; the free one works. Omit it to use the key saved by `microlink_login` or MICROLINK_API_KEY.'

const functionArgsSchema = objectLikeSchema(z.record(z.string(), z.unknown()))

export const functionInputSchema = baseSchema
  .extend(visualSchema)
  .extend({
    apiKey: optionalApiKey(FUNCTION_KEY),
    args: functionArgsSchema
      .optional()
      .describe(
        'Values handed to the function next to `page` and `url`, for example { "limit": 10 } for "({ page, limit }) => …". A value with the name of one of those takes its place. Any JSON value; they count towards the size of the code.'
      ),
    code: z
      .string()
      .min(1)
      .describe(
        'Function source, for example "async ({ page }) => page.title()".'
      )
  })
  .strict()

export const loadMetricsInputSchema = baseSchema
  .extend(browserSchema)
  .extend({ apiKey: optionalApiKey(FUNCTION_KEY) })
  .strict()

const MAX_AUDIT_PAGES = 50

const auditCursorSchema = objectLikeSchema(
  z
    .object({
      sitemaps: z.array(z.string().min(1)).optional(),
      skips: z.record(z.string(), z.number().int().nonnegative()).optional(),
      done: z.array(z.string().min(1)).optional(),
      skip: z.number().int().nonnegative().optional(),
      links: booleanSchema.optional(),
      foundPages: booleanSchema.optional()
    })
    .strict()
)

const SITE_FIELDS = {
  seo: {
    limit: integerSchema(1, MAX_AUDIT_PAGES)
      .optional()
      .describe(
        `\`audit\` only: pages to read in this call, up to ${MAX_AUDIT_PAGES}, the default.`
      ),
    cursor: auditCursorSchema
      .optional()
      .describe(
        '`audit` only: the `next` of the last answer, unchanged, to read the following pages. The audit is over when `next` is null; a sitemap with a `problem` was not read. When an answer is truncated, repeat that call with a lower `limit`.'
      )
  },
  x: {
    authToken: z
      .string()
      .min(1)
      .optional()
      .describe(
        '`tweets` and `profile` only: the `auth_token` cookie of the X session of the user, to read X as them. Use it only when the user gives it; never ask for it.'
      )
  }
}

function describeInputs (actions) {
  const inputs = Map.groupBy(
    Object.entries(actions),
    ([, { input }]) => input.label
  )
  return [...inputs]
    .map(([label, recipes]) => {
      const names = recipes.map(([action]) => `\`${action}\``).join(', ')
      const [[, { input }]] = recipes
      const scope = inputs.size > 1 ? `${names}: ` : ''
      return `${scope}${label}, for example ${input.example}`
    })
    .join('; ')
}

const { page: _page, ...SITE_RECIPES } = RECIPES

export { SITE_RECIPES }

const siteInputSchema = (site, fields) =>
  z
    .object({
      action: z.enum(Object.keys(SITE_RECIPES[site])).describe('What to get.'),
      url: z
        .string()
        .min(1)
        .describe(`${describeInputs(SITE_RECIPES[site])}.`),
      apiKey: baseSchema.shape.apiKey,
      force: browserSchema.force,
      ...fields
    })
    .strict()

export const recipeInputSchemas = Object.fromEntries(
  Object.keys(SITE_RECIPES).map(site => [
    site,
    siteInputSchema(site, SITE_FIELDS[site])
  ])
)

export const docsInputSchema = z
  .object({
    product: z
      .enum(DOC_PRODUCTS, {
        error: `Unknown product. Valid products: ${DOC_PRODUCTS.join(', ')}.`
      })
      .describe('Microlink product whose canonical parameter docs to fetch.')
  })
  .strict()

export const loginInputSchema = z
  .object({
    sessionId: z
      .string()
      .min(1)
      .optional()
      .describe(
        'Login id returned by a previous `microlink_login` call. Omit to start a new login.'
      ),
    key: z
      .string()
      .min(1)
      .optional()
      .describe(
        'When `state` is `choose`: the `label` or `maskedKey` of the API key to save.'
      )
  })
  .strict()
  .refine(input => input.key == null || input.sessionId != null, {
    message: '`key` needs the `sessionId` of the login that listed it.',
    path: ['key']
  })

export const listPlansInputSchema = z.object({}).strict()

export const createCheckoutSessionInputSchema = z
  .object({
    planId: z.string().min(1).describe('Plan id from `microlink_list_plans`.'),
    label: z
      .string()
      .min(1)
      .optional()
      .default('default')
      .describe('Label for the API key that checkout creates.'),
    idempotencyKey: z
      .string()
      .min(1)
      .max(255)
      .optional()
      .describe(
        'Stable idempotency key for this logical checkout call. Omit on the first call to generate one; reuse the returned value so a retry does not open a second Connect handshake.'
      )
  })
  .strict()

export const getCheckoutSessionInputSchema = z
  .object({
    sessionId: z
      .string()
      .min(1)
      .describe('Handshake id returned by `microlink_create_checkout_session`.')
  })
  .strict()

const EXPLICIT_API_KEY =
  'Microlink PRO API key. This server does not read a saved login or MICROLINK_API_KEY. Pass the key here, or omit it to use the free endpoint.'

const EXPLICIT_SEARCH_API_KEY =
  'Microlink API key. Required for this tool: Google search runs on the PRO endpoint. This server does not read a saved login or MICROLINK_API_KEY: pass the key here.'

const EXPLICIT_FUNCTION_API_KEY =
  'Microlink API key. Required for this tool; the free one works. This server does not read a saved login or MICROLINK_API_KEY: pass the key here.'

const EXPLICIT_REQUIRED_API_KEYS = new Map([
  [searchInputSchema, EXPLICIT_SEARCH_API_KEY],
  [functionInputSchema, EXPLICIT_FUNCTION_API_KEY],
  [loadMetricsInputSchema, EXPLICIT_FUNCTION_API_KEY]
])

const KEYLESS_REFINED_SCHEMAS = new Map([
  [
    markdownInputSchema,
    refuseTocWithChunk(markdownShapeSchema.omit({ apiKey: true }))
  ]
])

const EXPLICIT_REFINED_SCHEMAS = new Map([
  [
    markdownInputSchema,
    refuseTocWithChunk(
      markdownShapeSchema.omit({ apiKey: true }).extend({
        apiKey: optionalApiKey(EXPLICIT_API_KEY)
      })
    )
  ]
])

/**
 * The same input schema without the per-call `apiKey` property. Zod refuses
 * `.omit()` on refined objects, so those are rebuilt from their unrefined shape.
 */
export function withoutApiKey (schema) {
  const refined = KEYLESS_REFINED_SCHEMAS.get(schema)
  if (refined) return refined
  return 'apiKey' in schema.shape ? schema.omit({ apiKey: true }) : schema
}

export function withExplicitApiKey (schema) {
  const refined = EXPLICIT_REFINED_SCHEMAS.get(schema)
  if (refined) return refined
  if (!('apiKey' in schema.shape)) return schema
  const description = schema.shape.apiKey.description ?? ''
  const next =
    EXPLICIT_REQUIRED_API_KEYS.get(schema) ??
    (description.includes('microlink_login') ? EXPLICIT_API_KEY : null)
  if (!next) return schema
  return schema.omit({ apiKey: true }).extend({
    apiKey: optionalApiKey(next)
  })
}
