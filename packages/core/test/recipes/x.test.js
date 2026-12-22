// @vitest-environment jsdom
/* eslint-disable no-new-func, no-void */
/* global DOMParser */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MAX_X_TWEETS,
  normalizeXAuthToken,
  xSessionHeaders,
  resolveXArticleUrl,
  resolveXProfileUrl,
  resolveXTweetEmbedUrl,
  resolveXTweetUrl,
  X_PROFILE_FUNCTION_CODE,
  X_TWEET_FUNCTION_CODE,
  X_TWEETS_FUNCTION_CODE
} from '../../src/recipes/index.js'

function compile (code) {
  return new Function(`return (${code})`)()
}

const user = {
  name: 'microlink.io',
  screen_name: 'microlinkhq',
  is_blue_verified: false,
  profile_image_url_https:
    'https://pbs.twimg.com/profile_images/1/avatar_normal.jpg'
}

const photoTweet = {
  __typename: 'Tweet',
  id_str: '2104595037741101529',
  text: 'Run `npx microlink.io setup` https://t.co/abc https://t.co/media',
  created_at: '2026-09-28T15:32:13.000Z',
  lang: 'en',
  favorite_count: 3,
  conversation_count: 1,
  user,
  entities: {
    urls: [
      { url: 'https://t.co/abc', expanded_url: 'https://microlink.io/docs' }
    ],
    media: [{ url: 'https://t.co/media' }]
  },
  mediaDetails: [
    { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/photo.jpg' }
  ]
}

const videoTweet = {
  __typename: 'Tweet',
  id_str: '20',
  text: 'clip',
  created_at: '2026-01-01T00:00:00.000Z',
  lang: 'en',
  favorite_count: 0,
  conversation_count: 0,
  user,
  mediaDetails: [
    {
      type: 'video',
      media_url_https: 'https://pbs.twimg.com/poster.jpg',
      video_info: {
        variants: [
          {
            content_type: 'application/x-mpegURL',
            url: 'https://video.twimg.com/playlist.m3u8'
          },
          {
            content_type: 'video/mp4',
            bitrate: 832000,
            url: 'https://video.twimg.com/low.mp4'
          },
          {
            content_type: 'video/mp4',
            bitrate: 2176000,
            url: 'https://video.twimg.com/high.mp4'
          }
        ]
      }
    }
  ],
  quoted_tweet: photoTweet
}

const articleTweet = {
  __typename: 'Tweet',
  id_str: '2010751592346030461',
  text: 'https://t.co/7l7Jef99QZ',
  created_at: '2026-01-12T16:31:52.000Z',
  lang: 'zxx',
  favorite_count: 385447,
  conversation_count: 9855,
  user: {
    ...user,
    name: 'DAN KOE',
    screen_name: 'thedankoe',
    is_blue_verified: true
  },
  entities: {
    urls: [
      {
        url: 'https://t.co/7l7Jef99QZ',
        expanded_url: 'http://x.com/i/article/2010742786430021632'
      }
    ]
  },
  article: {
    rest_id: '2010742786430021632',
    title: 'How to fix your entire life in 1 day',
    preview_text: 'If you are anything like me',
    cover_media: {
      media_info: { original_img_url: 'https://pbs.twimg.com/media/cover.jpg' }
    }
  }
}

const SYNDICATION = {
  [photoTweet.id_str]: photoTweet,
  [videoTweet.id_str]: videoTweet,
  [articleTweet.id_str]: articleTweet,
  404: { __typename: 'TweetTombstone' }
}

const EMBED_PAGE = 'https://platform.twitter.com/embed/Tweet.html'

const anyTweet = id =>
  id === '404'
    ? { __typename: 'TweetTombstone' }
    : { ...photoTweet, id_str: id }

/**
 * Makes `page` answer for the embed pages opened in it, as the page itself or as
 * frames, with what `answer` returns: a tweet, an HTTP status, 'silence', or
 * 'not json'. Other responses with the same id follow each one.
 */
function withEmbeds (page, answer) {
  const listeners = new Set()
  const opened = []
  const { evaluate, on, off } = page

  const open = (url, frame) => {
    const { origin, pathname, searchParams } = new URL(url)
    expect(origin + pathname).toBe(EMBED_PAGE)
    const id = searchParams.get('id')
    opened.push(id)
    const body = answer(id)
    if (body === 'silence') return
    const status = typeof body === 'number' ? body : 200
    const response = {
      url: () =>
        `https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=signed`,
      status: () => status,
      json: async () => {
        if (body === 'not json') throw new Error('not json')
        const tweet = await body
        if (frame?.isConnected === false) throw new Error('net::ERR_ABORTED')
        return tweet
      }
    }
    const noise = [
      'https://cdn.syndication.twimg.com/settings',
      'https://example.com/tweet-result'
    ].map(address => ({
      ...response,
      url: () => `${address}?id=${id}`,
      status: () => 200,
      json: async () => ({ __typename: 'TweetTombstone' })
    }))
    for (const listener of listeners) {
      for (const item of [response, ...noise]) listener(item)
    }
  }

  const embedDocument = new DOMParser().parseFromString('', 'text/html')
  const loaded = new Set()
  const frameCounts = []
  let isEmbed = false
  return Object.assign(page, {
    opened,
    frameCounts,
    listeners,
    on: vi.fn((event, listener) => {
      listeners.add(listener)
      on?.(event, listener)
    }),
    off: vi.fn((event, listener) => {
      listeners.delete(listener)
      off?.(event, listener)
    }),
    goto: vi.fn(async url => {
      isEmbed = true
      open(url)
    }),
    evaluate: vi.fn(async (fn, ...args) => {
      if (!isEmbed) return evaluate(fn, ...args)
      new Function('document', 'args', `return (${fn.toString()})(...args)`)(
        embedDocument,
        args
      )
      for (const frame of embedDocument.querySelectorAll('iframe')) {
        if (loaded.has(frame)) continue
        loaded.add(frame)
        open(frame.src, frame)
      }
      frameCounts.push(embedDocument.querySelectorAll('iframe').length)
    })
  })
}

describe('X session token', () => {
  const token = '0123456789abcdef0123456789abcdef01234567'

  it.each([
    ['the bare value', token],
    ['surrounding spaces and quotes', `  "${token}"  `],
    ['auth_token=value', `auth_token=${token}`],
    ['a whole Cookie header', `guest_id=v1%3A1; auth_token=${token}; ct0=abc`],
    [
      'a Cookie header without spaces',
      `guest_id=1;auth_token=${token};ct0=abc`
    ],
    ['a Cookie header with extra spaces', `guest_id=1;  auth_token=${token}`],
    ['a byte-order mark before the value', `\uFEFF${token}`]
  ])('reads the token from %s', (_label, input) => {
    expect(normalizeXAuthToken(input)).toBe(token)
  })

  it('reads every letter and digit the token pattern allows', () => {
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    expect(normalizeXAuthToken(alphabet)).toBe(alphabet)
  })

  it('reads auth_token after any whitespace separator', () => {
    const separators = [
      '\t',
      '\n',
      '\v',
      '\f',
      '\r',
      ' ',
      '\u00a0',
      '\u1680',
      '\u2000',
      '\u2001',
      '\u2002',
      '\u2003',
      '\u2004',
      '\u2005',
      '\u2006',
      '\u2007',
      '\u2008',
      '\u2009',
      '\u200a',
      '\u2028',
      '\u2029',
      '\u202f',
      '\u205f',
      '\u3000',
      '\ufeff'
    ]
    for (const separator of separators) {
      expect(
        normalizeXAuthToken(`guest_id=1;${separator}auth_token=${token}`),
        JSON.stringify(separator)
      ).toBe(token)
    }
  })

  it.each([
    ['nothing', ''],
    ['a value that would inject another cookie', `${token}; ct0=evil`],
    ['a value that would inject a header', `${token}\r\nx-api-key: stolen`],
    [
      'an auth_token assignment that injects a header',
      `auth_token=${token}\r\nx-api-key: stolen`
    ],
    ['a Cookie header without auth_token', 'guest_id=v1; ct0=abc']
  ])('rejects %s', (_label, input) => {
    expect(normalizeXAuthToken(input)).toBe('')
    expect(xSessionHeaders(input)).toBeUndefined()
  })

  it('forwards the token to the X page as a cookie', () => {
    expect(xSessionHeaders(token)).toEqual({
      'x-api-header-cookie': `auth_token=${token}`
    })
  })
})

describe('X target resolution', () => {
  it('turns handles and profile URLs into the canonical profile URL', () => {
    expect(resolveXProfileUrl('microlinkhq')).toBe('https://x.com/microlinkhq')
    expect(resolveXProfileUrl('  @microlinkhq ')).toBe(
      'https://x.com/microlinkhq'
    )
    expect(resolveXProfileUrl('https://twitter.com/microlinkhq?lang=en')).toBe(
      'https://x.com/microlinkhq'
    )
    expect(resolveXProfileUrl('mobile.twitter.com/microlinkhq/media')).toBe(
      'https://x.com/microlinkhq'
    )
    expect(resolveXProfileUrl('https://mobile.x.com/microlinkhq')).toBe(
      'https://x.com/microlinkhq'
    )
    expect(resolveXProfileUrl('https://www.x.com/microlinkhq/status/1')).toBe(
      'https://x.com/microlinkhq'
    )
  })

  it('rejects inputs that are not an X profile', () => {
    expect(resolveXProfileUrl('')).toBeNull()
    expect(resolveXProfileUrl('a-handle-that-is-way-too-long')).toBeNull()
    expect(resolveXProfileUrl('https://x.com/home')).toBeNull()
    expect(resolveXProfileUrl('https://x.com/i/status/1')).toBeNull()
    expect(resolveXProfileUrl('https://github.com/microlinkhq')).toBeNull()
    expect(resolveXProfileUrl('search')).toBeNull()
  })

  it.each([
    'about',
    'bookmarks',
    'communities',
    'compose',
    'download',
    'explore',
    'hashtag',
    'home',
    'i',
    'intent',
    'jobs',
    'lists',
    'login',
    'logout',
    'messages',
    'notifications',
    'premium',
    'privacy',
    'search',
    'settings',
    'share',
    'signup',
    'tos',
    'ABOUT',
    '@Home'
  ])('rejects the X page %s as a profile', route => {
    expect(resolveXProfileUrl(route)).toBeNull()
  })

  it('turns tweet URLs and bare ids into the canonical tweet URL', () => {
    expect(resolveXTweetUrl('https://twitter.com/jack/status/20?s=20')).toBe(
      'https://x.com/jack/status/20'
    )
    expect(resolveXTweetUrl('x.com/jack/statuses/20/photo/1')).toBe(
      'https://x.com/jack/status/20'
    )
    expect(resolveXTweetUrl(' 2010751592346030461 ')).toBe(
      'https://x.com/i/status/2010751592346030461'
    )
    expect(resolveXTweetUrl('https://x.com/i/web/status/20')).toBe(
      'https://x.com/i/status/20'
    )
    expect(resolveXTweetUrl('m.twitter.com/jack/status/20')).toBe(
      'https://x.com/jack/status/20'
    )
  })

  it('rejects inputs that are not a tweet', () => {
    expect(resolveXTweetUrl('https://x.com/jack')).toBeNull()
    expect(resolveXTweetUrl('https://example.com/jack/status/20')).toBeNull()
    expect(resolveXTweetUrl('jack')).toBeNull()
  })

  it('turns tweet URLs and bare ids into the tweet embed page', () => {
    const embed =
      'https://platform.twitter.com/embed/Tweet.html?id=2120056784912253409'
    expect(
      resolveXTweetEmbedUrl(
        'https://x.com/MaxiPortes/status/2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'https://mobile.twitter.com/MaxiPortes/statuses/2120056784912253409/photo/1'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'https://mobile.x.com/MaxiPortes/status/2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'https://www.x.com/MaxiPortes/status/2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'https://www.twitter.com/MaxiPortes/statuses/2120056784912253409/video/1'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'm.twitter.com/MaxiPortes/status/2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'http://x.com/MaxiPortes/status/2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'http://twitter.com/MaxiPortes/status/2120056784912253409?s=20'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl('x.com/i/web/status/2120056784912253409')
    ).toBe(embed)
    expect(resolveXTweetEmbedUrl(' 2120056784912253409 ')).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        '\uFEFFhttps://x.com/MaxiPortes/status/2120056784912253409'
      )
    ).toBe(embed)
  })

  it('accepts the embed page a snippet prints, so it can be pasted back', () => {
    const embed =
      'https://platform.twitter.com/embed/Tweet.html?id=2120056784912253409'
    expect(resolveXTweetEmbedUrl(embed)).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'platform.twitter.com/embed/Tweet.html?id=2120056784912253409&theme=dark'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'https://platform.twitter.com/embed/Tweet.html?theme=dark&id=2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'http://platform.twitter.com/embed/Tweet.html?id=2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        '\uFEFFhttps://platform.twitter.com/embed/Tweet.html?id=2120056784912253409'
      )
    ).toBe(embed)
    expect(
      resolveXTweetEmbedUrl(
        'https://platform.twitter.com/embed/Tweet.html?id=abc'
      )
    ).toBeNull()
    expect(
      resolveXTweetEmbedUrl(
        'https://platform.twitter.com/widgets.js?id=2120056784912253409'
      )
    ).toBeNull()
  })

  it('rejects inputs that are not a tweet for the embed page', () => {
    for (const input of [
      '',
      '@MaxiPortes',
      'https://x.com/MaxiPortes',
      'https://x.com/a/article/1',
      'https://example.com/a/status/1',
      'https://platform.twitter.com/embed/tweet.html?id=2120056784912253409',
      'https://platform.twitter.com/embed/Tweet.html/?id=2120056784912253409',
      'https://platform.twitter.com:444/embed/Tweet.html?id=2120056784912253409',
      'https://www.platform.twitter.com/embed/Tweet.html?id=2120056784912253409'
    ]) {
      expect(resolveXTweetEmbedUrl(input)).toBeNull()
    }
  })

  it('accepts a tweet or an article URL for articles', () => {
    expect(
      resolveXArticleUrl('https://x.com/thedankoe/status/2010751592346030461')
    ).toBe('https://x.com/thedankoe/status/2010751592346030461')
    expect(
      resolveXArticleUrl('https://x.com/thedankoe/article/2010751592346030461')
    ).toBe('https://x.com/thedankoe/article/2010751592346030461')
    expect(resolveXArticleUrl('https://x.com/thedankoe')).toBeNull()
  })
})

describe('Get Tweet recipe', () => {
  const compiled = compile(X_TWEET_FUNCTION_CODE)
  const published = id => SYNDICATION[id] ?? 404
  const run = ({ url }, answer = published) =>
    compiled({ url, page: withEmbeds({}, answer) })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('normalizes a tweet with expanded links and photos', async () => {
    const tweet = await run({
      url: 'https://x.com/microlinkhq/status/2104595037741101529'
    })
    expect(tweet).toEqual({
      id: '2104595037741101529',
      url: 'https://x.com/microlinkhq/status/2104595037741101529',
      text: 'Run `npx microlink.io setup` https://microlink.io/docs',
      createdAt: '2026-09-28T15:32:13.000Z',
      lang: 'en',
      author: {
        name: 'microlink.io',
        username: 'microlinkhq',
        avatar: 'https://pbs.twimg.com/profile_images/1/avatar_400x400.jpg',
        verified: false
      },
      likes: 3,
      replies: 1,
      media: [
        {
          type: 'photo',
          url: 'https://pbs.twimg.com/media/photo.jpg',
          video: null
        }
      ],
      article: null,
      quoted: null
    })
  })

  it('reads the tweet from its embed page, and leaves no listener behind', async () => {
    const page = withEmbeds({}, published)
    const tweet = await compiled({ url: `${EMBED_PAGE}?id=20`, page })
    expect(tweet.id).toBe('20')
    expect(page.opened).toEqual(['20'])
    expect(page.listeners.size).toBe(0)
  })

  it.each([401, 403, 429])(
    'says X refused, not that the tweet is missing, on a %s',
    async status => {
      await expect(
        run({ url: 'https://x.com/jack/status/20' }, () => status)
      ).rejects.toThrow('X did not return the tweet')
    }
  )

  it('decodes the HTML entities the embed endpoint escapes', async () => {
    const tweet = await run({ url: 'https://x.com/jack/status/20' }, () => ({
      ...photoTweet,
      text: 'Better than the Twitter &lt;iframe&gt; &amp; faster, &amp;amp; literal',
      entities: {}
    }))
    expect(tweet.text).toBe(
      'Better than the Twitter <iframe> & faster, &amp; literal'
    )
  })

  it('picks the highest bitrate MP4 and nests the quoted tweet', async () => {
    const tweet = await run({ url: 'https://x.com/i/status/20' })
    expect(tweet.media).toEqual([
      {
        type: 'video',
        url: 'https://pbs.twimg.com/poster.jpg',
        video: 'https://video.twimg.com/high.mp4'
      }
    ])
    expect(tweet.quoted.id).toBe('2104595037741101529')
  })

  it('fills what a bare tweet leaves out', async () => {
    const tweet = await run({ url: 'https://x.com/jack/status/20' }, () => ({
      __typename: 'Tweet',
      id_str: '20',
      user: { name: 'Jack', screen_name: 'jack' },
      article: { rest_id: '1', title: 'Title' }
    }))
    expect(tweet).toMatchObject({
      text: '',
      likes: 0,
      replies: 0,
      media: [],
      author: { avatar: null, verified: false },
      article: { cover: null }
    })
  })

  it('has no video file when X only offers a playlist', async () => {
    const [media] = videoTweet.mediaDetails
    const variants = media.video_info.variants.slice(0, 1)
    const tweet = await run({ url: 'https://x.com/jack/status/20' }, () => ({
      ...videoTweet,
      mediaDetails: [{ ...media, video_info: { variants } }]
    }))
    expect(tweet.media[0].video).toBeNull()
  })

  it('says to try again when X answers something that is not JSON', async () => {
    await expect(
      run({ url: 'https://x.com/jack/status/20' }, () => 'not json')
    ).rejects.toThrow('try again later')
  })

  it('waits for a tweet that X sends late, but not forever', async () => {
    vi.useFakeTimers()
    try {
      const page = withEmbeds({}, id => {
        const wait = id === '20' ? 7000 : 60_000
        return new Promise(resolve =>
          setTimeout(() => resolve(anyTweet(id)), wait)
        )
      })
      const read = compile(X_TWEET_FUNCTION_CODE)
      const late = read({ page, url: 'https://x.com/jack/status/20' })
      await vi.advanceTimersByTimeAsync(7100)
      expect((await late).id).toBe('20')
      const { timeout } = page.goto.mock.calls[0][1]
      expect(timeout).toBeGreaterThan(5000)
      expect(timeout).toBeLessThanOrEqual(12_000)

      const never = expect(
        read({ page, url: 'https://x.com/jack/status/21' })
      ).rejects.toThrow('try again later')
      await vi.advanceTimersByTimeAsync(12_100)
      await never
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops a quoted tweet that was deleted instead of failing', async () => {
    const tweet = await run({ url: 'https://x.com/jack/status/20' }, () => ({
      ...photoTweet,
      quoted_tweet: {
        __typename: 'TweetTombstone',
        tombstone: { text: { text: 'This Post is unavailable.' } }
      }
    }))
    expect(tweet.id).toBe('2104595037741101529')
    expect(tweet.quoted).toBeNull()
  })

  it('describes the article a tweet shares', async () => {
    const tweet = await run({
      url: 'https://x.com/thedankoe/status/2010751592346030461'
    })
    expect(tweet.article).toEqual({
      title: 'How to fix your entire life in 1 day',
      preview: 'If you are anything like me',
      cover: 'https://pbs.twimg.com/media/cover.jpg',
      url: 'https://x.com/i/article/2010742786430021632'
    })
    expect(tweet.author.verified).toBe(true)
  })

  it('fails with a readable error for deleted tweets and non-tweet URLs', async () => {
    await expect(run({ url: 'https://x.com/jack/status/404' })).rejects.toThrow(
      'Tweet not found'
    )
    await expect(run({ url: 'https://x.com/jack/status/999' })).rejects.toThrow(
      'Tweet not found'
    )
    await expect(run({ url: 'https://x.com/jack' })).rejects.toThrow(
      'Expected a tweet URL'
    )
  })
})

const LOGGED_OUT_PROFILE = readFileSync(
  join(import.meta.dirname, 'fixtures/x-profile-logged-out.html'),
  'utf8'
)

function timelineScreen (hrefs) {
  return `<main><h1>microlink.io</h1><ul>${hrefs
    .map(
      href =>
        `<li><div role="link" data-href="${href}"><article>${href}</article></div></li>`
    )
    .join('')}</ul></main>`
}

function browserPage (screens, mutate = () => {}) {
  let screen = 0
  let scrolls = 0
  const load = () => {
    const document = new DOMParser().parseFromString(
      screens[screen],
      'text/html'
    )
    mutate(document)
    return document
  }
  let current = load()
  const window = {
    scrollBy: () => {
      scrolls++
      screen = Math.min(screen + 1, screens.length - 1)
      current = load()
    }
  }
  const location = new URL('https://x.com/microlinkhq')
  const page = {
    waitForSelector: vi.fn(async () => {}),
    evaluate: vi.fn(async (fn, ...args) =>
      new Function(
        'document',
        'location',
        'window',
        'args',
        `return (${fn.toString()})(...args)`
      )(current, location, window, args)
    )
  }
  return { page, scrolls: () => scrolls }
}

describe('Get Tweets recipe', () => {
  const run = compile(X_TWEETS_FUNCTION_CODE)

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  async function collect (screens, answer = anyTweet) {
    const { page, scrolls } = browserPage(screens)
    withEmbeds(page, answer)
    const pending = run({ page, url: 'https://x.com/microlinkhq' })
    pending.catch(() => {})
    await vi.runAllTimersAsync()
    return { result: await pending, scrolls: scrolls(), page }
  }

  it('lists the logged-out timeline of a real x.com profile, pinned first, without quoted tweets', async () => {
    const { result, scrolls } = await collect([LOGGED_OUT_PROFILE])
    expect(result.tweets.map(tweet => [tweet.id, tweet.pinned])).toEqual([
      ['2008987588947013898', true],
      ['2104595037741101529', false],
      ['2102806516206010419', false],
      ['2100535385864507619', false],
      ['2100164891243880540', false]
    ])
    expect(result).toMatchObject({ username: 'microlinkhq', count: 5 })
    expect(scrolls).toBe(1)
  })

  it('skips deleted tweets and duplicates', async () => {
    const { result } = await collect([
      timelineScreen([
        '/a/status/1',
        '/a/status/404',
        '/a/status/1',
        '/a/status/2'
      ])
    ])
    expect(result.tweets.map(tweet => tweet.id)).toEqual(['1', '2'])
  })

  it('keeps the pin of a tweet that the timeline lists again', async () => {
    const pinned = timelineScreen(['/a/status/1']).replace('<li>', '<li>Pinned')
    const { result } = await collect([
      pinned,
      timelineScreen(['/a/status/1', '/a/status/2'])
    ])
    expect(result.tweets.map(({ id, pinned }) => [id, pinned])).toEqual([
      ['1', true],
      ['2', false]
    ])
  })

  it('skips a link with no tweet id', async () => {
    const { result } = await collect([
      timelineScreen(['/a/status/x', '/a/status/1'])
    ])
    expect(result.tweets.map(({ id }) => id)).toEqual(['1'])
  })

  it('scrolls once when the first screen has no tweets yet', async () => {
    const { result } = await collect([
      timelineScreen([]),
      timelineScreen(['/a/status/1'])
    ])
    expect(result.count).toBe(1)
  })

  it('stops scrolling a timeline that never ends', async () => {
    const screens = Array.from({ length: 40 }, (_, index) =>
      timelineScreen([`/a/status/${index + 1}`])
    )
    const { result, scrolls } = await collect(screens)
    expect(scrolls).toBe(11)
    expect(result.count).toBe(11)
  })

  it('keeps scrolling while new tweets appear', async () => {
    const { result, scrolls } = await collect([
      timelineScreen(['/a/status/1']),
      timelineScreen(['/a/status/1', '/a/status/2']),
      timelineScreen(['/a/status/2'])
    ])
    expect(result.tweets.map(tweet => tweet.id)).toEqual(['1', '2'])
    expect(scrolls).toBe(2)
  })

  it(`stops at ${MAX_X_TWEETS} tweets`, async () => {
    const hrefs = Array.from(
      { length: MAX_X_TWEETS + 30 },
      (_, index) => `/a/status/${1000 + index}`
    )
    const { result, page, scrolls } = await collect([
      timelineScreen(hrefs),
      timelineScreen(['/a/status/9999'])
    ])
    expect(scrolls).toBe(1)
    expect(result.count).toBe(MAX_X_TWEETS)
    expect(page.opened).toHaveLength(MAX_X_TWEETS)
  })

  it('fails instead of answering no tweets when X refuses all of them', async () => {
    const screens = [timelineScreen(['/a/status/1', '/a/status/2'])]
    await expect(collect(screens, () => 403)).rejects.toThrow(
      'X did not return'
    )
  })

  it('lists the tweets X refused, and leaves out the deleted ones', async () => {
    const screens = [
      timelineScreen(['/a/status/1', '/a/status/2', '/a/status/404'])
    ]
    const { result } = await collect(screens, id =>
      id === '2' ? 429 : anyTweet(id)
    )
    expect(result.tweets.map(({ id }) => id)).toEqual(['1'])
    expect(result.unread).toEqual(['https://x.com/i/status/2'])
  })

  it('fails when nothing but refusals and deleted tweets came back', async () => {
    const screens = [timelineScreen(['/a/status/2', '/a/status/404'])]
    await expect(
      collect(screens, id => (id === '2' ? 429 : anyTweet(id)))
    ).rejects.toThrow('X did not return')
  })

  it('ends before the 30 seconds a function may run', async () => {
    const started = Date.now()
    const hrefs = Array.from(
      { length: 100 },
      (_, index) => `/a/status/${1000 + index}`
    )
    const { page } = await collect([timelineScreen(hrefs)], id =>
      id === '1000' ? anyTweet(id) : 'silence'
    )
    expect(page.opened).toHaveLength(100)
    expect(Date.now() - started).toBeLessThan(28_000)
  })

  it('keeps loading a slow tweet while the next ones open, and drops the frames that answered', async () => {
    const screens = [
      timelineScreen(
        Array.from({ length: 60 }, (_, index) => `/a/status/${1000 + index}`)
      )
    ]
    const { result, page } = await collect(screens, id =>
      id === '1003'
        ? new Promise(resolve => setTimeout(() => resolve(anyTweet(id)), 7000))
        : anyTweet(id)
    )
    expect(result.unread).toEqual([])
    expect(result.count).toBe(60)
    expect(page.frameCounts).toEqual([25, 26, 10])
  })

  it('ends in time after a long scroll too', async () => {
    const started = Date.now()
    const screens = Array.from({ length: 11 }, (_, screen) =>
      timelineScreen(
        Array.from({ length: 9 }, (_, index) => `/a/status/${screen}${index}`)
      )
    )
    await collect(screens, id => (id === '00' ? anyTweet(id) : 'silence'))
    expect(Date.now() - started).toBeLessThan(25_200)
  })

  it('goes on when the first tweet never answers, or its page does not load', async () => {
    const screens = [timelineScreen(['/a/status/1', '/a/status/2'])]
    const silent = await collect(screens, id =>
      id === '1' ? 'silence' : anyTweet(id)
    )
    const failed = await collect(screens, id => {
      if (id === '1') throw new Error('net::ERR_ABORTED')
      return anyTweet(id)
    })
    for (const { result } of [silent, failed]) {
      expect(result.tweets.map(({ id }) => id)).toEqual(['2'])
      expect(result.unread).toEqual(['https://x.com/i/status/1'])
    }
  })

  it('tells a failed answer from a deleted tweet', async () => {
    const screens = [
      timelineScreen([
        '/a/status/1',
        '/a/status/2',
        '/a/status/3',
        '/a/status/4'
      ])
    ]
    const answers = { 2: 500, 3: 404, 4: 'not json' }
    const { result } = await collect(screens, id => answers[id] ?? anyTweet(id))
    expect(result.tweets.map(({ id }) => id)).toEqual(['1'])
    expect(result.unread).toEqual([
      'https://x.com/i/status/2',
      'https://x.com/i/status/4'
    ])
  })

  it('reads a profile whose name is Not found', async () => {
    const screen = timelineScreen(['/a/status/1']).replace(
      '<h1>microlink.io</h1>',
      '<h1>Not found</h1><a href="/a/verified_followers">1</a>'
    )
    expect((await collect([screen])).result.count).toBe(1)
    const old = screen.replace('/verified_followers', '/followers?ct=app')
    expect((await collect([old])).result.count).toBe(1)
  })

  it('returns the tweets X did send when others never answer', async () => {
    const screens = [
      timelineScreen(['/a/status/1', '/a/status/2', '/a/status/3'])
    ]
    const { result, page } = await collect(screens, id =>
      id === '2' ? 'silence' : anyTweet(id)
    )
    expect(result.tweets.map(({ id }) => id)).toEqual(['1', '3'])
    expect(result.unread).toEqual(['https://x.com/i/status/2'])
    expect(page.listeners.size).toBe(0)
  })

  it('fails with a readable error when the profile does not exist', async () => {
    const { page } = browserPage([
      '<main><p>This account doesn’t exist</p></main>'
    ])
    await expect(run({ page, url: 'https://x.com/nobody' })).rejects.toThrow(
      'Profile not found'
    )
  })

  it('fails with a readable error on the logged-out not-found page, which has headings', async () => {
    const { page } = browserPage([
      '<main><h1>Not found</h1><h1>Page not found</h1></main>'
    ])
    await expect(run({ page, url: 'https://x.com/nobody' })).rejects.toThrow(
      'Profile not found'
    )
  })

  it('fails when the only heading is Page not found', async () => {
    const { page } = browserPage(['<main><h1>Page not found</h1></main>'])
    await expect(run({ page, url: 'https://x.com/nobody' })).rejects.toThrow(
      'Profile not found'
    )
  })

  it('fails when the only heading is Not found', async () => {
    const { page } = browserPage(['<main><h1>Not found</h1></main>'])
    await expect(run({ page, url: 'https://x.com/nobody' })).rejects.toThrow(
      'Profile not found'
    )
  })

  it('fails when a later heading is Page not found', async () => {
    const { page } = browserPage([
      '<main><h1>Microlink</h1><h1>Page not found</h1></main>'
    ])
    await expect(run({ page, url: 'https://x.com/nobody' })).rejects.toThrow(
      'Profile not found'
    )
  })

  it('returns an empty list when X shows no tweets', async () => {
    const { result, page } = await collect([timelineScreen([])])
    expect(page.opened).toEqual([])
    expect(result).toEqual({
      username: 'microlinkhq',
      loggedIn: false,
      count: 0,
      tweets: [],
      unread: []
    })
  })
})

function timelineResponse ({ pinned, entries, body }) {
  if (body !== undefined) return body
  const instructions = [{ type: 'TimelineClearCache' }]
  if (pinned != null) {
    instructions.push({
      type: 'TimelinePinEntry',
      entry: { entryId: `tweet-${pinned}` }
    })
  }
  instructions.push({
    type: 'TimelineAddEntries',
    entries: [
      ...entries.map((entry, index) =>
        Array.isArray(entry)
          ? {
              entryId: `profile-originals-conversation-${index}`,
              content: {
                items: entry.map(id => ({
                  entryId: `profile-originals-conversation-${index}-tweet-${id}`
                }))
              }
            }
          : { entryId: `tweet-${entry}`, content: {} }
      ),
      {
        entryId: 'who-to-follow-1',
        content: { items: [{ entryId: 'who-to-follow-1-user-5512952' }] }
      },
      { entryId: 'cursor-bottom-1', content: { cursorType: 'Bottom' } }
    ]
  })
  return {
    data: { user: { result: { timeline: { timeline: { instructions } } } } }
  }
}

function sessionPage (pages) {
  const listeners = new Set()
  let delivered = 0
  const deliver = async () => {
    if (delivered >= pages.length) return
    const spec = pages[delivered++]
    const json = timelineResponse(spec)
    const response = {
      url: () =>
        'https://x.com/i/api/graphql/abc/UserOriginalsTimeline?variables=%7B%7D',
      json: async () => {
        if (spec.brokenJson === true) throw new Error('not json')
        return json
      }
    }
    const noise = {
      url: () => 'https://x.com/i/api/graphql/abc/UserByScreenName',
      json: async () => timelineResponse({ entries: ['777'] })
    }
    for (const listener of listeners) {
      await Promise.all([listener(noise), listener(response)])
    }
  }
  const document = new DOMParser().parseFromString(
    '<nav><button data-testid="SideNav_AccountSwitcher_Button"></button></nav><h1>Microlink</h1>',
    'text/html'
  )
  const window = {
    scrollTo: () => {
      void deliver()
    }
  }
  const page = {
    waitForSelector: vi.fn(async () => {}),
    on: vi.fn((_event, listener) => {
      listeners.add(listener)
    }),
    off: vi.fn((_event, listener) => {
      listeners.delete(listener)
    }),
    reload: vi.fn(async () => {
      await deliver()
    }),
    evaluate: vi.fn(async (fn, ...args) =>
      new Function(
        'document',
        'window',
        'args',
        `return (${fn.toString()})(...args)`
      )(document, window, args)
    )
  }
  return { page, delivered: () => delivered }
}

describe('Get Tweets recipe with an X session', () => {
  const run = compile(X_TWEETS_FUNCTION_CODE)

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  async function collect (pages) {
    const { page, delivered } = sessionPage(pages)
    withEmbeds(page, anyTweet)
    const pending = run({ page, url: 'https://x.com/microlinkhq' })
    await vi.runAllTimersAsync()
    return { result: await pending, delivered: delivered(), page }
  }

  const ids = (from, count) =>
    Array.from({ length: count }, (_, index) => String(from + index))

  it('reads the timeline API: pinned first, thread replies included, suggestions and cursors skipped', async () => {
    const { result, page } = await collect([
      { pinned: '9', entries: ['9', '1', ['2', '3'], '4'] }
    ])
    expect(result.tweets.map(tweet => [tweet.id, tweet.pinned])).toEqual([
      ['9', true],
      ['1', false],
      ['2', false],
      ['3', false],
      ['4', false]
    ])
    expect(result).toMatchObject({
      username: 'microlinkhq',
      loggedIn: true,
      count: 5
    })
    expect(page.off).toHaveBeenCalledWith('response', page.on.mock.calls[0][1])
  })

  it('moves a tweet to the front when the pin arrives after it was listed', async () => {
    const { result } = await collect([
      {
        entries: [],
        body: {
          data: {
            user: {
              result: {
                timeline: {
                  timeline: {
                    instructions: [
                      {
                        type: 'TimelineAddEntries',
                        entries: [
                          { entryId: 'tweet-1', content: {} },
                          { entryId: 'tweet-2', content: {} }
                        ]
                      },
                      {
                        type: 'TimelinePinEntry',
                        entry: { entryId: 'tweet-2' }
                      }
                    ]
                  }
                }
              }
            }
          }
        }
      }
    ])
    expect(result.tweets.map(tweet => [tweet.id, tweet.pinned])).toEqual([
      ['2', true],
      ['1', false]
    ])
  })

  it('puts a pinned tweet first when the pin shows up on a later page', async () => {
    const { result } = await collect([
      { entries: ['1', '2'] },
      { pinned: '9', entries: [] }
    ])
    expect(result.tweets.map(tweet => [tweet.id, tweet.pinned])).toEqual([
      ['9', true],
      ['1', false],
      ['2', false]
    ])
  })

  it(`scrolls page after page until ${MAX_X_TWEETS} tweets`, async () => {
    const pages = Array.from({ length: 8 }, (_, index) => ({
      entries: ids(1000 + index * 20, 20)
    }))
    const { result, delivered } = await collect(pages)
    expect(result.count).toBe(MAX_X_TWEETS)
    expect(result.tweets[MAX_X_TWEETS - 1].id).toBe(
      String(1000 + MAX_X_TWEETS - 1)
    )
    expect(delivered).toBe(MAX_X_TWEETS / 20)
  })

  it('waits for a first page that is slow to come', async () => {
    const failed = { entries: [], brokenJson: true }
    const { result } = await collect([
      ...Array.from({ length: 6 }, () => failed),
      { entries: ['1'] }
    ])
    expect(result.count).toBe(1)
  })

  it('lists no tweet from an instruction that is not a pin or a list', async () => {
    const instructions = [
      { type: 'TimelineReplaceEntry', entry: { entryId: 'tweet-5' } },
      { type: 'TimelineAddEntries', entries: [{ entryId: 'tweet-6' }] }
    ]
    const body = { data: { user: { result: { timeline: { instructions } } } } }
    const { result } = await collect([{ entries: [], body }])
    expect(result.tweets.map(({ id }) => id)).toEqual(['6'])
  })

  it('stops at the end of a short timeline', async () => {
    const started = Date.now()
    const { result, delivered } = await collect([
      { entries: ids(1, 20) },
      { entries: ids(21, 3) }
    ])
    expect(result.count).toBe(23)
    expect(delivered).toBe(2)
    expect(Date.now() - started).toBeLessThan(5000)
  })

  it('keeps scrolling through three timeline pages that add no tweets', async () => {
    const { result } = await collect([
      { entries: ids(1, 20) },
      { entries: [] },
      { entries: [] },
      { entries: [] },
      { entries: ids(21, 3) }
    ])
    expect(result.count).toBe(23)
  })

  it('returns an empty list for a profile with no tweets', async () => {
    const { result } = await collect([{ entries: [] }])
    expect(result).toEqual({
      username: 'microlinkhq',
      loggedIn: true,
      count: 0,
      tweets: [],
      unread: []
    })
  })

  it('fails with a readable error when the timeline never loads', async () => {
    const { page } = sessionPage([])
    const pending = expect(
      run({ page, url: 'https://x.com/nobody' })
    ).rejects.toThrow('Profile not found')
    await vi.runAllTimersAsync()
    await pending
  })

  it('reports a missing profile when every timeline response is an error', async () => {
    const { page } = sessionPage([
      { entries: [], brokenJson: true },
      { entries: [], body: { errors: [{ message: 'Rate limit exceeded' }] } }
    ])
    const pending = expect(
      run({ page, url: 'https://x.com/nobody' })
    ).rejects.toThrow('Profile not found')
    await vi.runAllTimersAsync()
    await pending
  })

  it('reads a timeline whose instructions sit on the timeline object', async () => {
    const { result } = await collect([
      {
        entries: [],
        body: {
          data: {
            user: {
              result: {
                timeline: {
                  instructions: [
                    { type: 'TimelinePinEntry', entry: { entryId: 'tweet-7' } },
                    {
                      type: 'TimelineAddEntries',
                      entries: [{ entryId: 'tweet-8', content: {} }]
                    }
                  ]
                }
              }
            }
          }
        }
      }
    ])
    expect(result.tweets.map(tweet => [tweet.id, tweet.pinned])).toEqual([
      ['7', true],
      ['8', false]
    ])
  })
})

describe('Get Profile recipe', () => {
  const run = compile(X_PROFILE_FUNCTION_CODE)
  const profile = async mutate =>
    await run({ page: browserPage([LOGGED_OUT_PROFILE], mutate).page })

  it('reads the header of a real logged-out x.com profile', async () => {
    expect(await profile()).toEqual({
      username: 'microlinkhq',
      name: 'microlink.io',
      bio: 'Microlink turns any link into screenshots, PDFs, previews, or structured data. No more Puppeteer clusters. Open source roots. Say hi to hello@microlink.io.',
      avatar:
        'https://pbs.twimg.com/profile_images/1999052896449576961/dnMOnDIe_400x400.jpg',
      banner:
        'https://pbs.twimg.com/profile_banners/912255209988136960/1786968009/1500x500',
      website: { label: 'microlink.io', url: 'https://t.co/nOHX6RMrLy' },
      joined: 'September 2017',
      following: 0,
      followers: 594,
      tweets: 279,
      url: 'https://x.com/microlinkhq'
    })
  })

  it('turns abbreviated counts into numbers', async () => {
    const result = await profile(document => {
      const followers = document.querySelector(
        'a[href$="/verified_followers"] span'
      )
      const following = document.querySelector('a[href$="/following"] span')
      if (followers != null) followers.textContent = '12.5K'
      if (following != null) following.textContent = '1,024'
    })
    expect(result.followers).toBe(12500)
    expect(result.following).toBe(1024)
  })

  it('reads million and billion counts', async () => {
    const result = await profile(document => {
      const followers = document.querySelector(
        'a[href$="/verified_followers"] span'
      )
      const following = document.querySelector('a[href$="/following"] span')
      if (followers != null) followers.textContent = '1.2M'
      if (following != null) following.textContent = '3B'
    })
    expect(result.followers).toBe(1_200_000)
    expect(result.following).toBe(3_000_000_000)
  })

  it('reads abbreviated, grouped, and singular post counts', async () => {
    for (const [label, count] of [
      ['12.5K posts', 12_500],
      ['1.5M posts', 1_500_000],
      ['2B posts', 2_000_000_000],
      ['1,024 posts', 1024],
      ['1 post', 1]
    ]) {
      const result = await profile(document => {
        const node = [...document.querySelectorAll('div')].find(
          item => item.textContent.trim() === '279 posts'
        )
        if (node != null) node.textContent = label
      })
      expect(result.tweets, label).toBe(count)
    }
  })

  it('takes the outbound t.co link, not another anchor', async () => {
    const result = await profile(document => {
      const website = document.querySelector(
        'a[href^="https://t.co/"][target="_blank"]'
      )
      const parent = website?.parentElement
      const plain = document.createElement('a')
      plain.href = 'https://t.co/not-the-website'
      plain.textContent = 'not the website'
      const blank = document.createElement('a')
      blank.href = 'https://example.com/elsewhere'
      blank.target = '_blank'
      blank.textContent = 'elsewhere'
      parent?.insertBefore(plain, website)
      parent?.insertBefore(blank, website)
    })
    expect(result.website).toEqual({
      label: 'microlink.io',
      url: 'https://t.co/nOHX6RMrLy'
    })
  })

  it('reads followers from a profile that links to /followers', async () => {
    const result = await profile(document => {
      const link = document.querySelector('a[href$="/verified_followers"]')
      if (link != null) link.setAttribute('href', '/microlinkhq/followers')
    })
    expect(result.followers).toBe(594)
  })

  it('leaves bio and website empty instead of borrowing them from a tweet', async () => {
    const result = await profile(document => {
      const header = [
        ...document.querySelectorAll('[dir="auto"], a[href^="https://t.co/"]')
      ].filter(node => node.closest('li') == null)
      for (const node of header) node.remove()
    })
    expect(result.bio).toBeNull()
    expect(result.website).toBeNull()
    expect(result.name).toBe('microlink.io')
  })

  it('leaves the join date empty instead of borrowing a link from a tweet', async () => {
    const result = await profile(document => {
      document.querySelector('a[href$="/about"]').remove()
      const link = document.createElement('a')
      link.setAttribute('href', 'https://example.com/about')
      link.textContent = 'Joined May 2020'
      document.querySelector('li').append(link)
    })
    expect(result.joined).toBeNull()
  })

  it('fails with a readable error when the profile does not exist', async () => {
    await expect(
      run({
        page: browserPage(['<main><p>This account doesn’t exist</p></main>'])
          .page
      })
    ).rejects.toThrow('Profile not found')
  })

  describe('with an X session', () => {
    const user = {
      __typename: 'User',
      core: {
        created_at: 'Mon Sep 25 09:59:25 +0000 2017',
        name: 'microlink.io',
        screen_name: 'microlinkhq'
      },
      profile_bio: {
        description: 'Microlink turns any link into structured data.',
        entities: {
          url: {
            urls: [
              {
                display_url: 'microlink.io',
                expanded_url: 'https://microlink.io'
              }
            ]
          }
        }
      },
      avatar: {
        image_url: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg'
      },
      banner: {
        image_url:
          'https://pbs.twimg.com/profile_banners/912255209988136960/1786968009'
      },
      website: { url: 'https://t.co/nOHX6RMrLy' },
      relationship_counts: { followers: 594, following: 0 },
      tweet_counts: { media_tweets: 110, tweets: 279 }
    }

    function loggedInProfilePage (result, reload = async () => {}) {
      const listeners = new Set()
      const document = new DOMParser().parseFromString(
        '<button data-testid="SideNav_AccountSwitcher_Button"></button><h1>Se unió</h1>',
        'text/html'
      )
      return {
        waitForSelector: vi.fn(async () => {}),
        on: vi.fn((_event, listener) => {
          listeners.add(listener)
        }),
        off: vi.fn((_event, listener) => {
          listeners.delete(listener)
        }),
        reload: vi.fn(async () => {
          const payloads = Array.isArray(result)
            ? result
            : [{ data: { user: result == null ? {} : { result } } }]
          await reload()
          const other = { ...user, core: { name: 'Someone else' } }
          const noise = {
            url: () => 'https://x.com/i/api/graphql/abc/Viewer',
            json: async () => ({ data: { user: { result: other } } })
          }
          for (const listener of [...listeners]) await listener(noise)
          for (const json of payloads) {
            const response = {
              url: () =>
                'https://x.com/i/api/graphql/abc/UserByScreenName?variables=%7B%7D',
              json: async () => {
                if (json instanceof Error) throw json
                return json
              }
            }
            for (const listener of [...listeners]) await listener(response)
          }
        }),
        evaluate: vi.fn(async (fn, ...args) =>
          new Function(
            'document',
            'args',
            `return (${fn.toString()})(...args)`
          )(document, args)
        )
      }
    }

    it('reads the profile from the X API, whatever language the account uses', async () => {
      expect(await run({ page: loggedInProfilePage(user) })).toEqual({
        username: 'microlinkhq',
        name: 'microlink.io',
        bio: 'Microlink turns any link into structured data.',
        avatar: 'https://pbs.twimg.com/profile_images/1/a_400x400.jpg',
        banner:
          'https://pbs.twimg.com/profile_banners/912255209988136960/1786968009/1500x500',
        website: { label: 'microlink.io', url: 'https://t.co/nOHX6RMrLy' },
        joined: 'September 2017',
        following: 0,
        followers: 594,
        tweets: 279,
        url: 'https://x.com/microlinkhq'
      })
    })

    it.each([
      ['a missing profile', null],
      ['a suspended profile', { __typename: 'UserUnavailable' }]
    ])('fails with a readable error for %s', async (_label, result) => {
      await expect(run({ page: loggedInProfilePage(result) })).rejects.toThrow(
        'Profile not found'
      )
    })

    it('leaves empty what the account has not filled in', async () => {
      const { core, __typename } = user
      const bare = {
        __typename,
        core: { name: core.name, screen_name: core.screen_name },
        profile_bio: { description: '' }
      }
      expect(await run({ page: loggedInProfilePage(bare) })).toMatchObject({
        bio: null,
        avatar: null,
        banner: null,
        website: null,
        joined: null,
        followers: null
      })
    })

    it('fails at once when the page does not reload', async () => {
      const page = loggedInProfilePage(user, async () => {
        throw new Error('net::ERR_ABORTED')
      })
      await expect(run({ page })).rejects.toThrow('Profile not found')
      expect(page.off).toHaveBeenCalledOnce()
    })

    it('stops waiting for a profile that never comes', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] })
      const pending = expect(
        run({ page: loggedInProfilePage([]) })
      ).rejects.toThrow('Profile not found')
      await vi.runAllTimersAsync()
      await pending
      vi.useRealTimers()
    })

    it('ignores a non-profile payload and reads the next response', async () => {
      await expect(
        run({
          page: loggedInProfilePage([
            new Error('not json'),
            { errors: [{ message: 'Rate limit exceeded' }] },
            { data: { user: { result: user } } }
          ])
        })
      ).resolves.toMatchObject({
        username: 'microlinkhq',
        name: 'microlink.io'
      })
    })
  })

  it('fails with a readable error on the logged-out not-found page instead of naming the profile "Not found"', async () => {
    await expect(
      run({
        page: browserPage([
          '<main><h1>Not found</h1><h1>Page not found</h1></main>'
        ]).page
      })
    ).rejects.toThrow('Profile not found')
  })

  it('reads the links that X points at its app', async () => {
    const plain = await profile()
    const toApp = await profile(document => {
      for (const link of document.querySelectorAll('a[href^="/"]')) {
        const path = link.getAttribute('href')
        link.setAttribute(
          'href',
          `https://m.x.com${path}?launch_app_store=true&ct=engagement_generic`
        )
      }
    })
    expect(toApp).toEqual(plain)
  })

  it('does not take the name for the bio', async () => {
    const nameAround = document => {
      const heading = document.querySelector('h1')
      heading.setAttribute('dir', 'auto')
      const bar = document.createElement('div')
      bar.setAttribute('dir', 'auto')
      bar.textContent = heading.textContent
      document.querySelector('main').prepend(bar)
    }
    expect((await profile(nameAround)).bio).toMatch(/^Microlink turns/)
    const withoutBio = await profile(document => {
      nameAround(document)
      const isBio = node =>
        node.closest('li') == null && node.textContent.startsWith('Microlink')
      ;[...document.querySelectorAll('[dir="auto"]')].find(isBio).remove()
    })
    expect(withoutBio.bio).toBeNull()
  })

  it('reads a profile whose name is Not found', async () => {
    const result = await profile(document => {
      document.querySelector('h1').textContent = 'Not found'
    })
    expect(result).toMatchObject({ name: 'Not found', followers: 594 })
  })

  it('fails when the only heading is Page not found', async () => {
    await expect(
      run({ page: browserPage(['<main><h1>Page not found</h1></main>']).page })
    ).rejects.toThrow('Profile not found')
  })
})
