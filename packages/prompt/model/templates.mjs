import { ACTIONS } from '../src/actions.js'

const SITE = 'website.com'

const NAMES = {
  sitemap: ['sitemap', 'every url', 'list of pages'],
  animated: ['animated screenshot', 'gif', 'screencast', 'record'],
  screenshot: ['screenshot', 'screen shot', 'capture', 'snapshot'],
  pdf: ['pdf', 'print', 'printable version'],
  brand: ['logo', 'favicon', 'brand colors', 'fonts', 'color palette'],
  lighthouse: ['lighthouse', 'performance audit', 'page speed', 'web vitals'],
  technologies: ['tech stack', 'technologies', 'built with'],
  html: ['html', 'source code', 'markup'],
  function: ['function', 'run script', 'run code'],
  extract: ['price', 'product data', 'css selector data'],
  video: ['video', 'mp4'],
  audio: ['audio', 'mp3', 'podcast audio'],
  text: ['plain text', 'just the text', 'text'],
  metadata: [
    'metadata',
    'seo tags',
    'open graph tags',
    'title and description'
  ],
  markdown: ['markdown', 'transcript', 'lyrics', 'summary', 'content'],
  embed: ['embed', 'iframe'],
  preview: ['link preview', 'unfurl', 'link card']
}

const PAGE_ACTIONS = ACTIONS.filter(({ takes }) => takes !== 'query')

const SEARCHES = [
  'search the web for',
  'search for',
  'search',
  'search google for',
  'search on google for',
  'search google.com for',
  'search google maps for',
  'search google news for',
  'google',
  'google images of',
  'look up',
  'search results for',
  'results for',
  'please search',
  'find articles about'
]

const TOPICS = [
  'technical notes',
  'cats',
  'ramen in lisbon',
  'next.js docs',
  'flights',
  'about.me',
  'web scraping laws',
  'what is rust?',
  'how to search the web',
  'news about node.js'
]

const SURFACES = [
  'on google maps',
  'on google',
  'search',
  'via search the web',
  'on google maps.'
]

const SITES_TO_SEARCH = [
  'website.com',
  'website.com/maps',
  'docs.website.org',
  'news://website.com',
  'news:website.com',
  'http://localhost/maps',
  'https://website.com/a'
]

const REPORTED_TOPICS = ['deno', 'typescript', 'about.me', 'dogs', 'of birds']

const MOVING = [
  'record video of',
  'record video',
  'record a video of',
  'please record video of',
  'record a video of the graph on',
  'record a video of the slider in',
  'récord the charts of',
  'record the menu opening on',
  'record',
  'video of the page moving on',
  'video recording of'
]

const SEEN = ['how does', 'how', 'see how', 'show me how']

const NOISE = [
  'hi',
  'hello there',
  'hey',
  'good morning',
  'test',
  'testing 123',
  'ok',
  'thanks',
  'yes',
  'asdf',
  'qwerty asdf',
  'aaaa',
  'eeee',
  'e',
  'x',
  'lol',
  'who are you',
  'help',
  'asdf website.com',
  'hello website.com',
  'eeee website.com',
  'x website.com',
  'please website.com'
]

const row = (label, text) => ({
  label,
  text,
  language: 'en',
  file: 'templates'
})

const phrases = ACTIONS.flatMap(({ id, phrase }) => [
  row(id, phrase),
  row(id, `${phrase} now`),
  row(id, `please ${phrase}`),
  ...(id === 'search'
    ? []
    : [
        row(id, `${phrase} of ${SITE}`),
        row(id, `${phrase} of`),
        row(id, `${SITE} ${phrase}`)
      ])
])

const names = Object.entries(NAMES).flatMap(([id, words]) =>
  words.flatMap(word => [
    row(id, word),
    row(id, `${word} of ${SITE}`),
    row(id, `${SITE} ${word}`),
    row(id, `get the ${word} of ${SITE}`),
    row(id, `${word} from ${SITE} please`)
  ])
)

const firstOfTwo = PAGE_ACTIONS.flatMap(({ id, phrase }) =>
  PAGE_ACTIONS.filter(other => other.id !== id).flatMap(other => {
    const [name] = NAMES[other.id]
    return [
      row(id, `${phrase}, then ${other.phrase}`),
      row(id, `${NAMES[id][0]} of the ${name} at ${SITE}`)
    ]
  })
)

const searches = SEARCHES.flatMap(opening => [
  ...TOPICS.map(topic => row('search', `${opening} ${topic}`)),
  ...Object.values(NAMES).map(([name]) => row('search', `${opening} ${name}`))
])

const surfaces = SURFACES.flatMap(surface =>
  ['cafes', 'hotels in rome', 'screenshot', 'pdf tools', 'cheap shoes'].map(
    topic => row('search', `${topic} ${surface}`)
  )
)

const siteSearches = SITES_TO_SEARCH.flatMap(site =>
  REPORTED_TOPICS.flatMap(topic => [
    row('search', `find ${site} about ${topic}`),
    row('search', `find ${site} on ${topic}`),
    row('search', `search ${site} for ${topic}`)
  ])
)

const colonSearches = [
  'search',
  'google',
  'look up',
  'search the web',
  'search for'
].flatMap(opening => [
  row('search', `${opening}:${SITE}`),
  row('search', `${opening}: ${SITE}`),
  row('search', `${opening}:dogs`)
])

const howTos = PAGE_ACTIONS.flatMap(({ id, phrase }) => [
  row('search', `how to ${phrase}`),
  row('search', `how to ${phrase} on windows`),
  row('search', `how to ${phrase} with node`),
  row('search', `best ${NAMES[id][0]} tool`)
])

const PRICED = [
  'nvidia stock',
  'bitcoin',
  'gold',
  'iphone 17',
  'tesla model 3',
  'ps5',
  'petrol',
  'flights to tokyo',
  'a used audi a4'
]

const prices = PRICED.flatMap(thing => [
  row('search', `${thing} price`),
  row('search', `price of ${thing}`),
  row('search', `${thing} price today`),
  row('search', `how much is ${thing}`)
])

const SPOKEN = ['lyrics', 'transcript', 'subtitles', 'captions']
const PLAYED = ['video', 'audio', 'mp3', 'sound', 'podcast', 'song']

const spoken = SPOKEN.flatMap(words =>
  PLAYED.flatMap(played => [
    row('markdown', `get the ${words} of this ${played} ${SITE}`),
    row('markdown', `get the ${words} of this ${played}`),
    row('markdown', `${words} of the ${played} ${SITE}`)
  ])
)

const moving = MOVING.flatMap(words => [
  row('animated', `${words} ${SITE}`),
  row('animated', words)
])

const seen = SEEN.flatMap(words => [
  row('screenshot', `${words} ${SITE} looks`),
  row('screenshot', `${words} ${SITE} look on a phone`)
])

const noise = NOISE.map(text => row('none', text))

export const templates = [
  ...siteSearches,
  ...colonSearches,
  ...howTos,
  ...prices,
  ...spoken,
  ...moving,
  ...seen,
  ...noise,
  ...phrases,
  ...names,
  ...firstOfTwo,
  ...searches,
  ...surfaces
]
