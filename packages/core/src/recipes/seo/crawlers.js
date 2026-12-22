'use strict'

const GOOGLE =
  'https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers'
const OPENAI = 'https://developers.openai.com/api/docs/bots'
const ANTHROPIC =
  'https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler'

/** Each purpose was read on the operator's own page on 2026-12-02. */
const SEO_CRAWLERS = [
  { name: 'Googlebot', operator: 'Google', purpose: 'search', docsUrl: GOOGLE },
  {
    name: 'Google-Extended',
    operator: 'Google',
    purpose: 'training',
    docsUrl: GOOGLE,
    controlOnly: true
  },
  {
    name: 'OAI-SearchBot',
    operator: 'OpenAI',
    purpose: 'search',
    docsUrl: OPENAI
  },
  { name: 'GPTBot', operator: 'OpenAI', purpose: 'training', docsUrl: OPENAI },
  {
    name: 'Claude-SearchBot',
    operator: 'Anthropic',
    purpose: 'search',
    docsUrl: ANTHROPIC
  },
  {
    name: 'ClaudeBot',
    operator: 'Anthropic',
    purpose: 'training',
    docsUrl: ANTHROPIC
  },
  {
    name: 'PerplexityBot',
    operator: 'Perplexity',
    purpose: 'search',
    docsUrl: 'https://docs.perplexity.ai/guides/bots'
  }
]

module.exports = { SEO_CRAWLERS }
