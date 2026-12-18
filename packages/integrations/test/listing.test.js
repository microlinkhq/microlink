import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

import { CAPABILITIES } from '../src/listing.js'

const TOOLS_DIRECTORY = new URL('../../mcp/src/tools/', import.meta.url)
const TOOL_NAME = /name: '(microlink_[a-z_]+)'/g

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
  microlink_videos: 'Links, images, videos, audios and emails'
}

const ACCOUNT_AND_DOCS_TOOLS = [
  'microlink_create_checkout_session',
  'microlink_docs',
  'microlink_get_checkout_session',
  'microlink_list_plans',
  'microlink_login'
]

const toolNames = () =>
  readdirSync(TOOLS_DIRECTORY).flatMap(file =>
    Array.from(
      readFileSync(new URL(file, TOOLS_DIRECTORY), 'utf8').matchAll(TOOL_NAME),
      ([, name]) => name
    )
  )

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
