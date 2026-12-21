import { expectError, expectType } from 'tsd'
import create from '../src/index.js'
import { RECIPES, SEO_CRAWLERS, runRecipe } from '../src/recipes/index.js'
import type { AuditBatch } from '../src/recipes/index.js'

const client = create({ apiKey: 'MyApiToken' })

expectType<string>(RECIPES.x.tweet.input.example)
expectType<Promise<unknown>>(runRecipe(client, 'x', 'tweet', '20'))
expectType<Promise<AuditBatch>>(
  runRecipe(client, 'seo', 'audit', 'https://example.com', { limit: 10 })
)
expectType<boolean | undefined>(SEO_CRAWLERS[0].controlOnly)
runRecipe(client, 'x', 'profile', '@microlinkhq', { authToken: 'token' })
runRecipe(client, 'github', 'screenshot', 'a/b', { force: true })
expectError(runRecipe(client, 'x', 'transcript', '20'))
expectError(runRecipe(client, 'nope', 'tweet', '20'))
