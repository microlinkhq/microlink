import { embedInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function embed (server, settings) {
  return register(
    server,
    {
      name: 'microlink_embed',
      description:
        'oEmbed iframe for a URL (`{ html, scripts }`). Null when none is found.',
      inputSchema: embedInputSchema,
      invoke: urlMethod('embed')
    },
    settings
  )
}
