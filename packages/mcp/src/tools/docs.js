import { load as loadProductDocs, products } from 'microlink.io/docs'

import { docsInputSchema } from '../schemas.js'
import { register } from './register.js'

const registeredProducts = (exclude = []) =>
  products.filter(product => !exclude.includes(`microlink_${product}`))

export function docs (server, settings) {
  return register(
    server,
    {
      name: 'microlink_docs',
      description: {
        local:
          'Canonical parameter docs for a Microlink product. Same markdown as `microlink <product> docs`.',
        remote:
          "Parameter docs for a Microlink product, covering the whole API. This server accepts only the parameters in each tool's input schema."
      },
      inputSchema: docsInputSchema(registeredProducts(settings?.exclude)),
      invoke: (_client, { product, fetch }) => loadProductDocs(product, fetch)
    },
    settings
  )
}
