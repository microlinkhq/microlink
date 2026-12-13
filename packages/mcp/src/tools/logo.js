import { logoInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function logo (server, settings) {
  return register(
    server,
    {
      name: 'microlink_logo',
      description:
        'Brand logo of a public URL as an asset. Null when none is detected.',
      inputSchema: logoInputSchema,
      invoke: urlMethod('logo')
    },
    settings
  )
}
