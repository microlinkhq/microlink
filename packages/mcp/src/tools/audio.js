import { audioInputSchema } from '../schemas.js'
import { register, urlMethod } from './register.js'

export function audio (server, settings) {
  return register(
    server,
    {
      name: 'microlink_audio',
      description: 'Primary playable audio asset.',
      inputSchema: audioInputSchema,
      invoke: urlMethod('audio')
    },
    settings
  )
}
