import { RECIPES, runRecipe } from 'microlink.io/recipes'

import { recipeInputSchemas } from '../schemas.js'
import { register } from './register.js'

const SITES = {
  seo: {
    docs: 'function',
    subject: 'SEO checks of a site, read from the server response',
    note: '`audit` starts with the site URL itself, `source: "start"`: do not count it twice when a sitemap lists it too. Needs a paid plan.',
    whole: {
      field: 'next',
      hint: 'The cursor of this `audit` does not fit a tool result. Repeat the call with a lower `limit`. If it still does not fit, the site has too many sitemaps: read one page with `page`, or run the audit from code with `runRecipe` of `microlink.io/recipes`, which has no such limit.'
    }
  },
  x: {
    docs: 'function',
    subject: 'X (Twitter) without its API',
    note: '`tweet`, `tweets` and `profile` need a paid plan.'
  },
  instagram: { subject: 'Public Instagram posts, reels and profiles' },
  youtube: { subject: 'YouTube videos' },
  tiktok: { subject: 'Public TikTok videos and profiles' },
  facebook: { subject: 'Public Facebook posts, reels and pages' },
  amazon: {
    docs: 'extract',
    subject: 'Amazon products, from any of its stores'
  },
  linkedin: { subject: 'Public LinkedIn profiles, companies and posts' },
  substack: { subject: 'Substack posts' },
  spotify: { subject: 'Spotify tracks, albums, playlists and episodes' },
  github: { subject: 'Public GitHub repositories and profiles' }
}

const describeActions = actions =>
  Object.entries(actions)
    .map(([action, { description }]) => `\`${action}\`: ${description}`)
    .join('; ')

const describeSite = (site, { subject, note }) =>
  [`${subject}. By \`action\`, ${describeActions(RECIPES[site])}.`, note]
    .filter(Boolean)
    .join(' ')

const siteTool = (site, about) => (server, settings) =>
  register(
    server,
    {
      name: `microlink_${site}`,
      docs: about.docs ?? 'metadata',
      description: describeSite(site, about),
      inputSchema: recipeInputSchemas[site],
      whole: about.whole,
      invoke: (client, { action, url, ...options }) =>
        runRecipe(client, site, action, url, options)
    },
    settings
  )

export const siteTools = Object.entries(SITES).map(([site, about]) =>
  siteTool(site, about)
)
