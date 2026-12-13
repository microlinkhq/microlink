import { metadataInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function metadata (server, settings) {
  return register(
    server,
    {
      name: 'microlink_metadata',
      description:
        'Normalized metadata from a public URL (`title`, `description`, `image`, `logo`, ...).',
      inputSchema: metadataInputSchema,
      invoke: urlMethod('metadata')
    },
    settings
  )
}
