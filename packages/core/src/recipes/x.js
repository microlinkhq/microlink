'use strict'

const { indent } = require('./indent')
const { normalizeUrl } = require('./normalize-url')

const X_HOSTS = new Set([
  'x.com',
  'twitter.com',
  'mobile.x.com',
  'mobile.twitter.com',
  'm.twitter.com'
])

const RESERVED_X_PATHS = new Set([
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
  'tos'
])

const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/
const X_TWEET_ID = /^\d{1,20}$/
const X_TWEET_PATH =
  /^\/(?:i\/web|([A-Za-z0-9_]{1,15}))\/status(?:es)?\/(\d{1,20})/
const X_ARTICLE_PATH = /^\/([A-Za-z0-9_]{1,15})\/article\/(\d{1,20})/

const MAX_X_TWEETS = 100

const X_TWEET_EMBED_URL = 'https://platform.twitter.com/embed/Tweet.html'

/** The tweet card on the embed page; x.com itself hides the tweet behind a login overlay. */
const X_TWEET_EMBED_ELEMENT = 'article'

const X_TWEET_SINGLE_PHOTO_FRAME =
  "article:not(:has(a[href*='/photo/2'])) a[href*='/photo/1'] > div"
const X_TWEET_PHOTO = "[aria-label='Image'] > img"
const X_TWEET_SQUARE_SPACER = `${X_TWEET_SINGLE_PHOTO_FRAME} > div:first-child:not(:has(img)):has(+ div:last-child > ${X_TWEET_PHOTO})`
const X_TWEET_PHOTO_WRAPPER = `${X_TWEET_SINGLE_PHOTO_FRAME} > div:first-child:not(:has(img)) + div:last-child:has(> ${X_TWEET_PHOTO})`

const X_TWEET_UNCROP_STYLES = [
  `${X_TWEET_SQUARE_SPACER} { display: none !important }`,
  `${X_TWEET_PHOTO_WRAPPER} { position: relative !important }`,
  `${X_TWEET_PHOTO_WRAPPER} > [aria-label='Image'] { position: relative !important; margin: 0 !important }`,
  `${X_TWEET_PHOTO_WRAPPER} > [aria-label='Image'] > img { position: static !important; display: block !important; width: 100% !important; height: auto !important }`
].join('\n')

const X_SESSION_HEADER = 'x-api-header-cookie'

const X_AUTH_TOKEN = /^[A-Za-z0-9]+$/

function normalizeXAuthToken (input) {
  const pasted = input.trim().replace(/^"|"$/g, '')
  const value =
    pasted.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1]?.trim() ?? pasted
  return X_AUTH_TOKEN.test(value) ? value : ''
}

function xSessionHeaders (input) {
  const token = normalizeXAuthToken(input)
  return token === ''
    ? undefined
    : { [X_SESSION_HEADER]: `auth_token=${token}` }
}

function parseXUrl (input) {
  const normalized = normalizeUrl(input)
  if (normalized == null) return null
  const url = new URL(normalized)
  return X_HOSTS.has(url.hostname.replace(/^www\./, '')) ? url : null
}

function isProfileHandle (value) {
  return X_HANDLE.test(value) && !RESERVED_X_PATHS.has(value.toLowerCase())
}

function resolveXProfileUrl (input) {
  const trimmed = input.trim().replace(/^@/, '')
  if (isProfileHandle(trimmed)) return `https://x.com/${trimmed}`
  const url = parseXUrl(trimmed)
  if (url == null) return null
  const handle = url.pathname.split('/')[1] ?? ''
  return isProfileHandle(handle) ? `https://x.com/${handle}` : null
}

function resolveXTweetUrl (input) {
  const trimmed = input.trim()
  if (X_TWEET_ID.test(trimmed)) return `https://x.com/i/status/${trimmed}`
  const url = parseXUrl(trimmed)
  const match = url?.pathname.match(X_TWEET_PATH)
  return match == null
    ? null
    : `https://x.com/${match[1] ?? 'i'}/status/${match[2]}`
}

function resolveXTweetEmbedUrl (input) {
  const id =
    resolveXTweetUrl(input)?.match(/\/status\/(\d+)/)?.[1] ??
    embeddedTweetId(input)
  return id == null ? null : `${X_TWEET_EMBED_URL}?id=${id}`
}

function embeddedTweetId (input) {
  const normalized = normalizeUrl(input)
  if (normalized == null) return null
  const url = new URL(normalized)
  const id = url.searchParams.get('id') ?? ''
  // The host serves this file on both http and https. The path is case-sensitive:
  // tweet.html is not the embed page.
  const isEmbedPage =
    url.hostname === 'platform.twitter.com' &&
    url.port === '' &&
    url.pathname === '/embed/Tweet.html'
  return isEmbedPage && X_TWEET_ID.test(id) ? id : null
}

function resolveXArticleUrl (input) {
  const tweet = resolveXTweetUrl(input)
  if (tweet != null) return tweet
  const match = parseXUrl(input.trim())?.pathname.match(X_ARTICLE_PATH)
  return match == null ? null : `https://x.com/${match[1]}/article/${match[2]}`
}

const X_TWEET_HELPERS = `const expandText = tweet => {
  let text = tweet.text ?? ''
  for (const link of tweet.entities?.urls ?? []) text = text.replaceAll(link.url, link.expanded_url)
  for (const item of tweet.entities?.media ?? []) text = text.replaceAll(item.url, '')
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim()
}

const bestVideo = item => {
  const variants = (item.video_info?.variants ?? []).filter(variant => variant.content_type === 'video/mp4')
  return variants.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.url ?? null
}

const toTweet = tweet => ({
  id: tweet.id_str,
  url: 'https://x.com/' + tweet.user.screen_name + '/status/' + tweet.id_str,
  text: expandText(tweet),
  createdAt: tweet.created_at,
  lang: tweet.lang,
  author: {
    name: tweet.user.name,
    username: tweet.user.screen_name,
    avatar: tweet.user.profile_image_url_https?.replace('_normal', '_400x400') ?? null,
    verified: tweet.user.is_blue_verified === true
  },
  likes: tweet.favorite_count ?? 0,
  replies: tweet.conversation_count ?? 0,
  media: (tweet.mediaDetails ?? []).map(item => ({
    type: item.type,
    url: item.media_url_https,
    video: bestVideo(item)
  })),
  article: tweet.article == null
    ? null
    : {
        title: tweet.article.title,
        preview: tweet.article.preview_text,
        cover: tweet.article.cover_media?.media_info?.original_img_url ?? null,
        url: 'https://x.com/i/article/' + tweet.article.rest_id
      },
  quoted: tweet.quoted_tweet?.user == null ? null : toTweet(tweet.quoted_tweet)
})

const readTweets = async (ids, deadline) => {
  const EMBED_URL = '${X_TWEET_EMBED_URL}?id='
  const FRAMES = 25
  const POLL_MS = 50
  const BATCH_MS = 5000
  const answers = new Map()

  const onResponse = async response => {
    const { hostname, pathname, searchParams } = new URL(response.url())
    if (hostname !== 'cdn.syndication.twimg.com' || pathname !== '/tweet-result') return
    const id = searchParams.get('id')
    if (response.status() === 404) return answers.set(id, null)
    const tweet = response.status() === 200 ? await response.json().catch(() => undefined) : undefined
    answers.set(id, tweet && (tweet.__typename === 'Tweet' ? toTweet(tweet) : null))
  }

  const showTweets = (urls, loading) => page.evaluate((urls, loading) => {
    const kept = [...document.querySelectorAll('iframe')].filter(({ src }) => loading.includes(src))
    for (const node of [...document.body.childNodes]) if (!kept.includes(node)) node.remove()
    document.body.append(...urls.map(url => {
      const frame = document.createElement('iframe')
      frame.src = url
      return frame
    }))
  }, urls, loading)

  const answered = async (batch, until) => {
    while (batch.some(id => !answers.has(id)) && Date.now() < Math.min(until, deadline)) {
      await new Promise(resolve => setTimeout(resolve, POLL_MS))
    }
  }

  page.on('response', onResponse)
  try {
    await page.goto(EMBED_URL + ids[0], { waitUntil: 'domcontentloaded', timeout: Math.max(1, deadline - Date.now()) }).catch(() => {})
    await answered(ids.slice(0, 1), Date.now() + BATCH_MS)
    for (let index = 1; index < ids.length && Date.now() < deadline; index += FRAMES) {
      const batch = ids.slice(index, index + FRAMES)
      const loading = ids.slice(1, index).filter(id => !answers.has(id))
      await showTweets(batch.map(id => EMBED_URL + id), loading.map(id => EMBED_URL + id))
      await answered(batch, Date.now() + BATCH_MS)
    }
    await answered(ids, deadline)
  } finally {
    page.off('response', onResponse)
  }
  if ([...answers.values()].every(tweet => tweet === undefined)) throw new Error('X did not return the tweet: try again later')
  return answers
}`

const X_TWEET_FUNCTION_CODE = `async ({ page, url }) => {
${indent(X_TWEET_HELPERS)}

  const { pathname, searchParams } = new URL(url)
  const id = pathname.match(/\\/status\\/(\\d+)/)?.[1] ?? searchParams.get('id')
  if (id == null) throw new Error('Expected a tweet URL like https://x.com/user/status/123')
  const tweet = (await readTweets([id], Date.now() + 12000)).get(id)
  if (tweet == null) throw new Error('Tweet not found: deleted, private, protected, age-restricted')
  return tweet
}`

const X_TWEETS_FUNCTION_CODE = `async ({ page, url }) => {
${indent(X_TWEET_HELPERS)}

  const MAX_TWEETS = ${MAX_X_TWEETS}
  const MAX_SCROLLS = 10
  const SCROLL_PAUSE_MS = 1000
  const TWEET_SELECTOR = 'li > [data-href*="/status/"]'
  const SESSION_NAV_SELECTOR = '[data-testid="SideNav_AccountSwitcher_Button"]'
  const TIMELINE_OPERATION = '/UserOriginalsTimeline'
  const TIMELINE_BUDGET_MS = 8000
  const RELOAD_MS = 8000
  const RUN_MS = 25000
  const deadline = Date.now() + RUN_MS
  const TIMELINE_PAUSE_MS = 600
  const TIMELINE_IDLE_PASSES = 4

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

  const visibleTweets = () => page.evaluate(selector => [...document.querySelectorAll(selector)].map(node => ({
    id: node.getAttribute('data-href').match(/\\/status\\/(\\d+)/)?.[1],
    pinned: node.closest('li')?.textContent.trim().startsWith('Pinned') === true
  })), TWEET_SELECTOR)

  const scrollLoggedOut = async () => {
    const found = new Map()
    for (let scroll = 0; scroll <= MAX_SCROLLS && found.size < MAX_TWEETS; scroll++) {
      const before = found.size
      for (const tweet of await visibleTweets()) {
        if (tweet.id != null && !found.has(tweet.id)) found.set(tweet.id, tweet)
      }
      if (scroll > 0 && found.size === before) break
      await page.evaluate(() => window.scrollBy(0, document.body.scrollHeight))
      await sleep(SCROLL_PAUSE_MS)
    }
    return found
  }

  const timelineTweets = json => {
    const timeline = json?.data?.user?.result?.timeline
    const instructions = (timeline?.timeline ?? timeline)?.instructions
    if (!Array.isArray(instructions)) return null
    const tweets = []
    const add = (entryId, pinned) => {
      const id = entryId?.match(/(?:^|-)tweet-(\\d+)$/)?.[1]
      if (id != null) tweets.push({ id, pinned })
    }
    for (const instruction of instructions) {
      if (instruction.type === 'TimelinePinEntry') add(instruction.entry?.entryId, true)
      for (const entry of instruction.entries ?? []) {
        add(entry.entryId, false)
        for (const item of entry.content?.items ?? []) add(item.entryId, false)
      }
    }
    return tweets
  }

  const scrollLoggedIn = async () => {
    const found = new Map()
    let pages = 0
    const onResponse = async response => {
      if (!response.url().includes(TIMELINE_OPERATION)) return
      const json = await response.json().catch(() => null)
      const tweets = timelineTweets(json)
      if (tweets == null) return
      pages++
      for (const tweet of tweets) {
        if (!tweet.pinned) {
          if (!found.has(tweet.id)) found.set(tweet.id, tweet)
          continue
        }
        found.delete(tweet.id)
        const ordered = [[tweet.id, tweet], ...found]
        found.clear()
        for (const [id, item] of ordered) found.set(id, item)
      }
    }
    page.on('response', onResponse)
    try {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: RELOAD_MS }).catch(() => {})
      const started = Date.now()
      let idle = 0
      while (found.size < MAX_TWEETS && idle < TIMELINE_IDLE_PASSES) {
        if (Date.now() - started > TIMELINE_BUDGET_MS) break
        const before = found.size
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
        await sleep(TIMELINE_PAUSE_MS)
        idle = pages > 0 && found.size === before ? idle + 1 : 0
      }
    } finally {
      page.off('response', onResponse)
    }
    if (pages === 0) throw new Error('Profile not found: check the username')
    return found
  }

  await page.waitForSelector(TWEET_SELECTOR + ', ' + SESSION_NAV_SELECTOR, { timeout: 8000 }).catch(() => {})
  const loggedIn = await page.evaluate(selector => document.querySelector(selector) != null, SESSION_NAV_SELECTOR)
  if (!loggedIn) {
    const profileExists = await page.evaluate(() => {
      const headings = [...document.querySelectorAll('h1')].map(node => node.textContent.trim())
      const hasFollowers = [...document.querySelectorAll('a[href]')].some(link => /\\/(verified_)?followers(\\?|$)/.test(link.getAttribute('href')))
      return hasFollowers || (headings.length > 0 && !headings.some(heading => /^(page )?not found$/i.test(heading)))
    })
    if (!profileExists) throw new Error('Profile not found: check the username')
  }
  const found = loggedIn ? await scrollLoggedIn() : await scrollLoggedOut()

  const listed = [...found.values()].slice(0, MAX_TWEETS)
  const answers = listed.length === 0 ? new Map() : await readTweets(listed.map(tweet => tweet.id), deadline)
  const tweets = listed.flatMap(({ id, pinned }) => {
    const tweet = answers.get(id)
    return tweet == null ? [] : [{ ...tweet, pinned }]
  })
  const unread = listed.filter(({ id }) => answers.get(id) === undefined).map(({ id }) => 'https://x.com/i/status/' + id)
  if (tweets.length === 0 && unread.length > 0) throw new Error('X did not return the tweets: try again later')

  return { username: new URL(url).pathname.split('/')[1], loggedIn, count: tweets.length, tweets, unread }
}`

const X_PROFILE_FUNCTION_CODE = `async ({ page }) => {
  const SESSION_NAV_SELECTOR = '[data-testid="SideNav_AccountSwitcher_Button"]'
  const PROFILE_OPERATION = '/UserByScreenName'
  const PROFILE_RESPONSE_MS = 8000

  const profileFromApi = () => new Promise(resolve => {
    const done = user => {
      clearTimeout(timer)
      page.off('response', onResponse)
      resolve(user)
    }
    const onResponse = async response => {
      if (!response.url().includes(PROFILE_OPERATION)) return
      const json = await response.json().catch(() => null)
      const user = json?.data?.user
      if (user == null) return
      done(user.result ?? null)
    }
    const timer = setTimeout(() => done(null), PROFILE_RESPONSE_MS)
    page.on('response', onResponse)
    page.reload({ waitUntil: 'domcontentloaded' }).catch(() => done(null))
  })

  const toProfile = user => {
    if (user?.__typename !== 'User') return null
    const website = user.profile_bio?.entities?.url?.urls?.[0]
    return {
      username: user.core?.screen_name ?? null,
      name: user.core?.name ?? null,
      bio: user.profile_bio?.description || null,
      avatar: user.avatar?.image_url?.replace('_normal.', '_400x400.') ?? null,
      banner: user.banner?.image_url == null ? null : user.banner.image_url + '/1500x500',
      website: user.website?.url == null ? null : { label: website?.display_url ?? user.website.url, url: user.website.url },
      joined: user.core?.created_at == null ? null : new Date(user.core.created_at).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      following: user.relationship_counts?.following ?? null,
      followers: user.relationship_counts?.followers ?? null,
      tweets: user.tweet_counts?.tweets ?? null,
      url: 'https://x.com/' + user.core?.screen_name
    }
  }

  await page.waitForSelector('h1, ' + SESSION_NAV_SELECTOR, { timeout: 8000 }).catch(() => {})
  const loggedIn = await page.evaluate(selector => document.querySelector(selector) != null, SESSION_NAV_SELECTOR)
  if (loggedIn) {
    const profile = toProfile(await profileFromApi())
    if (profile == null) throw new Error('Profile not found: check the username')
    return profile
  }

  const profile = await page.evaluate(() => {
    const MULTIPLIERS = { K: 1e3, M: 1e6, B: 1e9 }
    const toNumber = value => {
      const match = value?.trim().replace(/,/g, '').match(/^([\\d.]+)([KMB])?$/)
      return match == null ? null : Math.round(Number(match[1]) * (MULTIPLIERS[match[2]] ?? 1))
    }
    const outsideTimeline = node => node.closest('li') == null
    const first = selector => [...document.querySelectorAll(selector)].find(outsideTimeline) ?? null
    const linkTo = path => [...document.querySelectorAll('a[href]')]
      .find(link => outsideTimeline(link) && path.test(link.getAttribute('href').split('?')[0]))
    const countOf = link => toNumber(link?.querySelector('span')?.textContent)

    const name = first('h1')
    const followers = linkTo(/\\/(verified_)?followers$/)
    if (name == null || (followers == null && /^(page )?not found$/i.test(name.textContent.trim()))) return null
    const bio = [...document.querySelectorAll('[dir="auto"]')]
      .find(node => outsideTimeline(node) && name.compareDocumentPosition(node) === Node.DOCUMENT_POSITION_FOLLOWING)
    const website = first('a[href^="https://t.co/"][target="_blank"]')
    const postsLabel = [...document.querySelectorAll('div')]
      .map(node => node.textContent.trim().match(/^([\\d.,]+[KMB]?) posts?$/))
      .find(match => match != null)

    return {
      username: location.pathname.split('/')[1],
      name: name.textContent.trim(),
      bio: bio?.textContent.trim() ?? null,
      avatar: linkTo(/\\/photo$/)?.querySelector('img')?.src ?? null,
      banner: linkTo(/\\/header_photo$/)?.querySelector('img')?.src ?? null,
      website: website == null ? null : { label: website.textContent.trim(), url: website.href },
      joined: linkTo(/\\/about$/)?.textContent.replace(/^Joined\\s*/, '').trim() ?? null,
      following: countOf(linkTo(/\\/following$/)),
      followers: countOf(followers),
      tweets: toNumber(postsLabel?.[1]),
      url: location.href
    }
  })
  if (profile == null) throw new Error('Profile not found: check the username')
  return profile
}`

module.exports = {
  MAX_X_TWEETS,
  X_TWEET_EMBED_ELEMENT,
  X_TWEET_UNCROP_STYLES,
  X_SESSION_HEADER,
  normalizeXAuthToken,
  xSessionHeaders,
  resolveXProfileUrl,
  resolveXTweetUrl,
  resolveXTweetEmbedUrl,
  resolveXArticleUrl,
  X_TWEET_FUNCTION_CODE,
  X_TWEETS_FUNCTION_CODE,
  X_PROFILE_FUNCTION_CODE
}
