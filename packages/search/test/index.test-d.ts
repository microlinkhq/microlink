import { expectAssignable, expectError, expectType } from 'tsd'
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

async function detached (): Promise<void> {
  const webhook = 'https://example.com/microlink'

  const waited = await google('coffee', { detach: true })
  expectType<string>(waited.results[0].url)
  expectType<typeof waited>(await waited.next())
  expectType<string>(await waited.html())

  const queued = await google('coffee', { type: 'news', detach: { webhook } })
  expectAssignable<typeof queued>(undefined)
  expectType<string | undefined>(queued?.results[0].publisher)
  expectType<string | undefined>(await queued!.results[0].markdown())
  expectType<string | undefined>(await queued!.results[0].html())
  expectType<string | undefined>(await queued!.html())
  expectType<string | undefined>(await queued!.markdown())
  expectType<typeof queued>(await queued!.next())

  const annotated: ReturnType<typeof createGoogleClient> = createGoogleClient()
  expectType<string>((await annotated('coffee')).results[0].url)

  const queuing = createGoogleClient({ detach: { webhook } })
  const byClient = await queuing('coffee')
  expectAssignable<typeof byClient>(undefined)
  const newsByClient = await queuing('coffee', { type: 'news' })
  expectAssignable<typeof newsByClient>(undefined)
  expectType<string>((await queuing('coffee', { detach: true })).results[0].url)

  const options: { detach?: boolean | { webhook: string } } = {}
  const maybe = await google('coffee', options)
  expectAssignable<typeof maybe>(undefined)
  expectError(await google('coffee', { detach: { webhook: 1 } }))
  expectError(await google('coffee', { detach: 'yes' }))
}
void detached()

expectType<string>(createGoogleClient.DOMAIN)
expectType<string>(createGoogleClient.buildPath('coffee', 10, 'es'))
expectType<URL>(createGoogleClient.buildUrl('coffee', { type: 'news' }))
expectType<URL>(createGoogleClient.buildUrl('coffee', { from: '2026-11-01', include: ['github.com'] }))
