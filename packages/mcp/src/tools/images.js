import { imagesInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function images (server, settings) {
  return register(
    server,
    {
      name: 'microlink_images',
      description: 'Every absolute image URL on the page.',
      inputSchema: imagesInputSchema,
      invoke: urlMethod('images')
    },
    settings
  )
}
