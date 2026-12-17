import { PRODUCT_RULE } from '../product-rule.js'
import { extractInputSchema } from '../schemas.js'
import { withShelfPrices } from '../shelf-price.js'
import { register } from './register.js'

const rulesFor = (data, product) =>
  product ? { ...data, product: { evaluate: PRODUCT_RULE } } : data ?? {}

export function extract (server, settings) {
  return register(
    server,
    {
      name: 'microlink_extract',
      description:
        'Custom MQL data rules on a URL. Not full-page markdown/html/text. Can attach screenshot/pdf/insights on the same request. With `product: true`, returns `product`: the name, sku and offers (price, currency, stock) of the product on the page. Inside `evaluate`, write `catch {` with no binding: the API firewall blocks a catch with a binding such as `catch (err) {`.',
      inputSchema: extractInputSchema,
      invoke: async (client, { url, data, product, ...options }) => {
        const result = await client.extract(
          url,
          rulesFor(data, product),
          options
        )
        return product && result?.product
          ? { ...result, product: withShelfPrices(result.product) }
          : result
      }
    },
    settings
  )
}
