import { shareFields } from './fit-result.js'

const PAGE_RULES = {
  emails: { selector: 'html', attr: 'html', type: 'email' },
  links: {
    selectorAll: 'a',
    type: 'string',
    attr: {
      url: { selector: ':scope', attr: 'href', type: 'url' },
      text: { selector: ':scope', attr: 'text' }
    }
  },
  images: { selectorAll: 'img', attr: 'src', type: 'url' },
  videos: {
    selectorAll: ['video[src]', 'video source[src]'],
    attr: 'src',
    type: 'url'
  },
  audios: {
    selectorAll: ['audio[src]', 'audio source[src]'],
    attr: 'src',
    type: 'url'
  },
  text: { attr: 'text' },
  html: { attr: 'html' }
}

const METADATA_FIELDS = [
  'author',
  'date',
  'description',
  'image',
  'lang',
  'logo',
  'publisher',
  'title'
]

const LONG_TEXTS = ['text', 'html']

const OPTION_FIELDS = [
  'logo',
  'embed',
  'video',
  'audio',
  'insights',
  'palette',
  'ping',
  'function',
  'screenshot',
  'pdf',
  'iframe'
]

const PAGE_FIELDS = Object.keys(PAGE_RULES)

const isObject = value => value !== null && typeof value === 'object'

const isEmpty = value => Object.keys(value).length === 0

const pick = (object, keys) =>
  Object.fromEntries(keys.map(key => [key, object[key]]))

const omit = (object, keys) =>
  Object.fromEntries(
    Object.entries(object).filter(([key]) => !keys.includes(key))
  )

const mergeConfigs = (...options) => {
  const config = Object.assign({}, ...options.filter(isObject))
  return isEmpty(config) ? true : config
}

// The API answers an include list (`meta.logo=true`) with those fields alone and
// drops every other one asked for, so it gets the fields to leave out instead.
// Leaving out a field also drops the rule with its name.
function toMeta (meta, logo, ruleNames) {
  if (!logo && !isObject(meta)) return meta
  const choices = { ...(isObject(meta) && meta) }
  const isPicking = Object.values(choices).includes(true)
  if (logo) choices.logo = isObject(logo) ? mergeConfigs(logo) : true
  const isEverything = !isPicking && (meta === true || isObject(meta))
  const config = isEverything
    ? {}
    : Object.fromEntries(METADATA_FIELDS.map(field => [field, false]))
  for (const [field, choice] of Object.entries(choices)) {
    if (choice === true) delete config[field]
    else config[field] = choice
  }
  return mergeConfigs(omit(config, ruleNames))
}

const askedFields = input => PAGE_FIELDS.filter(field => input[field])

// Sent together, the API answers some of these options with the rule of the same
// name, and others with nothing.
function withoutTakenNames (data = {}, options) {
  if (options.embed && Object.hasOwn(data, 'iframe')) {
    throw new TypeError(
      'Rename the `iframe` rule of `data`: `embed` uses that name.'
    )
  }
  return omit(
    data,
    OPTION_FIELDS.filter(field => options[field])
  )
}

/** The rules and options of one API request that reads every field asked for. */
export function toPageRequest ({ data, ...input }) {
  const { meta, logo, embed, ...rest } = input
  const options = omit(rest, PAGE_FIELDS)
  const rules = {
    ...withoutTakenNames(data, input),
    ...pick(PAGE_RULES, askedFields(input))
  }
  const metadata = toMeta(meta, logo, Object.keys(rules))
  if (metadata !== undefined) options.meta = metadata
  if (embed) options.iframe = mergeConfigs(options.iframe, embed)
  return { rules: isEmpty(rules) ? undefined : rules, options }
}

function uniqueLinks (links) {
  const textByUrl = new Map()
  for (const { url, text } of links) {
    if (url && !textByUrl.get(url)) textByUrl.set(url, text ?? null)
  }
  return [...textByUrl].map(([url, text]) => ({ url, text }))
}

const toField = (field, value) => {
  if (LONG_TEXTS.includes(field)) return value ?? null
  return field === 'links' ? uniqueLinks(value ?? []) : value ?? []
}

/** What the caller asked for, from the answer to that request. */
export function toPageResult (answer, { logo, embed, iframe, ...input }) {
  const fields = askedFields(input)
  if (fields.length === 0 && !logo && !embed) return answer

  const result = embed && !iframe ? omit(answer, ['iframe']) : { ...answer }
  if (embed) result.embed = answer.iframe ?? null
  if (logo) result.logo = answer.logo ?? null
  for (const field of fields) {
    result[field] = toField(field, answer[field])
  }
  return shareFields(result)
}
