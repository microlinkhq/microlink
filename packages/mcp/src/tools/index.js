import { checkoutCreate } from './create-checkout-session.js'
import { checkoutStatus } from './get-checkout-session.js'
import { brand } from './brand.js'
import { crawl } from './crawl.js'
import { docs } from './docs.js'
import { extract } from './extract.js'
import { fn } from './function.js'
import { lighthouse } from './lighthouse.js'
import { loadMetrics } from './load-metrics.js'
import { signIn } from './login.js'
import { markdown } from './markdown.js'
import { plans } from './list-plans.js'
import { metadata } from './metadata.js'
import { pdf } from './pdf.js'
import { siteTools } from './recipes.js'
import { screenshot } from './screenshot.js'
import { search } from './search.js'
import { sitemap } from './sitemap.js'

const TOOLS = [
  signIn,
  plans,
  checkoutCreate,
  checkoutStatus,
  docs,
  metadata,
  brand,
  markdown,
  screenshot,
  pdf,
  lighthouse,
  loadMetrics,
  search,
  sitemap,
  crawl,
  fn,
  extract,
  ...siteTools
]

export function tools (server, settings = {}) {
  const names = TOOLS.map(tool => tool(server, settings))
  const unknown = (settings.exclude ?? []).filter(name => !names.includes(name))
  if (unknown.length > 0) {
    throw new TypeError(`Cannot exclude unknown tools: ${unknown.join(', ')}`)
  }
}
