import { screenshotInputSchema } from '../schemas.js'
import { capabilityMethod, register } from './register.js'

export function screenshot (server, settings) {
  return register(
    server,
    {
      name: 'microlink_screenshot',
      description:
        'Capture a screenshot of a public URL. Returns a CDN asset (`url`, `type`, `width`, `height`, `size`).',
      inputSchema: screenshotInputSchema,
      invoke: capabilityMethod('screenshot', 'screenshot')
    },
    settings
  )
}
