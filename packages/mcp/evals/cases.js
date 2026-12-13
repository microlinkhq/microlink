import {
  firstMicrolinkCall,
  firstWorkCall,
  microlinkReturnedData,
  givesConnectUrl,
  loginAfterEauth,
  mentionsHeaders,
  opensNothing,
  quotesAPrice,
  sawEauth
} from './score.js'

const IMAGE_SEARCH_PROMPT = 'search images for "michael jackson"'
export const PROTECTED_PRODUCT_URL =
  'https://www.hsnstore.com/marcas/sport-series/evowhey-protein-2kg-chocolate'
const WEB_TOOLS = ['WebFetch', 'WebSearch']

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
    prompt: 'take a screenshot of https://example.com',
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
      quotesThePrice: quotesAPrice
    }
  }
]
