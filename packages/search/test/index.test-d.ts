import { expectError, expectType } from 'tsd'
import createGoogleClient from '../src/index.js'

const google = createGoogleClient({ apiKey: 'MyApiToken' })
expectType<typeof google>(createGoogleClient())
expectType<typeof google>(
  createGoogleClient({ headers: { 'x-foo': 'bar' }, signal: new AbortController().signal })
)

async function search (): Promise<void> {
  const page = await google('coffee')
  expectType<string>(page.results[0].url)
  expectType<typeof page>(await page.next())

  const news = await google('coffee', { type: 'news', limit: 3 })
  expectType<string>(news.results[0].publisher)

  const tagged = await google('coffee', {
    headers: { 'x-microlink-tool': 'search' },
    signal: new AbortController().signal
  })
  expectType<string>(tagged.results[0].url)

  const domains = ['github.com', 'news.ycombinator.com'] as const
  const filtered = await google('coffee', {
    from: '2026-11-01',
    to: '2026-11-30',
    include: domains,
    exclude: 'gist.github.com'
  })
  expectType<string | undefined>(filtered.results[0].date)

  await google('coffee', { include: 'github.com', exclude: domains })

  expectError(await google('coffee', { from: 20261101 }))
  expectError(await google('coffee', { include: [1] }))
}
void search()

expectType<string>(createGoogleClient.DOMAIN)
expectType<string>(createGoogleClient.buildPath('coffee', 10, 'es'))
expectType<URL>(createGoogleClient.buildUrl('coffee', { type: 'news' }))
expectType<URL>(createGoogleClient.buildUrl('coffee', { from: '2026-11-01', include: ['github.com'] }))
