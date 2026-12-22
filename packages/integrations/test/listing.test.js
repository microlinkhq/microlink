import assert from 'node:assert/strict'
import { test } from 'node:test'

import { tools } from '../../mcp/src/tools/index.js'
import { CAPABILITIES } from '../src/listing.js'

const CAPABILITY_OF_TOOL = {
  microlink_audio: 'Video and audio',
  microlink_audios: 'Links, images, videos, audios and emails',
  microlink_brand: 'Brand',
  microlink_emails: 'Links, images, videos, audios and emails',
  microlink_embed: 'Embed',
  microlink_extract: 'Extract',
  microlink_function: 'Function',
  microlink_html: 'Markdown, text and HTML',
  microlink_images: 'Links, images, videos, audios and emails',
  microlink_lighthouse: 'Lighthouse',
  microlink_links: 'Links, images, videos, audios and emails',
  microlink_logo: 'Logo',
  microlink_markdown: 'Markdown, text and HTML',
  microlink_metadata: 'Metadata',
  microlink_pdf: 'PDF',
  microlink_screenshot: 'Screenshot',
  microlink_search: 'Search',
  microlink_technologies: 'Technologies',
  microlink_text: 'Markdown, text and HTML',
  microlink_video: 'Video and audio',
  microlink_videos: 'Links, images, videos, audios and emails',
  microlink_load_metrics: 'Load metrics',
  microlink_seo: 'SEO',
  microlink_amazon: 'Popular sites',
  microlink_facebook: 'Popular sites',
  microlink_github: 'Popular sites',
  microlink_instagram: 'Popular sites',
  microlink_linkedin: 'Popular sites',
  microlink_spotify: 'Popular sites',
  microlink_substack: 'Popular sites',
  microlink_tiktok: 'Popular sites',
  microlink_x: 'Popular sites',
  microlink_youtube: 'Popular sites'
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
    unique([...Object.keys(CAPABILITY_OF_TOOL), ...ACCOUNT_AND_DOCS_TOOLS])
  )
  assert.deepEqual(
    unique(CAPABILITIES.map(({ name }) => name)),
    unique(Object.values(CAPABILITY_OF_TOOL))
  )
})
