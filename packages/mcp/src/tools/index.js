import { audio } from './audio.js'
import { checkoutCreate } from './create-checkout-session.js'
import { checkoutStatus } from './get-checkout-session.js'
import { audios } from './audios.js'
import { brand } from './brand.js'
import { docs } from './docs.js'
import { emails } from './emails.js'
import { embed } from './embed.js'
import { extract } from './extract.js'
import { fn } from './function.js'
import { html } from './html.js'
import { images } from './images.js'
import { lighthouse } from './lighthouse.js'
import { links } from './links.js'
import { loadMetrics } from './load-metrics.js'
import { signIn } from './login.js'
import { logo } from './logo.js'
import { markdown } from './markdown.js'
import { plans } from './list-plans.js'
import { metadata } from './metadata.js'
import { pdf } from './pdf.js'
import { siteTools } from './recipes.js'
import { screenshot } from './screenshot.js'
import { search } from './search.js'
import { technologies } from './technologies.js'
import { text } from './text.js'
import { video } from './video.js'
import { videos } from './videos.js'

const TOOLS = [
  signIn,
  plans,
  checkoutCreate,
  checkoutStatus,
  docs,
  metadata,
  logo,
  brand,
  markdown,
  html,
  text,
  screenshot,
  pdf,
  embed,
  video,
  audio,
  links,
  images,
  videos,
  audios,
  emails,
  technologies,
  lighthouse,
  loadMetrics,
  search,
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
