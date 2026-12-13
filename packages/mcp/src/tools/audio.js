import { audioInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function audio (server, settings) {
  return register(
    server,
    {
      name: 'microlink_audio',
      description:
        'Primary playable audio asset. For every audio URL on the page, use microlink_audios.',
      inputSchema: audioInputSchema,
      invoke: urlMethod('audio')
    },
    settings
  )
}
