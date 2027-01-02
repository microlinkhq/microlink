import { expectError, expectType } from 'tsd'
import { ACTIONS, createParser, parse, type Prompt } from '../src/index.js'
import { createParser as createCoreParser } from '../src/core.js'
import model from '../src/model.js'

expectType<Prompt>(parse('get html of a.com'))
expectType<number>(parse('get html of a.com').confidence)
expectType<boolean>(parse('get html of a.com').sure)

const parseWith = createParser({
  actions: ACTIONS,
  fallback: ({ url }) => (url ? 'markdown' : 'search')
})
expectType<string>(parseWith('get html').action)

expectType<Prompt>(createCoreParser()('get html'))
expectType<Prompt>(createCoreParser({ model })('get html'))
expectError(createParser({ model }))
