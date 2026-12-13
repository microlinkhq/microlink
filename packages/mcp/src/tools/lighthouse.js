import { lighthouseInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function lighthouse (server, settings) {
  return register(
    server,
    {
      name: 'microlink_lighthouse',
      description: 'Google Lighthouse report for a public URL.',
      inputSchema: lighthouseInputSchema,
      invoke: urlMethod('lighthouse')
    },
    settings
  )
}
