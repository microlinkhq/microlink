import { createCheckoutSession } from '../dashboard-client.js'
import { createCheckoutSessionInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function checkoutCreate (server, settings) {
  return register(
    server,
    {
      name: 'microlink_create_checkout_session',
      description: [
        'Create a paid Microlink Checkout Session for a `planId` from `microlink_list_plans`.',
        'The signed-in dashboard account is billed. An existing subscription gets an extra key.',
        'Returns `connectUrl`. Give that to the human on the machine running this server; do not open it.',
        'They sign in, and the dashboard calls back to this machine (the same Connect handshake as `microlink buy`).',
        'A free development key is dashboard Sign up at https://dashboard.microlink.io/signup, not this tool.',
        'Then poll `microlink_get_checkout_session` with `sessionId`. When `checkoutUrl` appears, give that to the human to pay; do not open or complete it.',
        'Keep polling until `state` is `ready` (or stop on `expired`).',
        'Reuse the returned `idempotencyKey` when retrying this logical call. `email` is not accepted.',
        settings?.headerApiKey === false
          ? 'When the session is `ready`, `microlink_get_checkout_session` saves the new API key for the `microlink` CLI and reports `saved: true`. This server does not read a saved login or MICROLINK_API_KEY: pass `apiKey` on later calls. On `saved: false`, follow its `hint`. The secret is never returned.'
          : 'When the session is `ready`, `microlink_get_checkout_session` saves the new API key for this server (and the `microlink` CLI) and reports `saved: true`; on `saved: false`, follow its `hint`. The secret is never returned.'
      ].join(' '),
      inputSchema: createCheckoutSessionInputSchema,
      invoke: (_client, input) => createCheckoutSession(input),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
