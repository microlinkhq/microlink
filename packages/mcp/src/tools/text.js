import { textInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function text (server, settings) {
  return register(
    server,
    {
      name: 'microlink_text',
      description:
        'Readable page text as a string. For custom CSS/MQL fields, use microlink_extract.',
      inputSchema: textInputSchema,
      invoke: urlMethod('text')
    },
    settings
  )
}
