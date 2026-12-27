import { login } from '../dashboard-login.js'
import { loginInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function signIn (server, settings) {
  return register(
    server,
    {
      name: 'microlink_login',
      description: [
        ...(settings?.headerApiKey === false
          ? [
              'Sign in to the Microlink dashboard and save an API key for the `microlink` CLI.',
              'This server does not read a saved login or MICROLINK_API_KEY, and the secret is never returned, so this tool cannot supply `apiKey` for a later call.',
              'Pass `apiKey` the human already has. Do not use this tool to recover from `EAUTH` or to feed `microlink_search` or `microlink_function`.'
            ]
          : [
              'Sign in to the Microlink dashboard and save an API key for this server, so no MICROLINK_API_KEY is needed.',
              'Use it after a tool answers that its API key is missing or invalid (`EAUTH`), when the free daily quota is spent and the human already has a key, or when the human asks to sign in. `microlink_search`, `microlink_function`, `microlink_load_metrics`, `microlink_seo`, `network` in `microlink_extract`, and some actions of `microlink_x` need a key: never call this before trying them, since a key may be saved already and you cannot see it.'
            ]),
        'Call it without arguments: it returns `sessionId` and `connectUrl`. Give `connectUrl` to the human on the machine running this server; do not open it.',
        'They sign in, and the dashboard calls back to this machine (the same Connect handshake as `microlink login`).',
        'Then call it again with `sessionId` until `state` is `ready` (or stop on `expired`).',
        'If `state` is `choose`, the account has several keys: ask the human which one, then call it with `sessionId` and `key` set to its `label` or `maskedKey`.',
        ...(settings?.headerApiKey === false
          ? [
              'On `ready` the key is saved for the CLI only. Later tool calls still need `apiKey`.'
            ]
          : [
              'On `ready` the key is saved to the Microlink config file shared with the `microlink` CLI, and every later tool call uses it. Retry the call that failed.',
              'The API key secret is never returned. No account yet: a free key is dashboard Sign up at https://dashboard.microlink.io/signup; a paid one comes from the checkout tools.'
            ])
      ].join(' '),
      inputSchema: loginInputSchema,
      invoke: (_client, { sessionId, key }) => login({ sessionId, key }),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
