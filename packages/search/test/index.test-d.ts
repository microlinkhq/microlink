import { expectType } from 'tsd'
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
}
void search()

expectType<string>(createGoogleClient.DOMAIN)
expectType<string>(createGoogleClient.buildPath('coffee', 10, 'es'))
expectType<URL>(createGoogleClient.buildUrl('coffee', { type: 'news' }))
