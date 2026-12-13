import { technologiesInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function technologies (server, settings) {
  return register(
    server,
    {
      name: 'microlink_technologies',
      description: 'Detected tech stack (Wappalyzer) for a public URL.',
      inputSchema: technologiesInputSchema,
      invoke: urlMethod('technologies')
    },
    settings
  )
}
