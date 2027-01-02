import { describe, expect, test } from 'vitest'

import { ACTIONS, createParser, parse, withoutUrl } from '../src/index.js'

const actionOf = text => parse(text).action
const segment = (text, type) =>
  parse(text).segments.find(part => part.type === type)?.text

describe('the action', () => {
  test.each(ACTIONS.map(({ id, phrase }) => [phrase, id]))(
    'the phrase "%s" is %s',
    (phrase, id) => expect(actionOf(phrase)).toBe(id)
  )

  test.each([
    ['brand colors of linear.app', 'brand'],
    ['designsystem of vercel.com', 'brand'],
    ['colour palette of github.com', 'brand'],
    ['what fonts does notion.so use', 'brand'],
    ['favicon of stripe.com', 'brand'],
    ['pdf of the logo at stripe.com', 'pdf'],
    ['screenshot of the logo at stripe.com', 'screenshot'],
    ['get lyrics of youtube.com/watch?v=dQw4w9WgXcQ', 'markdown'],
    ['get the transcript of the video youtube.com/watch?v=abc', 'markdown'],
    ['get the price of amazon.com/dp/B0C', 'extract'],
    ['extract video of youtube.com/watch?v=dQw4w9WgXcQ', 'video'],
    ['seo tags of vercel.com', 'metadata'],
    ['screenshot of get htmlish', 'screenshot'],
    ['get html of example.com', 'html'],
    ['every url of example.com', 'sitemap']
  ])('"%s" is %s', (text, action) => expect(actionOf(text)).toBe(action))

  test.each([
    ['search the web for open graph tags', 'search'],
    ['screenshot via search the web', 'search'],
    ['generate PDF of the screenshot', 'pdf'],
    ['generate PDF, then get HTML', 'pdf'],
    ['get HTML, then generate PDF', 'html']
  ])('a whole phrase wins over keywords: "%s" is %s', (text, action) =>
    expect(actionOf(text)).toBe(action)
  )

  test.each([
    'research the web for open graph tags',
    'search for pdf generators',
    'Search for screenshot tools',
    'google how to take a screenshot',
    'search results for best screenshot api',
    'look up extract text tools'
  ])(
    'a sentence that asks to search is a search, whatever it looks for: "%s"',
    text => expect(actionOf(text)).toBe('search')
  )

  test.each([
    ['Récord a video of the charts in vercel.app', 'animated'],
    ['RÉCORD vercel.com', 'animated'],
    ['captura de pantalla animáted de vercel.com', 'animated'],
    ['get márkdown of example.com', 'markdown']
  ])('an accent on a keyword changes nothing: "%s" is %s', (text, action) =>
    expect(actionOf(text)).toBe(action)
  )

  test('an accented keyword is highlighted as it was typed', () => {
    expect(segment('Récord vercel.com', 'action')).toBe('Récord')
  })

  test('an accent in the URL is kept', () => {
    expect(parse('Récord café.com').url).toBe('https://café.com')
  })

  test('an accent in a search query is kept', () => {
    expect(parse('séarch the web for café in málaga').query).toBe(
      'café in málaga'
    )
  })

  test.each([
    ['Re\u0301cord vercel.com', 'Re\u0301cord'],
    ['get ma\u0301rkdown of example.com', 'get ma\u0301rkdown']
  ])('a separate accent mark changes nothing: "%s"', (text, asked) => {
    expect(parse(text).matched).toBe(true)
    expect(segment(text, 'action')).toBe(asked)
  })

  test('the parts of an accented sentence join back to it', () => {
    const text = 'e\u0301 🙂 re\u0301cord café.com ahora\u0301'
    expect(
      parse(text)
        .segments.map(part => part.text)
        .join('')
    ).toBe(text)
  })

  describe('separate marks before a URL', () => {
    const marks = 'e\u0301'.repeat(6)

    test('do not move what is hidden', () => {
      const { segments } = parse(`${marks} vercel.com re\u0301cord`)
      expect(segments.at(-1)).toEqual({ type: 'action', text: 're\u0301cord' })
    })

    test('hide the URL from its first letter', () => {
      const { segments } = parse(`${marks} pdf.io pdf`)
      expect(segments.at(-1)).toEqual({ type: 'action', text: 'pdf' })
    })

    test('do not let the URL ask for anything', () => {
      expect(parse(`${marks} pdf.io`).matched).toBe(false)
    })
  })

  test('only the host typed as google.com is a search surface', () => {
    expect(parse('search góogle.com for cats').query).toBe(
      'góogle.com for cats'
    )
    expect(parse('séarch google.com for cats').query).toBe('cats')
  })

  test.each([
    ['se\u0301a\u0301rch the we\u0301b for cats', 'search', 'cats'],
    ['séarch google máps for ramen', 'maps', 'ramen'],
    ['search google ne\u0301ws for café', 'news', 'café'],
    ['se\u0301arch the web for cafe\u0301', 'search', 'cafe\u0301'],
    ['cafe\u0301 se\u0301arch', 'search', 'cafe\u0301']
  ])('an accented search: "%s"', (text, type, query) =>
    expect(parse(text)).toMatchObject({ action: 'search', type, query })
  )

  test('words inside the URL ask for nothing', () => {
    expect(parse('https://screenshot.com/pdf')).toMatchObject({
      action: 'screenshot',
      matched: false
    })
  })

  test('a sentence that asks for nothing gets the fallback', () => {
    const parseWith = createParser({
      fallback: ({ url }) => (url ? 'markdown' : 'search')
    })
    expect(parseWith('example.com')).toMatchObject({
      action: 'markdown',
      matched: false,
      url: 'https://example.com'
    })
    expect(parseWith('hello')).toMatchObject({
      action: 'search',
      matched: false,
      query: 'hello',
      type: 'search'
    })
  })

  test('words with no URL that name no action are a search', () => {
    expect(parse('best ramen madrid')).toMatchObject({
      action: 'search',
      matched: true,
      query: 'best ramen madrid',
      type: 'search'
    })
  })

  test('a picked action wins over the sentence, and highlights only itself', () => {
    const { action, segments } = parse('take screenshot of apple.com', {
      action: 'pdf'
    })
    expect(action).toBe('pdf')
    expect(segments.map(({ type }) => type)).toEqual(['text', 'url'])
  })

  test('an app adds its own actions', () => {
    const parseWith = createParser({
      actions: [
        { id: 'emails', phrase: 'find emails', rule: /\be-?mails?\b/ },
        ...ACTIONS
      ]
    })
    const { action, segments } = parseWith('get the emails of example.com')
    expect(action).toBe('emails')
    expect(segments[0]).toEqual({ type: 'action', text: 'get the emails' })
  })
})

describe('the URL', () => {
  test.each([
    ['get html of example.com', 'example.com', 'https://example.com'],
    ['pdf of http://a.co/x?y=1 now', 'http://a.co/x?y=1', 'http://a.co/x?y=1'],
    ['screenshot münchen.de', 'münchen.de', 'https://münchen.de'],
    ['screenshot https://apple.com.', 'https://apple.com', 'https://apple.com'],
    ['pdf of apple.com/a, please', 'apple.com/a', 'https://apple.com/a'],
    [
      'html of youtube.com/@a.b',
      'youtube.com/@a.b',
      'https://youtube.com/@a.b'
    ],
    ['html of a.com/b@1.2.3', 'a.com/b@1.2.3', 'https://a.com/b@1.2.3'],
    ['screenshot john.doe@mail.acme.com', '', ''],
    ['mail john@acme.com a pdf of b.com', 'b.com', 'https://b.com'],
    ['generate PDF', '', '']
  ])('"%s"', (text, raw, url) => {
    expect(parse(text)).toMatchObject({ raw, url })
  })

  test('is removed with the gap it leaves', () => {
    expect(withoutUrl('get html of a.com now', 'a.com')).toBe('get html of now')
    expect(withoutUrl('get html', '')).toBe('get html')
  })
})

describe('the search', () => {
  test.each([
    ['search the web for technical seo checklist', 'technical seo checklist'],
    ['search for ramen madrid', 'ramen madrid'],
    ['search restaurants in madrid', 'restaurants in madrid'],
    ['google best pizza', 'best pizza'],
    ['search google for flights', 'flights'],
    ['search google.com for flights', 'flights'],
    ['search on google for flights', 'flights'],
    ['look up web scraping laws', 'web scraping laws'],
    ['results for headless browsers', 'headless browsers'],
    ['find articles about cats', 'cats'],
    ['Search the web for What is MQL?', 'What is MQL?'],
    ['search the web for maps for hikers', 'maps for hikers'],
    ['search the web for news about bun', 'news about bun'],
    ['search the web for next.js docs', 'next.js docs'],
    [
      'search site:developer.mozilla.org fetch',
      'site:developer.mozilla.org fetch'
    ],
    ['google shopping cart component', 'shopping cart component'],
    ['search', ''],
    ['search the web for ', '']
  ])('"%s" looks for "%s" on the web', (text, query) => {
    expect(parse(text)).toMatchObject({
      action: 'search',
      query,
      type: 'search',
      url: ''
    })
  })

  test.each([
    ['search google maps for restaurants madrid', 'restaurants madrid', 'maps'],
    ['search restaurants madrid on google maps', 'restaurants madrid', 'maps'],
    ['restaurants madrid on google maps', 'restaurants madrid', 'maps'],
    ['search the news for bun 2', 'bun 2', 'news'],
    ['search google news for bun 2', 'bun 2', 'news'],
    ['search images of cats', 'cats', 'images'],
    ['google images of cats', 'cats', 'images'],
    ['google scholar for attention', 'attention', 'scholar']
  ])('"%s" looks for "%s" in %s', (text, query, type) => {
    expect(parse(text)).toMatchObject({ action: 'search', query, type })
  })

  test('a site in the query is not the URL of a page', () => {
    expect(parse('search the web for next.js docs').segments).toEqual([
      { type: 'action', text: 'search the web' },
      { type: 'text', text: ' for next.js docs' }
    ])
  })

  test.each([
    ['search the web for cafes on google maps', 'cafes', 'search'],
    ['search of mice and men', 'of mice and men', 'search']
  ])('"%s" looks for "%s" in %s', (text, query, type) => {
    expect(parse(text)).toMatchObject({ query, type })
  })

  test('other actions carry no query', () => {
    expect(parse('get html of a.com')).toMatchObject({ query: '', type: '' })
  })
})

describe('the segments', () => {
  test.each(
    ACTIONS.filter(({ takes }) => takes !== 'query').map(({ phrase }) => phrase)
  )('highlight all of "%s"', phrase => {
    expect(parse(`${phrase} of apple.com`).segments).toEqual([
      { type: 'action', text: phrase },
      { type: 'text', text: ' of ' },
      { type: 'url', text: 'apple.com' }
    ])
  })

  test.each([
    ['run lighthouse on apple.com', 'run lighthouse'],
    ['please take a screenshot of apple.com', 'take a screenshot'],
    ['TAKE SCREENSHOT of apple.com', 'TAKE SCREENSHOT'],
    ['generate stripe.com PDF', 'PDF'],
    ['fetch the logo of apple.com', 'fetch the logo'],
    ['detect technolog', 'detect technolog'],
    ['get lyrics of youtube.com/watch?v=dQw4w9WgXcQ', 'get lyrics'],
    ['search google maps for restaurants madrid', 'search google maps'],
    ['search google news for bun', 'search google news'],
    ['take pdf.com pdf', 'pdf'],
    ['how apple.com looks', 'looks'],
    ['hello', undefined],
    ['https://screenshot.com/pdf', undefined]
  ])('in "%s" the action is "%s"', (text, action) => {
    expect(segment(text, 'action')).toBe(action)
  })

  test.each([
    '',
    '  take  screenshot   of apple.com now ',
    'from https://apple.com/pdf generate PDF',
    'İİ generate PDF of apple.com',
    '<b>generate PDF</b> & apple.com',
    'search the web for next.js'
  ])('of "%s" add up to what was typed', text => {
    expect(
      parse(text)
        .segments.map(part => part.text)
        .join('')
    ).toBe(text)
  })
})

describe('the URL as people write it', () => {
  test.each([
    ['HTTPS://Apple.com pdf', 'HTTPS://Apple.com'],
    ['(see https://apple.com) pdf', 'https://apple.com'],
    ['pdf of "https://apple.com"', 'https://apple.com'],
    ['pdf <https://a.com>', 'https://a.com'],
    ['pdf of https://apple.com。', 'https://apple.com'],
    ['pdf of https://apple.com/a).', 'https://apple.com/a'],
    ['pdf [https://a.com/x[1]]', 'https://a.com/x[1]'],
    [
      'pdf https://en.wikipedia.org/wiki/A_(b)',
      'https://en.wikipedia.org/wiki/A_(b)'
    ],
    ['pdf apple.com?x=1', 'apple.com?x=1'],
    ['pdf apple.com#top', 'apple.com#top'],
    ['pdf apple.com:8080/x', 'apple.com:8080/x'],
    ['what is on apple.com?', 'apple.com'],
    ['pdf mu\u0308nchen.de', 'mu\u0308nchen.de'],
    ['pdf भारत.भारत', 'भारत.भारत'],
    ['pdf example.xn--p1ai', 'example.xn--p1ai'],
    ['pdf a.b-c.d.example.com', 'a.b-c.d.example.com'],
    ['pdf ---apple.com', 'apple.com'],
    ['pdf foo..bar.com', 'bar.com'],
    ['pdf of `https://apple.com`', 'https://apple.com'],
    ['pdf of https://apple.com/a）', 'https://apple.com/a'],
    ['pdf my_site.example.co', 'my_site.example.co'],
    ['pdf https://a.com/(me@b.com', 'https://a.com/(me@b.com'],
    ['pdf https://...', ''],
    ['pdf https://]', ''],
    ['pdf https://…', ''],
    ['pdf https://[::1]/a', 'https://[::1]/a'],
    ['pdf https://💩.la', 'https://💩.la'],
    ['pdf https://... apple.com', 'apple.com'],
    ['pdf https://', '']
  ])('"%s" holds %s', (text, raw) => {
    expect(parse(text).raw).toBe(raw)
  })

  test.each([
    ['kumonoie.comのトップ画面をスクショ', 'kumonoie.com'],
    ['https://docs.example.io下面都有哪些链接', 'https://docs.example.io'],
    ['在example.com首页', 'example.com'],
    ['LINEにexample.net/event貼ったら', 'example.net/event貼ったら'],
    ['naver.com의 스크린샷', 'naver.com'],
    ['pdf ja.wikipedia.org/wiki/富士山', 'ja.wikipedia.org/wiki/富士山'],
    ['例え.テスト pdf', '例え.テスト'],
    ['コーヒーexample.com', 'example.com'],
    ['https://example.com:8080の記事', 'https://example.com:8080'],
    ['pdf example.com/見abc.html', 'example.com/見abc.html'],
    ['www.ntt東日本.co.jp', 'www.ntt東日本.co.jp'],
    ['https://www.ntt東日本.co.jp/a', 'https://www.ntt東日本.co.jp/a']
  ])('leaves out the words written against its host: "%s"', (text, raw) => {
    expect(parse(text).raw).toBe(raw)
  })

  test('is found where it is when it looks like it holds an email', () => {
    const text = 'pdf https://a.com/(me@b.com now'
    expect(parse(text).segments.map(part => part.text)).toEqual([
      'pdf',
      ' ',
      'https://a.com/(me@b.com',
      ' now'
    ])
    expect(withoutUrl(text, 'https://a.com/(me@b.com')).toBe('pdf now')
  })

  test('is not the one inside an email address', () => {
    const text = 'john@acme.com a pdf of acme.com'
    expect(parse(text).segments).toEqual([
      { type: 'text', text: 'john@acme.com a ' },
      { type: 'action', text: 'pdf' },
      { type: 'text', text: ' of ' },
      { type: 'url', text: 'acme.com' }
    ])
    expect(withoutUrl(text, 'acme.com')).toBe('john@acme.com a pdf of ')
    expect(withoutUrl(text, 'other.com')).toBe(text)
  })

  test.each([
    ['google.com take screenshot', 'screenshot', 'google.com'],
    ['search.brave.com pdf', 'pdf', 'search.brave.com'],
    ['  google.com', 'screenshot', 'google.com'],
    ['please google.com take screenshot', 'screenshot', 'google.com']
  ])('at the start does not open a search: "%s"', (text, action, raw) => {
    expect(parse(text)).toMatchObject({ action, raw })
  })
})

test('a protocol in capitals is not added twice', () => {
  expect(parse('pdf HTTPS://Apple.com').url).toBe('HTTPS://Apple.com')
})

test('without an opening, the whole phrase is highlighted', () => {
  expect(parse('print this, then generate PDF').segments).toEqual([
    { type: 'text', text: 'print this, then ' },
    { type: 'action', text: 'generate PDF' }
  ])
})

test.each([
  ['search google.com', 'google.com'],
  ['google google.com', 'google.com'],
  ['search google.com for flights', 'flights'],
  ['search on google.com about bun', 'bun'],
  ['search google.es', 'google.es'],
  ['search about.me', 'about.me'],
  ['search for.io', 'for.io'],
  ['search google-analytics.com', 'google-analytics.com'],
  ['search for-sale.com', 'for-sale.com'],
  ['find news.com about bun', 'bun'],
  ['find docs.rs on rust', 'rust'],
  ['search google.рф', 'google.рф'],
  ['search google-fonts', 'google-fonts'],
  ['search:example.com', 'example.com'],
  ['search web://example.com', 'web://example.com'],
  ['Google:example.com', 'example.com'],
  ['search the web:example.com', 'example.com'],
  ['look up:example.com', 'example.com'],
  ['search for:example.com', 'for:example.com'],
  ['search: http://localhost/news', 'http://localhost/news'],
  ['search google.com for.io', 'google.com for.io'],
  ['find news.com about for.io', 'for.io'],
  ['search for.2', 'for.2'],
  ['search google.2 release', 'google.2 release'],
  ['search on google-sheets', 'google-sheets'],
  ['search for-profit companies', 'for-profit companies'],
  ['look up the web-scraping tools', 'the web-scraping tools'],
  ['find maps.example.org about of mice', 'of mice']
])('"%s" looks for "%s"', (text, query) => {
  expect(parse(text)).toMatchObject({ action: 'search', query })
})

test.each([
  'find news.com about bun',
  'find news.com about maps.dev',
  'find google.com/maps about bun',
  'find news://feeds.dev about bun',
  'find news:feeds.dev about bun',
  'find http://localhost/maps about bun',
  'find http://[::1]/news about bun',
  'search videos.dev'
])('the labels of the address in "%s" are not a search type', text => {
  expect(parse(text).type).toBe('search')
})

test.each(['google-fonts', 'google- pairing'])(
  '"%s" is looked for whole: its first word is not the verb',
  text => {
    expect(parse(text).query).toBe(text)
  }
)

test('an opening keeps the action at the start', () => {
  expect(parse('search for how to search the web')).toMatchObject({
    action: 'search',
    query: 'how to search the web'
  })
})

test.each([
  'https://example.com/search?q=cats',
  'example.com/google',
  'example.com?q=search'
])('a picked search keeps the whole of %s', url => {
  expect(parse(url, { action: 'search' }).query).toBe(url)
})

test.each([
  ['ramen madrid on google maps.', 'ramen madrid', 'maps'],
  ['restaurants on google maps !', 'restaurants', 'maps'],
  ['search for ???', '???', 'search'],
  ['search ???', '???', 'search'],
  ['please search ???', '???', 'search'],
  ['search???', '???', 'search'],
  ['please search:ramen', 'ramen', 'search'],
  ['ramen madrid search.', 'ramen madrid', 'search'],
  ['ramen madrid search ?', 'ramen madrid', 'search'],
  ['search ?', '?', 'search'],
  ['ramen madrid search ？', 'ramen madrid', 'search'],
  ['ramen madrid search —', 'ramen madrid', 'search'],
  ['ramen madrid search 。', 'ramen madrid', 'search'],
  ['ramen madrid search )', 'ramen madrid', 'search'],
  ['please search ?', '?', 'search'],
  ['please search @', '@', 'search'],
  ['please search #', '#', 'search'],
  ['please search', '', 'search'],
  ['ramen madrid google...', 'ramen madrid', 'search']
])('punctuation after "%s" is not the query', (text, query, type) => {
  expect(parse(text)).toMatchObject({ query, type })
})

describe('custom actions', () => {
  test('an empty phrase is ignored', () => {
    const parseWith = createParser({
      actions: [{ id: 'x', phrase: '', rule: /x/ }]
    })
    expect(parseWith('x')).toMatchObject({ action: 'x', matched: true })
    expect(parseWith('say  x now').segments).toEqual([
      { type: 'text', text: 'say  ' },
      { type: 'action', text: 'x' },
      { type: 'text', text: ' now' }
    ])
  })

  const only = [{ id: 'a', phrase: 'do a', rule: /aaa/ }]

  test('a fallback or picked action outside the list does not throw', () => {
    expect(createParser({ actions: only })('hello').action).toBe('screenshot')
    expect(parse('x', { action: 'nope' }).action).toBe('nope')
  })

  test.each(['compile c++', 'run (x', 'what is .net?', '++i run'])(
    'the phrase "%s" is read as written',
    phrase => {
      const parseWith = createParser({
        actions: [{ id: 'c', phrase, rule: /never/ }, ...ACTIONS]
      })
      expect(parseWith(`${phrase} now`).segments[0]).toEqual({
        type: 'action',
        text: phrase
      })
    }
  )

  test('a phrase is highlighted as whole words only', () => {
    const parseWith = createParser({
      actions: [{ id: 'c', phrase: 'do a', rule: /never/ }]
    })
    expect(parseWith('redo a, do ab, do a').segments).toEqual([
      { type: 'text', text: 'redo a, do ab, ' },
      { type: 'action', text: 'do a' }
    ])
  })

  test('an opening can match a sentence of one letter', () => {
    const parseWith = createParser({
      actions: [{ id: 'x', phrase: 'do x', rule: /never/, opens: /^x/ }]
    })
    expect(parseWith('x')).toMatchObject({ action: 'x', matched: true })
  })

  test('a global or sticky rule answers the same every time', () => {
    const parseWith = createParser({
      actions: [
        {
          id: 'e',
          phrase: 'find emails',
          rule: /emails?/g,
          opens: /^mail/y,
          unless: { rule: /draft/g, id: 'markdown' }
        },
        ...ACTIONS
      ]
    })
    const twice = text => [parseWith(text).action, parseWith(text).action]
    expect(twice('the emails')).toEqual(['e', 'e'])
    expect(twice('mail them')).toEqual(['e', 'e'])
    expect(twice('the draft emails')).toEqual(['markdown', 'markdown'])
  })

  test('a unicode rule is highlighted', () => {
    const parseWith = createParser({
      actions: [{ id: 'u', phrase: 'greek', rule: /\p{Script=Greek}+/u }]
    })
    expect(parseWith('αβγ now').segments[0]).toEqual({
      type: 'action',
      text: 'αβγ'
    })
  })
})

describe('a pasted wall of text', () => {
  const BUDGET_MS = 150
  const PASSES = 3
  const LENGTH = 100000
  const fill = unit => unit.repeat(LENGTH / unit.length)

  test.each([
    ['letters', fill('a')],
    ['dotted letters', `${fill('a.')}1`],
    ['hyphens', fill('a-')],
    ['punctuation in a URL', `http://a${fill('.')}a`],
    ['spaces in a search', `search a${fill(' ')}b`],
    ['hyphens alone', fill('-')],
    ['spaces before the search', `a${fill(' ')}b search`],
    ['repeated questions', fill('how ')],
    ['repeated finds', fill('find ')]
  ])('of %s is parsed fast', (_, text) => {
    const times = Array.from({ length: PASSES }, () => {
      const start = performance.now()
      parse(text)
      return performance.now() - start
    })
    expect(Math.min(...times)).toBeLessThan(BUDGET_MS)
  })
})

describe('a custom action written with an accent', () => {
  const custom = createParser({
    actions: [
      { id: 'grab', phrase: 'grabar vídeo', rule: /grabación|filmar/ },
      {
        id: 'find',
        phrase: 'búsqueda web',
        rule: /gatos/,
        opens: /^averigu\u00e1 /,
        takes: 'query'
      },
      {
        id: 'song',
        phrase: 'get song',
        rule: /canci[oó]n/,
        unless: { rule: /letra de canción/, id: 'lyrics' }
      },
      { id: 'lyrics', phrase: 'get lyrics', rule: /zzz/ },
      { id: 'other', phrase: 'other', rule: /zzz/ }
    ],
    fallback: 'other'
  })

  test.each([
    ['grabar vídeo x.com', 'grab'],
    ['grabar video x.com', 'grab'],
    ['la grabación de x.com', 'grab'],
    ['busqueda web gatos', 'find'],
    ['averiguá gatos', 'find'],
    ['averiguá perros', 'find'],
    ['la grabacion de x.com', 'other'],
    ['la grabacio\u0301n de x.com', 'grab'],
    ['la canción de x.com', 'song'],
    ['letra de canción x.com', 'lyrics']
  ])('"%s" is %s', (text, action) => expect(custom(text).action).toBe(action))

  test('a verb and a rule with accents are highlighted together', () => {
    expect(custom('grabar grabación x.com').segments[0]).toEqual({
      type: 'action',
      text: 'grabar grabación'
    })
    expect(custom('búsqueda grabación x.com').segments[0].text).toBe(
      'búsqueda grabación'
    )
  })

  test('a verb typed without its accent is highlighted too', () => {
    expect(custom('busqueda gatos x.com').segments[0].text).toBe(
      'busqueda gatos'
    )
  })

  test.each(['grabación', 'grabacio\u0301n'])(
    'the first keyword written is highlighted: "%s"',
    word => {
      expect(custom(`${word} filmar x.com`).segments[0].text).toBe(word)
    }
  )

  test('an accented opening highlights what comes first', () => {
    expect(custom('averiguá gatos búsqueda web').segments[1]).toEqual({
      type: 'action',
      text: 'gatos'
    })
  })
})

test('a letter that only looks accented is not folded', () => {
  const custom = createParser({
    actions: [
      { id: 'mine', phrase: 'мой', rule: /zzz/ },
      { id: 'other', phrase: 'other', rule: /zzz/ }
    ],
    fallback: 'other'
  })
  expect(custom('мой x.com').action).toBe('mine')
  expect(custom('мои x.com').matched).toBe(false)
})

test('a verb that starts with an accent is highlighted with its rule', () => {
  const custom = createParser({
    actions: [{ id: 'send', phrase: 'énvia correo', rule: /postál/ }]
  })
  expect(custom('énvia postál x.com').segments[0].text).toBe('énvia postál')
})

test('the parts join back around a character that composes longer', () => {
  const custom = createParser({
    actions: [{ id: 'dot', phrase: 'do custom', rule: /\u05c1/ }]
  })
  const text = '\ufb2c cats'
  expect(
    custom(text, { action: 'dot' })
      .segments.map(part => part.text)
      .join('')
  ).toBe(text)
})
