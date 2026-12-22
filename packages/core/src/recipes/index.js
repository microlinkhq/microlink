'use strict'

const { MicrolinkError } = require('@microlink/mql')

const { auditBatch, auditCall } = require('./seo/audit-cursor')
const { LOAD_METRICS_FUNCTION_CODE } = require('./load-metrics')
const { normalizeUrl } = require('./normalize-url')
const { SEO_AUDIT_FUNCTION_CODE } = require('./seo/audit-code')
const {
  code: SEO_AUDIT_FUNCTION_MINIFIED_CODE
} = require('./seo/audit-code.min.json')
const { SEO_CRAWLERS_FUNCTION_CODE } = require('./seo/crawlers-code')
const { SEO_LINKS_FUNCTION_CODE } = require('./seo/links-code')
const { SEO_PAGE_FUNCTION_CODE } = require('./seo/page-code')
const { SEO_SITEMAP_FUNCTION_CODE } = require('./seo/sitemap-code')
const crawlers = require('./seo/crawlers')
const limits = require('./seo/limits')
const protocol = require('./seo/protocol')
const sites = require('./sites')
const x = require('./x')

const { SEO_LIMITS } = limits

const AMAZON_PRODUCT_RULES = {
  title: { selector: '#title', attr: 'text', type: 'title' },
  price: {
    selector: "input[name='items[0.base][customerVisiblePrice][amount]']",
    attr: 'value',
    type: 'number'
  },
  currency: {
    selector: "input[name='items[0.base][customerVisiblePrice][currencyCode]']",
    attr: 'value',
    type: 'string'
  },
  rating: {
    selector: '#acrPopover .a-icon-alt, #acrCustomerReviewLink .a-icon-alt',
    attr: 'text',
    type: 'string'
  },
  reviews: {
    selector: '#acrCustomerReviewLink [aria-label]',
    attr: 'text',
    type: 'string'
  },
  image: {
    selector: '#landingImage, #main-image',
    attr: 'src',
    type: 'image'
  }
}

const metadata = { method: 'metadata', options: { palette: true } }
const screenshot = { method: 'screenshot', options: { type: 'png' } }

const elementScreenshot = (element, options) => ({
  method: 'screenshot',
  options: { type: 'png', element, ...options }
})

const SITE = {
  label: 'site URL',
  example: 'https://example.com',
  resolve: normalizeUrl
}
const PAGE = {
  label: 'page URL',
  example: 'https://example.com/blog',
  resolve: normalizeUrl
}
const TWEET = {
  label: 'tweet URL or id',
  example: 'https://x.com/microlinkhq/status/2104595037741101529',
  resolve: x.resolveXTweetUrl
}
const X_PROFILE = {
  label: 'X handle or profile URL',
  example: '@microlinkhq',
  resolve: x.resolveXProfileUrl
}
const INSTAGRAM_POST = {
  label: 'Instagram post or reel URL',
  example: 'https://www.instagram.com/p/DcOX3hWFiey',
  resolve: sites.resolveInstagramPostUrl
}
const YOUTUBE_VIDEO = {
  label: 'YouTube video URL or id',
  example: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  resolve: sites.resolveYouTubeVideoUrl
}
const TIKTOK_VIDEO = {
  label: 'TikTok video URL',
  example: 'https://www.tiktok.com/@scout2015/video/6718335390845095173',
  resolve: sites.resolveTikTokVideoUrl
}
const FACEBOOK_POST = {
  label: 'Facebook post, reel or video URL',
  example: 'https://www.facebook.com/facebook/videos/10153231379946729/',
  resolve: sites.resolveFacebookUrl
}
const AMAZON_PRODUCT = {
  label: 'Amazon product URL or ASIN',
  example: 'https://www.amazon.com/dp/0735211299',
  resolve: sites.resolveAmazonProductUrl
}
const LINKEDIN_POST = {
  label: 'LinkedIn post URL',
  example:
    'https://www.linkedin.com/posts/satyanadella_my-annual-letter-building-the-frontier-ecosystem-activity-7518773411783921665-oUCW',
  resolve: sites.resolveLinkedInPostUrl
}
const SUBSTACK_POST = {
  label: 'Substack post URL, custom domains included',
  example: 'https://garymarcus.substack.com/p/is-agi-the-right-goal-for-ai',
  resolve: sites.resolveSubstackPostUrl
}
const SPOTIFY_LINK = {
  label: 'Spotify link or URI',
  example: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
  resolve: sites.resolveSpotifyUrl
}
const GITHUB_REPO = {
  label: 'GitHub repository URL or owner/repo',
  example: 'https://github.com/microlinkhq/browserless',
  resolve: sites.resolveGitHubRepoUrl
}

/**
 * Every recipe, by site and action. `method` is the client method it runs,
 * with `options`, and `code` or `rules` where that method takes them.
 */
const RECIPES = {
  seo: {
    audit: {
      description:
        'facts of every page in the sitemaps (status, title, description, headings, noindex, canonicals, words), a batch per call',
      input: SITE,
      method: 'function',
      code: SEO_AUDIT_FUNCTION_MINIFIED_CODE
    },
    page: {
      description:
        'search tags, headings, structured data, social tags and image alt text of one page, with its issues',
      input: PAGE,
      method: 'function',
      code: SEO_PAGE_FUNCTION_CODE
    },
    sitemap: {
      description:
        'the sitemaps of a site, the URLs they list and their errors',
      input: SITE,
      method: 'function',
      code: SEO_SITEMAP_FUNCTION_CODE
    },
    crawlers: {
      description:
        'which search and AI crawlers robots.txt allows (Googlebot, GPTBot, ClaudeBot…)',
      input: SITE,
      method: 'function',
      code: SEO_CRAWLERS_FUNCTION_CODE
    },
    links: {
      description: `broken links among up to ${SEO_LIMITS.checkedLinks} same-site links of a page`,
      input: PAGE,
      method: 'function',
      code: SEO_LINKS_FUNCTION_CODE
    }
  },
  x: {
    tweet: {
      description: 'text, author, likes, replies, media and quoted tweet',
      input: { ...TWEET, resolve: x.resolveXTweetEmbedUrl },
      method: 'function',
      code: x.X_TWEET_FUNCTION_CODE
    },
    screenshot: {
      description: 'image of the tweet card alone',
      input: { ...TWEET, resolve: x.resolveXTweetEmbedUrl },
      ...elementScreenshot(x.X_TWEET_EMBED_ELEMENT, {
        styles: x.X_TWEET_UNCROP_STYLES
      })
    },
    tweets: {
      takesSession: true,
      description:
        'latest tweets of a profile, pinned first: about 5, or dozens with `authToken`; `unread` lists the ones X did not return in time',
      input: X_PROFILE,
      method: 'function',
      code: x.X_TWEETS_FUNCTION_CODE
    },
    profile: {
      takesSession: true,
      description: 'name, bio, avatar, banner and follower counts',
      input: X_PROFILE,
      method: 'function',
      code: x.X_PROFILE_FUNCTION_CODE
    },
    article: {
      description: 'a long-form article as Markdown',
      input: {
        label: 'X article URL, or the tweet that shares it',
        example: 'https://x.com/thedankoe/status/2010751592346030461',
        resolve: x.resolveXArticleUrl
      },
      method: 'markdown'
    }
  },
  instagram: {
    post: {
      description: 'caption, author, likes, comments and cover image',
      input: INSTAGRAM_POST,
      ...metadata
    },
    embed: {
      description: 'official embed HTML',
      input: INSTAGRAM_POST,
      method: 'embed'
    },
    screenshot: {
      description: 'image of the post card alone',
      input: { ...INSTAGRAM_POST, resolve: sites.resolveInstagramEmbedUrl },
      ...elementScreenshot(sites.INSTAGRAM_EMBED_ELEMENT)
    },
    profile: {
      description: 'name, bio, avatar, follower, following and post counts',
      input: {
        label: 'Instagram handle or profile URL',
        example: '@natgeo',
        resolve: sites.resolveInstagramProfileUrl
      },
      ...metadata
    }
  },
  youtube: {
    transcript: {
      description: 'what is said in the video, as Markdown',
      input: YOUTUBE_VIDEO,
      method: 'markdown'
    },
    metadata: {
      description: 'title, channel, description, publish date and thumbnail',
      input: YOUTUBE_VIDEO,
      ...metadata
    },
    video: {
      description: 'direct video file URL',
      input: YOUTUBE_VIDEO,
      method: 'video'
    },
    audio: {
      description: 'direct audio file URL',
      input: YOUTUBE_VIDEO,
      method: 'audio'
    },
    embed: {
      description: 'official player HTML',
      input: YOUTUBE_VIDEO,
      method: 'embed'
    }
  },
  tiktok: {
    metadata: {
      description: 'caption, author, date and cover image of a video',
      input: TIKTOK_VIDEO,
      ...metadata
    },
    audio: {
      description: 'the sound of a video as an audio file URL',
      input: TIKTOK_VIDEO,
      method: 'audio'
    },
    embed: {
      description: 'official embed HTML',
      input: TIKTOK_VIDEO,
      method: 'embed'
    },
    screenshot: {
      description: 'image of the video in its player; needs the full video URL',
      input: { ...TIKTOK_VIDEO, resolve: sites.resolveTikTokPlayerUrl },
      ...screenshot
    },
    profile: {
      description: 'name, bio and avatar',
      input: {
        label: 'TikTok handle or profile URL',
        example: '@scout2015',
        resolve: sites.resolveTikTokProfileUrl
      },
      ...metadata
    }
  },
  facebook: {
    post: {
      description:
        'text, views, reactions and image of a public post, reel or video',
      input: FACEBOOK_POST,
      ...metadata
    },
    embed: {
      description: 'official player HTML',
      input: FACEBOOK_POST,
      method: 'embed'
    },
    screenshot: {
      description: 'image of a public post, reel or page',
      input: FACEBOOK_POST,
      ...screenshot
    },
    page: {
      description: 'name, description, followers and avatar of a public page',
      input: {
        label: 'Facebook page URL',
        example: 'https://www.facebook.com/Meta',
        resolve: sites.resolveFacebookUrl
      },
      ...metadata
    }
  },
  amazon: {
    product: {
      description: 'title, price, currency, rating, review count and image',
      input: AMAZON_PRODUCT,
      method: 'extract',
      rules: AMAZON_PRODUCT_RULES
    },
    screenshot: {
      description: 'image of the product page',
      input: AMAZON_PRODUCT,
      ...screenshot
    }
  },
  linkedin: {
    profile: {
      description:
        'name, headline and avatar of a person, or a company page with followers',
      input: {
        label: 'LinkedIn profile, company, school or showcase URL',
        example: 'https://www.linkedin.com/company/microsoft',
        resolve: sites.resolveLinkedInProfileUrl
      },
      ...metadata
    },
    post: {
      description: 'text, author and image of a public post',
      input: LINKEDIN_POST,
      ...metadata
    },
    screenshot: {
      description: 'image of the post card alone',
      input: { ...LINKEDIN_POST, resolve: sites.resolveLinkedInPostEmbedUrl },
      ...elementScreenshot(sites.LINKEDIN_EMBED_ELEMENT)
    }
  },
  substack: {
    article: {
      description: 'full text of a post as Markdown',
      input: SUBSTACK_POST,
      method: 'markdown'
    },
    metadata: {
      description: 'title, subtitle, author, date and cover image',
      input: SUBSTACK_POST,
      ...metadata
    },
    screenshot: {
      description: 'image of the post',
      input: SUBSTACK_POST,
      ...screenshot
    }
  },
  spotify: {
    metadata: {
      description:
        'title, artist and cover art of a track, album, playlist or episode',
      input: SPOTIFY_LINK,
      ...metadata
    },
    audio: {
      description: '30 second preview as an MP3 URL',
      input: SPOTIFY_LINK,
      method: 'audio'
    },
    embed: {
      description: 'official player HTML',
      input: SPOTIFY_LINK,
      method: 'embed'
    }
  },
  github: {
    repo: {
      description: 'description, owner and social image of a repository',
      input: GITHUB_REPO,
      ...metadata
    },
    readme: {
      description: 'README of a repository as Markdown',
      input: GITHUB_REPO,
      method: 'markdown',
      options: { selector: sites.GITHUB_README_ELEMENT }
    },
    profile: {
      description: 'name, bio and avatar of a user or organization',
      input: {
        label: 'GitHub user or organization',
        example: '@microlinkhq',
        resolve: sites.resolveGitHubProfileUrl
      },
      ...metadata
    },
    screenshot: {
      description: 'image of the repository page',
      input: GITHUB_REPO,
      ...screenshot
    }
  },
  page: {
    loadMetrics: {
      description:
        'requests, transfer size, TTFB, FCP, DOMContentLoaded and load time',
      input: PAGE,
      method: 'function',
      code: LOAD_METRICS_FUNCTION_CODE
    }
  }
}

const AUDIT_DEFAULT_PAGES = 50

const invalidInput = (message, fields) =>
  new MicrolinkError({
    status: 'fail',
    code: 'EINVALINPUT',
    message,
    ...fields
  })

const recipeOf = (site, action) => {
  const actions = Object.hasOwn(RECIPES, site) ? RECIPES[site] : undefined
  const recipe =
    actions && Object.hasOwn(actions, action) ? actions[action] : undefined
  if (!recipe) throw new TypeError(`Unknown recipe: ${site}.${action}`)
  return recipe
}

const resolveInput = ({ input }, value) => {
  const url = input.resolve(value)
  if (url !== null) return url
  throw invalidInput(
    `Expected a ${input.label}, for example ${input.example}`,
    { url: value }
  )
}

/** X shows an expired session a page without the profile. */
const SESSION_HINT =
  'The X session may have expired: try without `authToken`, or with a new one'

/** A function that throws still answers HTTP 200, with the error as its value. */
const functionValue = (result, url, hint) => {
  if (result === undefined || result.isFulfilled) return result?.value
  const { name = 'Error', message = 'The function failed.' } =
    result.value ?? {}
  throw new MicrolinkError({
    status: 'fail',
    code: name,
    message: [message, hint].filter(Boolean).join('. '),
    url
  })
}

const sha256 = async text => {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  )
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

/**
 * The CDN caches an answer by URL alone, headers left out. A digest of the
 * session in the URL keeps its answer from anyone else asking for that page.
 */
const sessionOptions = async ({ takesSession }, authToken, headers) => {
  const session = takesSession ? x.xSessionHeaders(authToken) : undefined
  if (!session) {
    throw invalidInput(
      takesSession
        ? 'Expected `authToken` to be the auth_token cookie of X'
        : 'This action does not take `authToken`'
    )
  }
  return {
    headers: { ...headers, ...session },
    sessionKey: await sha256(JSON.stringify(session))
  }
}

const runAudit = async (client, { code }, url, options) => {
  const { cursor, limit = AUDIT_DEFAULT_PAGES, ...rest } = options
  if (cursor === null) {
    throw invalidInput('This audit is over: its `cursor` is null')
  }
  if (Number.isNaN(Number(limit))) {
    throw invalidInput('Expected `limit` to be a number of pages')
  }
  const { args, waiting } = auditCall(url, { cursor, limit })
  const result = await client.function(url, code, { ...rest, ...args })
  const value = functionValue(result, url)
  return value && auditBatch(value, { url, cursor, waiting })
}

/**
 * Run a recipe with a `microlink.io` client.
 *
 * `options` go to the client method. `seo.audit` also takes `limit` and
 * `cursor`, the `next` of its last answer; recipes with `takesSession` take
 * `authToken`, the session cookie of X.
 */
const runRecipe = async (client, site, action, value, options = {}) => {
  const recipe = recipeOf(site, action)
  const url = resolveInput(recipe, value)
  const { authToken, ...rest } = options
  const callOptions = {
    ...recipe.options,
    ...rest,
    ...(authToken && (await sessionOptions(recipe, authToken, rest.headers)))
  }
  if (recipe === RECIPES.seo.audit) {
    return runAudit(client, recipe, url, callOptions)
  }
  if (recipe.method === 'function') {
    const result = await client.function(url, recipe.code, callOptions)
    return functionValue(result, url, authToken && SESSION_HINT)
  }
  if (recipe.method === 'extract') {
    return client.extract(url, recipe.rules, callOptions)
  }
  return client[recipe.method](url, callOptions)
}

module.exports = {
  RECIPES,
  runRecipe,
  AMAZON_PRODUCT_RULES,
  LOAD_METRICS_FUNCTION_CODE,
  SEO_AUDIT_FUNCTION_CODE,
  SEO_AUDIT_FUNCTION_MINIFIED_CODE,
  SEO_CRAWLERS_FUNCTION_CODE,
  SEO_LINKS_FUNCTION_CODE,
  SEO_PAGE_FUNCTION_CODE,
  SEO_SITEMAP_FUNCTION_CODE,
  normalizeUrl,
  ...crawlers,
  ...limits,
  ...protocol,
  ...sites,
  ...x
}
