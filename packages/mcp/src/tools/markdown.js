import { markdownInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function markdown (server, settings) {
  return register(
    server,
    {
      name: 'microlink_markdown',
      description:
        'Page content as Markdown, or with chunk a list of { text, tokens, headings } ready to embed. For custom CSS/MQL fields, use microlink_extract.',
      inputSchema: markdownInputSchema,
      invoke: urlMethod('markdown')
    },
    settings
  )
}
