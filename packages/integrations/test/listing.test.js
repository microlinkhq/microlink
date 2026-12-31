import assert from 'node:assert/strict'
import { test } from 'node:test'

import { tools } from '../../mcp/src/tools/index.js'
import { CAPABILITIES } from '../src/listing.js'

const PAGE_FIELDS = [
  'Embed',
  'Extract',
  'Links, images, videos, audios and emails',
  'Logo',
  'Markdown, text and HTML',
  'Technologies',
  'Video and audio'
]

const CAPABILITIES_OF_TOOL = {
  microlink_brand: ['Brand'],
  microlink_extract: PAGE_FIELDS,
  microlink_function: ['Function'],
  microlink_lighthouse: ['Lighthouse'],
  microlink_markdown: ['Markdown, text and HTML'],
  microlink_metadata: ['Metadata'],
  microlink_pdf: ['PDF'],
  microlink_screenshot: ['Screenshot'],
  microlink_search: ['Search'],
  microlink_load_metrics: ['Load metrics'],
  microlink_seo: ['SEO'],
  microlink_sitemap: ['Sitemap'],
  microlink_crawl: ['Crawl'],
  microlink_amazon: ['Popular sites'],
  microlink_facebook: ['Popular sites'],
  microlink_github: ['Popular sites'],
  microlink_instagram: ['Popular sites'],
  microlink_linkedin: ['Popular sites'],
  microlink_spotify: ['Popular sites'],
  microlink_substack: ['Popular sites'],
  microlink_tiktok: ['Popular sites'],
  microlink_x: ['Popular sites'],
  microlink_youtube: ['Popular sites']
}

const ACCOUNT_AND_DOCS_TOOLS = [
  'microlink_create_checkout_session',
  'microlink_docs',
  'microlink_get_checkout_session',
  'microlink_list_plans',
  'microlink_login'
]

const toolNames = () => {
  const names = []
  tools({ registerTool: name => names.push(name) })
  return names
}

const unique = values => [...new Set(values)].sort()

test('the listing names a capability for every page tool of the MCP server, and no other', () => {
  assert.deepEqual(
    unique(toolNames()),
    unique([...Object.keys(CAPABILITIES_OF_TOOL), ...ACCOUNT_AND_DOCS_TOOLS])
  )
  assert.deepEqual(
    unique(CAPABILITIES.map(({ name }) => name)),
    unique(Object.values(CAPABILITIES_OF_TOOL).flat())
  )
})
