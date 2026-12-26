import { functionInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

/**
 * Sent as query parameters, arguments would share names with the options of the
 * request, and the API renames and casts them.
 */
const withArgs = (code, args) =>
  args === undefined
    ? code
    : `scope => { const run = ${code}\n; return run({ ...scope, ...JSON.parse(${JSON.stringify(
      JSON.stringify(args)
    )}) }) }`

export function fn (server, settings) {
  return register(
    server,
    {
      name: 'microlink_function',
      description: {
        local:
          settings?.headerApiKey === false
            ? "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`. Requires an API key passed as `apiKey`; the free one works (https://dashboard.microlink.io/signup). This server does not read a saved login or MICROLINK_API_KEY."
            : "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`. Call it first, without signing in: it uses the API key of `apiKey`, a saved login, or MICROLINK_API_KEY, and you cannot see whether one is saved. Only when it answers that the key is missing or invalid, call `microlink_login` (existing account) or tell the user to sign up for a free key, which works, at https://dashboard.microlink.io/signup.",
        remote:
          "Run JavaScript against a URL in Microlink's browser sandbox. Pass `code`; returns `{ isFulfilled, value }`. Runs on the API keys of the signed-in Microlink account."
      },
      inputSchema: functionInputSchema,
      invoke: (client, { url, code, args, ...options }) =>
        client.function(url, withArgs(code, args), options),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
