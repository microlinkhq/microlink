import { emailsInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function emails (server, settings) {
  return register(
    server,
    {
      name: 'microlink_emails',
      description: 'Every email address on the page.',
      inputSchema: emailsInputSchema,
      invoke: urlMethod('emails')
    },
    settings
  )
}
