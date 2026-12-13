import { listPlans } from '../dashboard-client.js'
import { listPlansInputSchema } from '../schemas.js'
import { register } from './register.js'

export function plans (server, settings) {
  return register(
    server,
    {
      name: 'microlink_list_plans',
      description: {
        local:
          'List the Microlink plans available to a new customer. Use an `id` from this result as `planId` in `microlink_create_checkout_session`.',
        remote:
          'List the Microlink plans and their quotas. To change plan, the user upgrades at https://dashboard.microlink.io/plans.'
      },
      inputSchema: listPlansInputSchema,
      invoke: (_client, { fetch }) => listPlans({ fetch })
    },
    settings
  )
}
