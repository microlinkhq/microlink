import { toPageRequest, toPageResult } from '../page-fields.js'
import { PRODUCT_RULE } from '../product-rule.js'
import { extractInputSchema } from '../schemas.js'
import { withShelfPrices } from '../shelf-price.js'
import { readData, register } from './register.js'

const rulesFor = (data, product) =>
  product ? { ...data, product: { evaluate: PRODUCT_RULE } } : data

async function readPage (client, { url, data, product, ...input }, warn) {
  const { rules, options } = toPageRequest({
    ...input,
    data: rulesFor(data, product)
  })
  const answer = await readData(
    client,
    url,
    { meta: false, ...options, data: rules },
    warn
  )
  if (!answer) return answer
  return toPageResult(
    product ? { ...answer, product: withShelfPrices(answer.product) } : answer,
    input
  )
}

export function extract (server, settings) {
  return register(
    server,
    {
      name: 'microlink_extract',
      description:
        'Every field you need from a page, in one request: `emails`, `phones` (set `country` to also find local numbers), `links`, `images`, `videos`, `audios`, `text`, `html`, `logo`, `embed` (the player of a video, song or post), the primary `video` or `audio`, the technologies it is built with (`insights`), metadata (`meta`), a screenshot, a PDF, or the JSON it loads in the background (`network`, URL patterns). `data` adds your own fields with CSS selectors. With `product: true`, returns `product`: the name, sku and offers (price, currency, stock) of the product on the page. Ask for all of them in the same call. For the content of a page to read, Markdown is shorter than `text` or `html`. Inside `evaluate` or a `type` function, write `catch {` with no binding: the API firewall blocks a catch with a binding such as `catch (err) {`.',
      inputSchema: extractInputSchema,
      invoke: readPage
    },
    settings
  )
}
