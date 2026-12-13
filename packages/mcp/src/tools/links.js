import { linksInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function links (server, settings) {
  return register(
    server,
    {
      name: 'microlink_links',
      description: 'Every absolute link URL on the page.',
      inputSchema: linksInputSchema,
      invoke: urlMethod('links')
    },
    settings
  )
}
