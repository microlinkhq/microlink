import { getCheckoutSession } from '../dashboard-client.js'
import { getCheckoutSessionInputSchema } from '../schemas.js'
import { NON_DESTRUCTIVE_WRITE_ANNOTATIONS, register } from './register.js'

export function checkoutStatus (server) {
  register(
    server,
    'microlink_get_checkout_session',
    [
      'Poll a checkout started by `microlink_create_checkout_session`: `open`, `expired`, `paid`, or `ready`.',
      'While the human has not finished Connect, `state` is `open` and `connectUrl` is set.',
      'When `checkoutUrl` appears, give that to the human to pay; do not open or complete it.',
      'Keep polling until `ready`, or stop on `expired`.',
      '`paid` means payment succeeded while provisioning is still linking the API key.',
      '`ready` means the key is provisioned, and this poll saves it for this server.',
      'With `saved: true` (and `configPath`) later tool calls use it without MICROLINK_API_KEY.',
      'With `saved: false` (`reason: config_write_failed`) the key is not saved yet: follow `hint`, then poll again.',
      'A `ready` with no `saved` field means the dashboard has not handed over a usable key: poll again, and if it stays that way, call `microlink_login`.',
      'The API key secret is never returned.'
    ].join(' '),
    getCheckoutSessionInputSchema,
    (_client, input) => getCheckoutSession(input),
    NON_DESTRUCTIVE_WRITE_ANNOTATIONS
  )
}
