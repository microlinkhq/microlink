import { brandInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function brand (server, settings) {
  return register(
    server,
    {
      name: 'microlink_brand',
      description:
        'Design of a public URL: `logo`, `colors`, `typography`, `layout` and `components`, each skipped when set to false. Null when the URL is not HTML.',
      inputSchema: brandInputSchema,
      invoke: urlMethod('brand')
    },
    settings
  )
}
