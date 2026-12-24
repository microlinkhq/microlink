import { expectType } from 'tsd'
import { ACTIONS, createParser, parse, type Prompt } from '../src/index.js'

expectType<Prompt>(parse('get html of a.com'))

const parseWith = createParser<'markdown' | 'search'>({
  actions: ACTIONS,
  fallback: ({ url }) => (url ? 'markdown' : 'search')
})
expectType<'markdown' | 'search'>(parseWith('a.com').action)
