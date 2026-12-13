import { functionInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function fn (server, settings) {
  return register(
    server,
    {
      name: 'microlink_function',
      description:
        "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`.",
      inputSchema: functionInputSchema,
      invoke: (client, { url, code, ...options }) =>
        client.function(url, code, options),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
