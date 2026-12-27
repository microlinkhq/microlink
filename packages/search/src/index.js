'use strict'

const mql = require('@microlink/mql')

const DOMAIN = 'microlink.google'

const FILTERS = ['from', 'to', 'include', 'exclude']

const buildPath = (query, limit, location) =>
  [encodeURIComponent(query).replace(/%20/g, '+'), limit, location]
    .filter(v => v !== undefined)
    .join('/')

const appendFilters = (searchParams, filters) => {
  for (const name of FILTERS) {
    for (const value of [filters[name] ?? []].flat()) {
      searchParams.append(name, value)
    }
  }
}

const buildUrl = (
  query,
  { limit, location, type, period, page, ...filters } = {}
) => {
  const url = new URL(`https://${DOMAIN}/${buildPath(query, limit, location)}`)
  if (type) url.searchParams.set('type', type)
  if (period) url.searchParams.set('period', period)
  appendFilters(url.searchParams, filters)
  if (page > 1) url.searchParams.set('page', String(page))
  return url
}

const resultUrl = result => result.url

const splitHttpOptions = ({ headers, signal, fetch, ...mqlOpts }) => ({
  mqlOpts,
  httpOpts: {
    ...(headers !== undefined && { headers }),
    ...(signal !== undefined && { signal }),
    ...(fetch !== undefined && { fetch })
  }
})

const send = (url, { mqlOpts, httpOpts }, extra) =>
  (mqlOpts.detach ? mql.detached : mql)(url, { ...mqlOpts, ...extra }, httpOpts)

const fetchDataField = async (url, opts, field, attr) => {
  const { data } = await send(url, opts, { data: { [field]: { attr } } })
  return data?.[field]
}

const fetchPage = async (url, opts, page, query, last) => {
  if (page > 1) url.searchParams.set('page', String(page))
  else url.searchParams.delete('page')
  const { data, response, status } = await send(url.toString(), opts)
  last.response = response
  if (status === 'pending') return
  const { results, ...extra } = data

  return {
    ...extra,
    html: () =>
      fetchDataField(
        `https://www.google.com/search?q=${encodeURIComponent(query)}`,
        opts,
        'content',
        'html'
      ),
    markdown: () =>
      fetchDataField(
        `https://www.google.com/search?q=${encodeURIComponent(query)}`,
        opts,
        'markdown',
        'markdown'
      ),
    results: results.map(result => {
      const url = resultUrl(result)
      return {
        ...result,
        ...(url && {
          html: () => fetchDataField(url, opts, 'content', 'html'),
          markdown: () => fetchDataField(url, opts, 'markdown', 'markdown')
        })
      }
    }),
    next: () => fetchPage(new URL(url.toString()), opts, page + 1, query, last)
  }
}

const resolve = async (item, key) => {
  if (typeof item[key] === 'function') item[key] = await item[key]()
}

const createGoogleClient = ctxOpts => {
  const last = {}
  const client = async (
    query,
    {
      limit,
      location,
      type,
      period,
      from,
      to,
      include,
      exclude,
      html,
      markdown,
      page = 1,
      ...opts
    } = {}
  ) => {
    const url = buildUrl(query, {
      limit,
      location,
      type,
      period,
      from,
      to,
      include,
      exclude,
      page
    })
    const result = await fetchPage(
      url,
      splitHttpOptions({ ...ctxOpts, ...opts }),
      page,
      query,
      last
    )
    if (!result) return
    if (html) {
      await resolve(result, 'html')
      await Promise.all(result.results.map(item => resolve(item, 'html')))
    }
    if (markdown) {
      await resolve(result, 'markdown')
      await Promise.all(result.results.map(item => resolve(item, 'markdown')))
    }
    return result
  }
  Object.defineProperty(client, 'last', { value: last })
  return client
}

module.exports = createGoogleClient
module.exports.buildPath = buildPath
module.exports.buildUrl = buildUrl
module.exports.DOMAIN = DOMAIN
