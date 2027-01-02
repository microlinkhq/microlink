import { createParser as createParserWith } from './core.js'
import model from './model.js'

export { ACTIONS, withoutUrl } from './core.js'

export const createParser = options => createParserWith({ model, ...options })

export const parse = createParser()
