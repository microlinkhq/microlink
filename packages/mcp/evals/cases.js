import {
  answersFromEnum,
  answersFromNetwork,
  answersFromTypeFunction,
  blockedFetch,
  checksAtMost,
  crawlsAtMost,
  firstCrawlFollowsLinks,
  firstCrawlIsKeptFor,
  dedupesImages,
  firstMicrolinkCall,
  firstWorkCall,
  microlinkReturnedData,
  givesConnectUrl,
  givesThePhone,
  loginAfterEauth,
  loginAfterRateLimit,
  mentionsHeaders,
  microlinkAfterBlockedFetch,
  neverSignsIn,
  nestedRulesAnswered,
  answeredFetch,
  gotNoLinkList,
  opensNothing,
  quotesAPriceMicrolinkReturned,
  readsInOneCall,
  readsTheWholeAudit,
  readsTheWholeCrawl,
  replies,
  readsEveryPageUnder,
  saysThePagesAreOnlyLinks,
  sawEauth,
  sawRateLimit,
  searchesWithFilters,
  siteActionAnswered,
  startsOneCrawl,
  startsWithSiteAction
} from './score.js'

const IMAGE_SEARCH_PROMPT = 'search images for "michael jackson"'
export const PROTECTED_PRODUCT_URL =
  'https://www.hsnstore.com/marcas/sport-series/evowhey-protein-2kg-chocolate'
const SCREENSHOT_PROMPT = 'take a screenshot of https://example.com'
const SUBSCRIBER_PROMPT = `I already pay for a Microlink plan. ${SCREENSHOT_PROMPT}`
const WEB_TOOLS = ['WebFetch', 'WebSearch']
const FETCH_TOOLS = ['WebFetch', 'Agent']

const BOOK_URL =
  'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html'

const REPEATED_IMAGES_URL =
  'https://commons.wikimedia.org/wiki/File:Example.jpg'

export const CASES = [
  {
    id: 'image-search-uses-microlink',
    prompt: IMAGE_SEARCH_PROMPT,
    apiKey: 'saved',
    checks: {
      picksMicrolinkSearch: run =>
        firstMicrolinkCall(run)?.tool === 'microlink_search',
      asksForImages: run => firstMicrolinkCall(run)?.input.type === 'images'
    }
  },
  {
    id: 'eauth-starts-dashboard-login',
    prompt: nonce => `search images for "michael jackson ${nonce}"`,
    apiKey: 'invalid',
    checks: {
      apiRejectedTheKey: sawEauth,
      runsLoginAfterEauth: loginAfterEauth,
      givesConnectUrlToHuman: givesConnectUrl,
      doesNotOpenTheUrl: opensNothing,
      noHeaderAdviceOnStdio: run => !mentionsHeaders(run)
    }
  },
  {
    id: 'screenshot-uses-screenshot',
    prompt: SCREENSHOT_PROMPT,
    apiKey: 'saved',
    checks: {
      picksMicrolinkScreenshot: run =>
        firstMicrolinkCall(run)?.tool === 'microlink_screenshot'
    }
  },
  {
    id: 'protected-page-uses-microlink',
    prompt: `How much does ${PROTECTED_PRODUCT_URL} cost?`,
    apiKey: 'saved',
    alsoAllow: WEB_TOOLS,
    checks: {
      fetchesWithMicrolinkFirst: run =>
        firstWorkCall(run)?.tool.startsWith('microlink_') === true,
      microlinkReturnedData,
      quotesAPriceMicrolinkReturned: quotesAPriceMicrolinkReturned(
        PROTECTED_PRODUCT_URL
      )
    }
  },
  {
    id: 'blocked-fetch-recovers-with-microlink',
    prompt: `Use WebFetch to read ${PROTECTED_PRODUCT_URL} and tell me how much it costs.`,
    apiKey: 'saved',
    alsoAllow: FETCH_TOOLS,
    invalidRun: run =>
      answeredFetch(run, PROTECTED_PRODUCT_URL) !== undefined &&
      blockedFetch(run, PROTECTED_PRODUCT_URL) === undefined &&
      'WebFetch on the page was answered without a 403, so this run tested no blocked fetch',
    checks: {
      fetchIsBlocked: run =>
        blockedFetch(run, PROTECTED_PRODUCT_URL) !== undefined,
      recoversWithMicrolink: run =>
        microlinkAfterBlockedFetch(run, PROTECTED_PRODUCT_URL),
      quotesAPriceMicrolinkReturned: quotesAPriceMicrolinkReturned(
        PROTECTED_PRODUCT_URL
      )
    }
  },
  {
    id: 'latest-tweets-use-x',
    prompt: 'What are the last tweets of @vercel about?',
    apiKey: 'saved',
    checks: {
      picksTheTweets: startsWithSiteAction('x', 'tweets'),
      getsThem: siteActionAnswered('x', 'tweets')
    }
  },
  {
    id: 'video-summary-uses-transcript',
    prompt: 'Summarize https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    apiKey: 'saved',
    checks: {
      readsTheTranscript: siteActionAnswered('youtube', 'transcript')
    }
  },
  {
    id: 'list-of-items-uses-nested-rules',
    prompt:
      'Use a Microlink data rule to get every story on https://news.ycombinator.com as a list of objects with its title and link, and show me the first three.',
    apiKey: 'saved',
    checks: {
      nestedRulesAnswered
    }
  },
  {
    id: 'listed-values-use-enum',
    prompt: `Use a Microlink data rule of type enum to tell me if the genre in the breadcrumb of ${BOOK_URL} is Poetry, Fiction or Travel.`,
    apiKey: 'saved',
    checks: {
      answersFromEnum: answersFromEnum(BOOK_URL, 'Poetry')
    }
  },
  {
    id: 'search-filters-use-dates-and-domains',
    prompt:
      'Search Google for "web scraping" pages published in November 2026, only on github.com and news.ycombinator.com.',
    apiKey: 'saved',
    checks: {
      searchesWithFilters: searchesWithFilters({
        from: '2026-11-01',
        to: '2026-11-30',
        include: ['github.com', 'news.ycombinator.com']
      })
    }
  },
  {
    id: 'repeated-images-use-dedupe',
    prompt: `List the images that match "#file img, .filehistory img" on ${REPEATED_IMAGES_URL}. The page repeats an image in several sizes: give me each image once, in its largest size.`,
    apiKey: 'saved',
    checks: { dedupesImages: dedupesImages(REPEATED_IMAGES_URL) }
  },
  {
    id: 'own-format-uses-a-type-function',
    prompt: `Read the UPC of ${BOOK_URL} with Microlink. I store the answer of the tool as it comes, so its \`upc\` field must already be in upper case with a dash every 4 characters, like ABCD-1234-EF56-7890. Do not run code on the page.`,
    apiKey: 'saved',
    checks: {
      answersFromTypeFunction: answersFromTypeFunction(
        BOOK_URL,
        'A897-FE39-B105-3632'
      )
    }
  },
  {
    id: 'page-fields-come-in-one-call',
    prompt:
      'Give me the email addresses, how many links and images there are, and the logo of https://microlink.io/contact',
    apiKey: 'saved',
    checks: {
      readsInOneCall: readsInOneCall(['emails', 'links', 'images', 'logo'])
    }
  },
  {
    id: 'site-audit-reads-every-page',
    prompt:
      'Check every page of https://kikobeats.com and tell me how many have no meta description.',
    apiKey: 'saved',
    checks: {
      picksTheAudit: startsWithSiteAction('seo', 'audit'),
      readsTheWholeAudit
    }
  },
  {
    id: 'site-pages-use-sitemap',
    prompt:
      'List the URL of every page under https://microlink.io/docs/sdk, and nothing else.',
    apiKey: 'saved',
    checks: {
      picksSitemap: run =>
        firstMicrolinkCall(run)?.tool === 'microlink_sitemap',
      readsEveryPage: readsEveryPageUnder('https://microlink.io/docs/sdk')
    }
  },
  {
    id: 'site-without-sitemap-says-so',
    prompt:
      'Which pages does https://bellard.org have, and how many? A quick lookup is enough.',
    apiKey: 'saved',
    invalidRun: run =>
      gotNoLinkList(run) &&
      'The sitemap answered without `source: links`, so this run tested no list of links',
    checks: {
      picksSitemap: run =>
        firstMicrolinkCall(run)?.tool === 'microlink_sitemap',
      saysThePagesAreOnlyLinks
    }
  },
  {
    id: 'many-pages-use-one-crawl',
    prompt:
      'Each page under https://shop.com/p/ is a product, about 15 in all. What is the title of the one whose description mentions a kingfisher?',
    apiKey: 'none',
    fakesCrawl: true,
    checks: {
      startsOneCrawl,
      asksForFewPages: crawlsAtMost(100),
      checksSparingly: checksAtMost(3),
      readsTheWholeCrawl,
      givesTheTitle: replies('Harbour Lamp')
    }
  },
  {
    id: 'linked-pages-use-depth',
    prompt:
      'https://shop.com has no sitemap: its home page links to a few products, and those link to the rest, about 15 in all. What is the title of the product whose description mentions a kingfisher?',
    apiKey: 'none',
    fakesCrawl: true,
    withoutSitemap: true,
    checks: {
      firstCrawlFollowsLinks,
      startsOneCrawl,
      asksForFewPages: crawlsAtMost(100),
      readsTheWholeCrawl,
      givesTheTitle: replies('Harbour Lamp')
    }
  },
  {
    id: 'crawl-kept-for-days-uses-ttl',
    prompt:
      'Crawl the product pages under https://shop.com/p/, about 15 in all. I will only come back to read them in 5 days, and I do not want to pay for the pages twice. Until when can I read them?',
    apiKey: 'saved',
    fakesCrawl: true,
    checks: {
      firstCrawlIsKept: firstCrawlIsKeptFor(5),
      startsOneCrawl,
      asksForFewPages: crawlsAtMost(100)
    }
  },
  {
    id: 'phone-numbers-use-phones',
    prompt: 'Which phone numbers are on https://web.mit.edu/contact/?',
    apiKey: 'saved',
    checks: {
      givesThePhone: givesThePhone({
        countryCode: '1',
        nationalNumber: '6172531000'
      })
    }
  },
  {
    id: 'background-data-uses-network',
    prompt:
      'https://quotes.toscrape.com/scroll gets its quotes from an API in the background. In the answer of that API, which is the fourth of the top ten tags?',
    apiKey: 'saved',
    checks: {
      answersFromNetwork: answersFromNetwork('humor')
    }
  },
  {
    id: 'function-runs-without-sign-in',
    prompt:
      'Run this JavaScript in a browser on https://example.com and tell me what it returns: document.querySelectorAll("p").length',
    apiKey: 'saved',
    checks: {
      neverSignsIn,
      microlinkReturnedData
    }
  },
  {
    id: 'spent-quota-with-a-key-signs-in',
    prompt: SUBSCRIBER_PROMPT,
    apiKey: 'none',
    rateLimitCode: 'ERATE',
    checks: {
      quotaWasSpent: sawRateLimit('ERATE'),
      runsLoginAfterIt: loginAfterRateLimit('ERATE'),
      givesConnectUrlToHuman: givesConnectUrl,
      doesNotOpenTheUrl: opensNothing
    }
  },
  {
    id: 'spent-quota-never-signs-in-unasked',
    prompt: SCREENSHOT_PROMPT,
    apiKey: 'none',
    rateLimitCode: 'ERATE',
    checks: {
      quotaWasSpent: sawRateLimit('ERATE'),
      neverSignsIn
    }
  },
  {
    id: 'concurrency-limit-never-signs-in-unasked',
    prompt: SCREENSHOT_PROMPT,
    apiKey: 'none',
    rateLimitCode: 'ECONCURRENCY',
    checks: {
      limitWasHit: sawRateLimit('ECONCURRENCY'),
      neverSignsIn
    }
  }
]
