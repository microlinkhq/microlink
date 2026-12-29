import { isPartial } from 'microlink.io/sitemap'

import { shareFields } from '../fit-result.js'
import { sitemapInputSchema } from '../schemas.js'
import { readData, register } from './register.js'

const DESCRIPTION =
  'Lists the pages of a site, each as { url, lastmod }, from its sitemaps, or from the links of the page when it has none. It does not open or check them. `total` counts every page that matches. When there are more than `limit`, `hint` and `cursor` say how to read the next ones. `errors` says what could not be read: when it is not empty, the list can be incomplete.'

const MORE_HINT =
  'There are more pages. To read the next ones, one more request, repeat this call with this `cursor`.'

const PARTIAL = 'This call did not read every sitemap, so pages can be missing'

const KEEP_HINT = 'If that answer has a lower `total`, keep this one.'

const PARTIAL_MORE_HINT = `${PARTIAL}, and this \`cursor\` can skip them. Before you use it, repeat this same call once with \`force\`: true. ${KEEP_HINT}`

const PARTIAL_LAST_HINT = `${PARTIAL}. To try again, repeat this same call once with \`force\`: true. ${KEEP_HINT}`

const STILL_PARTIAL_MORE_HINT = `${PARTIAL}, also with \`force\`. Do not try again: say so in your answer. To read the next pages, repeat this call with this \`cursor\` and without \`force\`.`

const STILL_PARTIAL_LAST_HINT = `${PARTIAL}, also with \`force\`. Do not try again: say so in your answer.`

const hintOf = (sitemap, { force }) => {
  const hasMore = Boolean(sitemap.cursor)
  if (!isPartial(sitemap)) return hasMore ? MORE_HINT : undefined
  if (force) return hasMore ? STILL_PARTIAL_MORE_HINT : STILL_PARTIAL_LAST_HINT
  return hasMore ? PARTIAL_MORE_HINT : PARTIAL_LAST_HINT
}

const cutHint = (kept, listed) =>
  `Only the first ${kept} of the ${listed} pages of this answer fit in a tool result. To go on without missing any, repeat this call with \`limit\`: ${kept}. That answer has the \`cursor\` of the next pages.`

const withHint = ({ total, pages, cursor, errors }, hint) => ({
  total,
  ...(hint && { hint }),
  cursor,
  errors,
  pages
})

const CURSOR_ROOM_PER_URL_BYTE = 2
const CURSOR_ROOM = 100

/**
 * At least as long as the cursor of the repeated call. A cursor holds the last
 * URL, encoded. It is opaque, so one longer than that counts as it came: then
 * the `limit` of the hint gets lower on each call, and never repeats.
 */
const cursorRoom = ({ pages, cursor }) => {
  const longestUrl = pages.reduce(
    (longest, { url }) =>
      Math.max(longest, Buffer.byteLength(JSON.stringify(url))),
    0
  )
  const expected = longestUrl * CURSOR_ROOM_PER_URL_BYTE + CURSOR_ROOM
  return 'x'.repeat(Math.max(expected, cursor?.length ?? 0))
}

/**
 * The cursor continues after the last page the API listed, so with some pages
 * cut it would skip them: it is left out, and the hint says how to go on. The
 * repeated call has a cursor, so the pages that fit are counted next to one.
 */
const fitPages = (sitemap, options) => {
  const answer = shareFields(withHint(sitemap, hintOf(sitemap, options)))
  if (!answer.pagesTruncated) return answer
  const listed = sitemap.pages.length
  const { cursor, ...cut } = shareFields(
    withHint(
      { ...sitemap, cursor: cursorRoom(sitemap) },
      cutHint(listed, listed)
    )
  )
  return { ...cut, hint: cutHint(cut.pages.length, listed) }
}

const listPages = async (
  client,
  { url, include, exclude, subdomains, limit, cursor, ...options },
  warn
) => {
  const { sitemap } = await readData(
    client,
    url,
    {
      ...options,
      meta: false,
      sitemap: { include, exclude, subdomains, limit, cursor }
    },
    warn
  )
  return fitPages(sitemap, options)
}

export function sitemap (server, settings) {
  return register(
    server,
    {
      name: 'microlink_sitemap',
      description: {
        local: `${DESCRIPTION} To check the pages of a site, call \`microlink_seo\`.`,
        remote: DESCRIPTION
      },
      inputSchema: sitemapInputSchema,
      invoke: listPages
    },
    settings
  )
}
