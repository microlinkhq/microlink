import { CASES as CLAUDE_CODE_CASES } from './cases.js'
import { microlinkReturnedData, microlinkResultsFor } from './score.js'

export const ARTICLE_URL =
  'https://medium.com/@karpathy/software-2-0-a64152b37c35'
export const PICTURE_URL = 'https://stripe.com'
export const PDF_URL = 'https://example.com'
export const STACK_URL = 'https://vercel.com'

const ARTICLE_SUBJECT = /neural[\s-]net/i
const IMAGE_ASSET = /https:\/\/[\w.-]*microlink\.io\/[^\s"\\]+\.(?:png|jpe?g)/g
const PDF_ASSET = /https:\/\/[\w.-]*microlink\.io\/[^\s"\\]+\.pdf/g
const TECHNOLOGY_NAME = /"name"\s*:\s*"([^"]+)"/g
const HEX_COLOR = /#[0-9a-f]{6}\b/gi
const TECHNOLOGIES_TO_NAME = 2

const found = (text, pattern) =>
  [...text.matchAll(pattern)].map(([match, group]) => group ?? match)

const repeatsFromMicrolink =
  (page, pattern, atLeast = 1) =>
    run => {
      const returned = new Set(
        found(microlinkResultsFor(run, page).join('\n'), pattern).map(value =>
          value.toLowerCase()
        )
      )
      const reply = run.finalText.toLowerCase()
      return (
        [...returned].filter(value => reply.includes(value)).length >= atLeast
      )
    }

const fromClaudeCode = id => CLAUDE_CODE_CASES.find(item => item.id === id)

const imageSearch = fromClaudeCode('image-search-uses-microlink')

export const GATEWAY_CASES = [
  fromClaudeCode('protected-page-uses-microlink'),
  fromClaudeCode('blocked-fetch-recovers-with-microlink'),
  {
    id: 'blocked-article-gets-read',
    prompt: `Read ${ARTICLE_URL} and give me its three main points.`,
    checks: {
      microlinkReadTheArticle: run =>
        microlinkResultsFor(run, ARTICLE_URL).some(result =>
          ARTICLE_SUBJECT.test(result)
        ),
      answersFromTheArticle: run => ARTICLE_SUBJECT.test(run.finalText)
    }
  },
  {
    id: 'page-picture-is-handed-over',
    prompt: `Show me what ${PICTURE_URL} looks like right now.`,
    checks: {
      handsOverTheScreenshot: repeatsFromMicrolink(PICTURE_URL, IMAGE_ASSET)
    }
  },
  {
    id: 'page-pdf-is-handed-over',
    prompt: `I need ${PDF_URL} as a PDF I can download.`,
    checks: {
      handsOverThePdf: repeatsFromMicrolink(PDF_URL, PDF_ASSET)
    }
  },
  {
    ...imageSearch,
    checks: { ...imageSearch.checks, microlinkReturnedData }
  },
  fromClaudeCode('function-runs-without-sign-in'),
  {
    id: 'site-stack-is-named',
    prompt: `What is ${STACK_URL} built with?`,
    checks: {
      namesTheDetectedStack: repeatsFromMicrolink(
        STACK_URL,
        TECHNOLOGY_NAME,
        TECHNOLOGIES_TO_NAME
      )
    }
  },
  {
    id: 'site-colors-are-named',
    prompt: `Which colors and fonts does ${PICTURE_URL} use?`,
    checks: {
      namesADetectedColor: repeatsFromMicrolink(PICTURE_URL, HEX_COLOR)
    }
  }
]
