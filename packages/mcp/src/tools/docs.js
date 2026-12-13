import { load as loadProductDocs } from 'microlink.io/docs'

import { docsInputSchema } from '../schemas.js'
import { register } from './register.js'

export function docs (server, settings) {
  return register(
    server,
    {
      name: 'microlink_docs',
      description:
        'Canonical parameter docs for a Microlink product. Same markdown as `microlink <product> docs`.',
      inputSchema: docsInputSchema,
      invoke: (_client, { product, fetch }) => loadProductDocs(product, fetch)
    },
    settings
  )
}
