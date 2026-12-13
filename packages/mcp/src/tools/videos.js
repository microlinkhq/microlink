import { videosInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function videos (server, settings) {
  return register(
    server,
    {
      name: 'microlink_videos',
      description:
        'Every video source URL on the page. For the primary playable video, use microlink_video.',
      inputSchema: videosInputSchema,
      invoke: urlMethod('videos')
    },
    settings
  )
}
