import { expectError, expectType } from 'tsd'
import create from '../src/index.js'
import {
  RECIPES,
  SEO_CRAWLERS,
  SEO_LIMITS,
  runRecipe
} from '../src/recipes/index.js'
import type { AuditBatch } from '../src/recipes/index.js'

const client = create({ apiKey: 'MyApiToken' })

expectType<string>(RECIPES.x.tweet.input.example)
expectType<Promise<unknown>>(runRecipe(client, 'x', 'tweet', '20'))
expectType<Promise<AuditBatch>>(
  runRecipe(client, 'seo', 'audit', 'https://example.com', { limit: 10 })
)
expectType<Promise<AuditBatch | undefined>>(
  runRecipe(client, 'seo', 'audit', 'https://example.com', {
    detach: { webhook: 'https://example.com/hook' }
  })
)
expectType<Promise<AuditBatch | undefined>>(
  runRecipe(
    create({ detach: { webhook: 'https://example.com/hook' } }),
    'seo',
    'audit',
    'https://example.com'
  )
)
expectType<Promise<AuditBatch>>(
  runRecipe(
    create({ detach: { webhook: 'https://example.com/hook' } }),
    'seo',
    'audit',
    'https://example.com',
    { detach: false }
  )
)
expectType<Promise<AuditBatch>>(
  runRecipe(create(), 'seo', 'audit', 'https://example.com')
)
declare const methods: Pick<
  typeof client,
  | 'function'
  | 'extract'
  | 'metadata'
  | 'markdown'
  | 'screenshot'
  | 'embed'
  | 'video'
  | 'audio'
>
expectType<Promise<AuditBatch | undefined>>(
  runRecipe(methods, 'seo', 'audit', 'https://example.com')
)
expectType<Promise<{ text: string }>>(
  runRecipe<{ text: string }>(client, 'x', 'tweet', '20')
)
expectError(runRecipe<{ text: string }>(client, 'x', 'transcript', '20'))
expectType<boolean | undefined>(SEO_CRAWLERS[0].controlOnly)
expectType<number>(SEO_LIMITS.auditPages)
expectType<number>({ ...SEO_LIMITS }.runMs)
expectError(SEO_LIMITS.auditPage)
runRecipe(client, 'x', 'profile', '@microlinkhq', { authToken: 'token' })
runRecipe(client, 'github', 'screenshot', 'a/b', { force: true })
expectError(runRecipe(client, 'x', 'transcript', '20'))
expectError(runRecipe(client, 'nope', 'tweet', '20'))
