import { runRecipe } from 'microlink.io/recipes'

import { loadMetricsInputSchema } from '../schemas.js'
import { register } from './register.js'

const DESCRIPTION =
  'How a page loads in a real browser: `requests`, `transferSize` and `resourcesSize` in bytes, and `ttfb`, `fcp`, `domContentLoaded` and `loadEventEnd` in milliseconds.'

export function loadMetrics (server, settings) {
  return register(
    server,
    {
      name: 'microlink_load_metrics',
      docs: 'function',
      description: {
        local: `${DESCRIPTION} Requires an API key; the free one works.`,
        remote: DESCRIPTION
      },
      inputSchema: loadMetricsInputSchema,
      invoke: (client, { url, ...options }) =>
        runRecipe(client, 'page', 'loadMetrics', url, options)
    },
    settings
  )
}
