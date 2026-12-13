import { login } from '../dashboard-login.js'
import { loginInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function signIn (server, settings) {
  return register(
    server,
    {
      name: 'microlink_login',
      description: [
        'Sign in to the Microlink dashboard and save an API key for this server, so no MICROLINK_API_KEY is needed.',
        'Use it when a tool fails with `EAUTH` (invalid API key), when `microlink_search` needs a key, or when the human already has a Microlink account.',
        'Call it without arguments: it returns `sessionId` and `connectUrl`. Give `connectUrl` to the human on the machine running this server; do not open it.',
        'They sign in, and the dashboard calls back to this machine (the same Connect handshake as `microlink login`).',
        'Then call it again with `sessionId` until `state` is `ready` (or stop on `expired`).',
        'If `state` is `choose`, the account has several keys: ask the human which one, then call it with `sessionId` and `key` set to its `label` or `maskedKey`.',
        settings?.headerApiKey === false
          ? 'On `ready` the key is saved to the Microlink config file shared with the `microlink` CLI. This server does not read a saved login or MICROLINK_API_KEY: pass `apiKey` on later calls.'
          : 'On `ready` the key is saved to the Microlink config file shared with the `microlink` CLI, and every later tool call uses it. Retry the call that failed.',
        'The API key secret is never returned. No account yet: a free key is dashboard Sign up at https://dashboard.microlink.io/signup; a paid one comes from the checkout tools.'
      ].join(' '),
      inputSchema: loginInputSchema,
      invoke: (_client, { sessionId, key }) => login({ sessionId, key }),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
