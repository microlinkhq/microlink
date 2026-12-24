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
    ['get html of example.com', 'html'],
    ['every url of example.com', 'sitemap']
  ])('"%s" is %s', (text, action) => expect(actionOf(text)).toBe(action))

  test.each([
    ['search the web for open graph tags', 'search'],
    ['screenshot via search the web', 'search'],
    ['generate PDF of the screenshot', 'pdf'],
    ['generate PDF, then get HTML', 'pdf'],
    ['get HTML, then generate PDF', 'html'],
    ['research the web for open graph tags', 'metadata'],
    ['research the webextra for screenshots', 'screenshot']
  ])('a whole phrase wins over keywords: "%s" is %s', (text, action) =>
    expect(actionOf(text)).toBe(action)
  )

  test.each([
    'search for pdf generators',
    'Search for screenshot tools',
    'google how to take a screenshot',
    'search results for best screenshot api',
    'look up extract text tools'
  ])('a sentence that starts as a search is one: "%s"', text =>
    expect(actionOf(text)).toBe('search')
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
    expect(parseWith('best ramen madrid')).toMatchObject({
      action: 'search',
      matched: false,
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
    ['how apple.com looks', undefined],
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
