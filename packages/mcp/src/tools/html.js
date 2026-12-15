import { htmlInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function html (server, settings) {
  return register(
    server,
    {
      name: 'microlink_html',
      description: 'Page HTML as a string.',
      inputSchema: htmlInputSchema,
      invoke: urlMethod('html')
    },
    settings
  )
}
