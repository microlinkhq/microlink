'use strict'

const createGoogleClient = require('@microlink/google')
const fn = require('@microlink/function')
const mql = require('@microlink/mql')

const { isPartial } = require('./sitemap')
const Crawl = require('./crawl')
const Paged = require('./paged')
const nestWebhook = require('./nest-webhook')

const CONTENT_KEYS = ['selector', 'selectorAll', 'type']

const MARKDOWN_KEYS = [
  ...CONTENT_KEYS,
  'exclude',
  'toc',
  'images',
  'links',
  'chunk'
]

const MARKDOWN_ONLY_KEYS = MARKDOWN_KEYS.filter(
  key => !CONTENT_KEYS.includes(key)
)

const COLLECTION_KEYS = ['selector', 'selectorAll', 'attr', 'type']

const PHONES_KEYS = [...COLLECTION_KEYS, 'country']

const SCREENSHOT_KEYS = [
  'fullPage',
  'type',
  'overlay',
  'element',
  'omitBackground',
  'optimizeForSpeed',
  'codeScheme',
  'animated',
  'palette',
  'quality'
]

const PDF_KEYS = [
  'format',
  'margin',
  'scale',
  'landscape',
  'pageRanges',
  'width',
  'height',
  'printBackground',
  'displayHeaderFooter',
  'headerTemplate',
  'footerTemplate',
  'preferCSSPageSize'
]

const EMBED_KEYS = ['maxWidth', 'maxHeight']

const LOGO_KEYS = ['square']

const BRAND_KEYS = ['logo', 'colors', 'typography', 'layout', 'components']

const LIGHTHOUSE_KEYS = ['onlyCategories', 'onlyAudits', 'skipAudits', 'output']

const SITEMAP_KEYS = ['include', 'exclude', 'subdomains', 'limit']

const SITEMAP_PAGES_PER_CALL = 50_000

const CRAWL_KEYS = ['include', 'exclude', 'limit', 'pageSize', 'start']

const CRAWL_CALL_TIMEOUT = 2 * 60_000

const CRAWL_WITHOUT_LIMIT = {
  status: 'fail',
  code: 'EINVALQUERY',
  message:
    '`limit` is required: the most pages to request, from 1 to 10,000. Each page is one request.'
}

const HTTP_KEYS = ['headers', 'signal', 'fetch']

const isEmpty = obj => Object.keys(obj).length === 0

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const isPlainObject = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const combine = (base, override) => {
  if (isPlainObject(override)) {
    const merged = isPlainObject(base) ? { ...base } : {}
    for (const [key, value] of Object.entries(override)) {
      const isSetting = value !== undefined && !UNSAFE_KEYS.has(key)
      if (isSetting) merged[key] = combine(merged[key], value)
    }
    return merged
  }
  if (override === true && isPlainObject(base)) return base
  return override
}

const nestPath = (path, value) =>
  path.reduceRight((nested, key) => ({ [key]: nested }), value)

const hasNoValue = value =>
  value == null ||
  (isPlainObject(value) && Object.values(value).every(hasNoValue))

const emptyChunkAsTrue = rule =>
  isPlainObject(rule.chunk) && hasNoValue(rule.chunk)
    ? { ...rule, chunk: true }
    : rule

const countryAsTypeOption = ({ country, ...rule }) =>
  country == null ? rule : { ...rule, type: ['phone', { country }] }

const create = (ctx = {}) => {
  const googleClient = createGoogleClient()
  const last = googleClient.last ?? {}
  const request = (
    url,
    options,
    got,
    pick,
    send = options?.detach ? mql.detached : mql
  ) => {
    const [requestUrl, requestOptions] = mql.getApiUrl(url, options, got)
    last.requestUrl = requestUrl
    last.requestOptions = requestOptions
    return send(url, options, got).then(result => {
      last.response = result.response
      if (!pick) return result
      return result.status === 'pending' ? undefined : pick(result)
    })
  }

  /**
   * Split the single options bag into the three destinations mql has:
   * `headers`, `signal` and `fetch` (HTTP layer, 3rd arg), `sub` (capability nested keys)
   * and `top` (top-level query params, 2nd arg). Client context is
   * merged first so per-call options can override it.
   */
  const route = (opts, nested = [], field, normalize = source => source) => {
    const top = {}
    let sub = {}
    let got
    const nestUnder = (path, value) => {
      if (!path.some(segment => UNSAFE_KEYS.has(segment))) {
        sub = combine(sub, nestPath(path, value))
      }
    }
    for (const source of [ctx, opts]) {
      for (const [key, value] of Object.entries(normalize(source ?? {}))) {
        const path = key.split('.')
        const [head, ...rest] = path
        if (head === field) {
          if (rest.length > 0) nestUnder(rest, value)
          else if (isPlainObject(value)) sub = combine(sub, value)
          continue
        }
        const isMarkdownDefault =
          source === ctx &&
          nested !== MARKDOWN_KEYS &&
          MARKDOWN_ONLY_KEYS.includes(path[0])
        if (isMarkdownDefault) continue
        if (HTTP_KEYS.includes(key)) {
          got = { ...got, [key]: value }
        } else if (!nested.includes(path[0])) {
          top[key] = value
        } else {
          nestUnder(path, value)
        }
      }
    }
    return { top, sub, got }
  }

  const content =
    (field, keys = CONTENT_KEYS, toRule = rule => rule) =>
      (url, options) => {
        const { top, sub, got } = route(options, keys)
        return request(
          url,
          {
            ...top,
            meta: false,
            data: { [field]: toRule({ attr: field, ...sub }) }
          },
          got,
          ({ data }) => data[field]
        )
      }

  const collection =
    (field, rule, keys = COLLECTION_KEYS, toRule = rule => rule) =>
      (url, options) => {
        const { top, sub, got } = route(options, keys)
        return request(
          url,
          { ...top, meta: false, data: { [field]: toRule({ ...rule, ...sub }) } },
          got,
          ({ data }) => data[field] ?? []
        )
      }

  const capability = (field, nested) => (url, options) => {
    const { top, sub, got } = route(options, nested, field)
    return request(
      url,
      { ...top, meta: false, [field]: isEmpty(sub) ? true : sub },
      got,
      ({ data }) => data[field]
    )
  }

  /* Primary media detection (`data.video` / `data.audio`). */
  const media = field => (url, options) => {
    const { top, got } = route(options)
    return request(
      url,
      { ...top, meta: false, [field]: true },
      got,
      ({ data }) => data[field]
    )
  }

  const client = {
    metadata: (url, options) => {
      const { top, got } = route(options)
      return request(url, top, got, ({ data }) => data)
    },
    logo: (url, options) => {
      const { top, sub, got } = route(options, LOGO_KEYS)
      return request(
        url,
        { ...top, meta: isEmpty(sub) ? true : { logo: sub } },
        got,
        ({ data }) => data.logo
      )
    },
    markdown: content('markdown', MARKDOWN_KEYS, emptyChunkAsTrue),
    html: content('html'),
    text: content('text'),
    video: media('video'),
    audio: media('audio'),
    links: collection('links', { selectorAll: 'a', attr: 'href', type: 'url' }),
    images: collection('images', {
      selectorAll: 'img',
      attr: 'src',
      type: 'url'
    }),
    videos: collection('videos', {
      selectorAll: ['video[src]', 'video source[src]'],
      attr: 'src',
      type: 'url'
    }),
    audios: collection('audios', {
      selectorAll: ['audio[src]', 'audio source[src]'],
      attr: 'src',
      type: 'url'
    }),
    emails: collection('emails', {
      selector: 'html',
      attr: 'html',
      type: 'email'
    }),
    phones: collection(
      'phones',
      { selector: 'body', type: 'phone' },
      PHONES_KEYS,
      countryAsTypeOption
    ),
    extract: (url, rules, options) => {
      const { top, got } = route(options)
      return request(
        url,
        { meta: false, ...top, data: rules },
        got,
        ({ data }) => data
      )
    },
    screenshot: capability('screenshot', SCREENSHOT_KEYS),
    pdf: capability('pdf', PDF_KEYS),
    brand: capability('brand', BRAND_KEYS),
    embed: (url, options) => {
      const { top, sub, got } = route(options, EMBED_KEYS)
      return request(
        url,
        { ...top, meta: false, iframe: isEmpty(sub) ? true : sub },
        got,
        ({ data }) => data.iframe
      )
    },
    network: (url, patterns, options) => {
      const { top, got } = route(options)
      return request(
        url,
        { ...top, meta: false, network: patterns ?? [] },
        got,
        ({ data }) => data.network
      )
    },
    sitemap: (url, options) => {
      const { top, sub, got } = route(
        options,
        SITEMAP_KEYS,
        'sitemap',
        nestWebhook
      )
      const { limit, ...filters } = sub
      const isWebhook = isPlainObject(top.detach)
      const optionsFor = ({ cursor, repeat }) => ({
        ...((cursor || repeat) && isWebhook && { detach: true }),
        ...(repeat && !top.detach && { force: true })
      })
      const limitFor = ({ limit, repeat }) => {
        if (!repeat || !top.detach) return limit
        const higher = limit + repeat
        return higher <= SITEMAP_PAGES_PER_CALL ? higher : limit - repeat
      }
      const firstPages = (answer, { limit }) =>
        answer?.pages.length > limit
          ? { ...answer, pages: answer.pages.slice(0, limit) }
          : answer
      return new Paged({
        items: 'pages',
        size: SITEMAP_PAGES_PER_CALL,
        limit,
        isPartial,
        ask: part => {
          const { repeat, ...query } = part
          return request(
            url,
            {
              ...top,
              ...optionsFor(part),
              meta: false,
              sitemap: { ...filters, ...query, limit: limitFor(part) }
            },
            got,
            ({ data }) => firstPages(data.sitemap, part)
          )
        }
      })
    },
    crawl: (url, options) => {
      const { top, sub, got } = route(options, CRAWL_KEYS, 'crawl', nestWebhook)
      const send = async part => {
        if (sub.limit === undefined || sub.limit === null) {
          throw new mql.MicrolinkError(CRAWL_WITHOUT_LIMIT)
        }
        return request(
          url,
          { ...top, crawl: { ...sub, ...part } },
          { ...got, retry: 0, timeout: CRAWL_CALL_TIMEOUT },
          undefined,
          mql
        )
      }
      return new Crawl({
        url,
        send,
        signal: got?.signal,
        isWebhook: Boolean(top.detach?.webhook)
      })
    },
    technologies: (url, options) => {
      const { top, got } = route(options)
      return request(
        url,
        {
          ...top,
          meta: false,
          insights: { technologies: true, lighthouse: false }
        },
        got,
        ({ data }) => data.insights.technologies
      )
    },
    lighthouse: (url, options) => {
      const { top, sub, got } = route(options, LIGHTHOUSE_KEYS)
      return request(
        url,
        {
          ...top,
          meta: false,
          insights: {
            technologies: false,
            lighthouse: isEmpty(sub) ? true : sub
          }
        },
        got,
        ({ data }) => data.insights.lighthouse
      )
    },
    search: (query, options) => {
      const { top, got } = route(options)
      return googleClient(query, { ...top, ...got })
    },
    function: async (url, code, options) => {
      const { top, got } = route(options)
      return request(
        url,
        { function: await fn.compress(code), meta: false, ...top },
        got,
        ({ data }) => data.function
      )
    }
  }

  Object.defineProperties(client, {
    last: { value: last },
    request: {
      value: (url, options) => {
        const { top, got } = route(options)
        return request(url, top, got)
      }
    },
    apiUrl: {
      value: (url, options) => {
        const { top, got } = route(options)
        return mql.getApiUrl(url, top, got)[0]
      }
    }
  })
  return client
}

module.exports = create
module.exports.MicrolinkError = mql.MicrolinkError
