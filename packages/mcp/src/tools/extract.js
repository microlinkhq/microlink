import { extractInputSchema } from '../schemas.js'
import { register } from './register.js'

export function extract (server, settings) {
  return register(
    server,
    {
      name: 'microlink_extract',
      description: {
        local:
          'Custom MQL data rules on a URL. Not full-page markdown/html/text. Can attach screenshot/pdf/insights on the same request. Inside `evaluate`, write `catch {` with no binding: the API firewall blocks a catch with a binding such as `catch (err) {`.',
        remote:
          'Custom MQL data rules on a URL: CSS selectors with an attribute and a type. Not full-page markdown/html/text. Can attach screenshot/pdf/insights on the same request.'
      },
      inputSchema: extractInputSchema,
      invoke: (client, { url, data, ...options }) =>
        client.extract(url, data ?? {}, options)
    },
    settings
  )
}
