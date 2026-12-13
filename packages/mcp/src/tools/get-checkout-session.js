import { getCheckoutSession } from '../dashboard-client.js'
import { getCheckoutSessionInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function checkoutStatus (server, settings) {
  return register(
    server,
    {
      name: 'microlink_get_checkout_session',
      description: [
        'Poll a checkout started by `microlink_create_checkout_session`: `open`, `expired`, `paid`, or `ready`.',
        'While the human has not finished Connect, `state` is `open` and `connectUrl` is set.',
        'When `checkoutUrl` appears, give that to the human to pay; do not open or complete it.',
        'Keep polling until `ready`, or stop on `expired`.',
        '`paid` means payment succeeded while provisioning is still linking the API key.',
        settings?.headerApiKey === false
          ? '`ready` means the key is provisioned, and this poll saves it for the `microlink` CLI. This server does not read a saved login or MICROLINK_API_KEY: pass `apiKey` on later calls.'
          : '`ready` means the key is provisioned, and this poll saves it for this server.',
        settings?.headerApiKey === false
          ? 'With `saved: true` (and `configPath`) the CLI can use it. This server still needs `apiKey` on later calls.'
          : 'With `saved: true` (and `configPath`) later tool calls use it without MICROLINK_API_KEY.',
        'With `saved: false` (`reason: config_write_failed`) the key is not saved yet: follow `hint`, then poll again.',
        settings?.headerApiKey === false
          ? 'A `ready` with no `saved` field means the dashboard has not handed over a usable key: poll again, and if it stays that way, pass `apiKey` once the human has a key.'
          : 'A `ready` with no `saved` field means the dashboard has not handed over a usable key: poll again, and if it stays that way, call `microlink_login`.',
        'The API key secret is never returned.'
      ].join(' '),
      inputSchema: getCheckoutSessionInputSchema,
      invoke: (_client, input) => getCheckoutSession(input),
      annotations: NON_DESTRUCTIVE_WRITE_ANNOTATIONS
    },
    settings
  )
}
