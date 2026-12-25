import { expectType } from 'tsd'
import { ACTIONS, createParser, parse, type Prompt } from '../src/index.js'

expectType<Prompt>(parse('get html of a.com'))

const parseWith = createParser({
  actions: ACTIONS,
  fallback: ({ url }) => (url ? 'markdown' : 'search')
})
expectType<string>(parseWith('get html').action)
