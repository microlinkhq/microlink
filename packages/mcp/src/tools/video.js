import { videoInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function video (server, settings) {
  return register(
    server,
    {
      name: 'microlink_video',
      description:
        'Primary playable video asset. For every video URL on the page, use microlink_videos.',
      inputSchema: videoInputSchema,
      invoke: urlMethod('video')
    },
    settings
  )
}
