import { functionInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function fn (server, settings) {
  return register(
    server,
    {
      name: 'microlink_function',
      description: {
        local:
          settings?.headerApiKey === false
            ? "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`. Requires an API key passed as `apiKey`; the free one works (https://dashboard.microlink.io/signup). This server does not read a saved login or MICROLINK_API_KEY."
            : "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`. Requires an API key from `apiKey`, a saved login, or MICROLINK_API_KEY; the free one works. With none of them, call `microlink_login` (existing account) or tell the user to sign up for a free key at https://dashboard.microlink.io/signup.",
        remote:
          "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`. Runs on the API keys of the signed-in Microlink account."
      },
      inputSchema: functionInputSchema,
      invoke: (client, { url, code, args, ...options }) =>
        client.function(url, code, { ...args, ...options }),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
