import { isWithinLimit, shareFields } from './fit-result.js'

const PAGE_RULES = {
  emails: { selector: 'html', attr: 'html', type: 'email' },
  phones: { selector: 'body', type: 'phone' },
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

export const OPTION_FIELDS = [
  'logo',
  'embed',
  'video',
  'audio',
  'insights',
  'function',
  'screenshot',
  'pdf',
  'iframe',
  'network'
]

export const PAGE_FIELDS = Object.keys(PAGE_RULES)

const isObject = value => typeof value === 'object'

const isEmpty = value => Object.keys(value).length === 0

const omit = (object, keys) =>
  Object.fromEntries(
    Object.entries(object).filter(([key]) => !keys.includes(key))
  )

const mergeConfigs = (...options) => {
  const config = Object.assign({}, ...options)
  return isEmpty(config) ? true : config
}

// The API picks only fields set to `true`, which `logo: { square: true }` is not,
// so the other fields are left out by name. That also drops a rule with its name.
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

const toRule = (rule, option) =>
  isEmpty(option) ? rule : { ...rule, type: [rule.type, option] }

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
  if (input.function && input.network) {
    throw new TypeError(
      'Send `network` in a call without `function`: together, the function gets the patterns and no response comes back.'
    )
  }
  const { meta, logo, embed, ...rest } = input
  const options = omit(rest, PAGE_FIELDS)
  const rules = {
    ...withoutTakenNames(data, input),
    ...Object.fromEntries(
      askedFields(input).map(field => [
        field,
        toRule(PAGE_RULES[field], input[field])
      ])
    )
  }
  const metadata = toMeta(meta, logo, Object.keys(rules))
  if (metadata !== undefined) options.meta = metadata
  if (embed) options.iframe = mergeConfigs(options.iframe, embed)
  return { rules, options }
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

const bodyField = index => `network.${index}.body`
const toFlag = field => `${field}Truncated`

const hasBody = ({ body }) => body !== null

// Each body is a field of its own while the space is shared, at the depth it has
// in the answer, so a long one is cut without dropping the other responses.
function shareWithBodies (answer) {
  if (isWithinLimit(answer)) return answer

  const { network, ...result } = answer
  const bodies = network.flatMap((response, index) =>
    hasBody(response) ? [[bodyField(index), [{ body: response.body }]]] : []
  )
  const withoutBody = response =>
    hasBody(response) ? omit(response, ['body']) : response
  const shared = shareFields(
    {
      ...result,
      network: network.map(withoutBody),
      ...Object.fromEntries(bodies)
    },
    'network'
  )
  const withBody = (response, index) => {
    const [cut] = shared[bodyField(index)] ?? []
    const isCut = shared[toFlag(bodyField(index))]
    return {
      ...response,
      body: cut?.body ?? null,
      ...(isCut && { bodyTruncated: true })
    }
  }
  const bodyKeys = bodies.flatMap(([field]) => [field, toFlag(field)])
  return {
    ...omit(shared, bodyKeys),
    network: shared.network?.map(withBody) ?? null
  }
}

/** What the caller asked for, from the answer to that request. */
export function toPageResult (answer, { logo, embed, iframe, ...input }) {
  const fields = askedFields(input)
  const { network } = input
  if (fields.length === 0 && !logo && !embed && !network) return answer

  const result = embed && !iframe ? omit(answer, ['iframe']) : { ...answer }
  if (embed) result.embed = answer.iframe ?? null
  if (logo) result.logo = answer.logo ?? null
  for (const field of fields) {
    result[field] = toField(field, answer[field])
  }
  return network
    ? shareWithBodies({ ...result, network: answer.network ?? [] })
    : shareFields(result)
}
