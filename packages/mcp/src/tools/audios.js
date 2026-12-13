import { audiosInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function audios (server, settings) {
  return register(
    server,
    {
      name: 'microlink_audios',
      description:
        'Every audio source URL on the page. For the primary playable audio, use microlink_audio.',
      inputSchema: audiosInputSchema,
      invoke: urlMethod('audios')
    },
    settings
  )
}
