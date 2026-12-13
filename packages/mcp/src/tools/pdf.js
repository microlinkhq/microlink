import { pdfInputSchema } from '../schemas.js'
import { capabilityMethod, register } from './register.js'

export function pdf (server, settings) {
  return register(
    server,
    {
      name: 'microlink_pdf',
      description:
        'Generate a PDF of a public URL. Returns a CDN asset (`url`, `type`, `size`).',
      inputSchema: pdfInputSchema,
      invoke: capabilityMethod('pdf', 'pdf')
    },
    settings
  )
}
