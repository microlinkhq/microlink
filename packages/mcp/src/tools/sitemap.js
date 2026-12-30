import { isPartial, leastTotal } from 'microlink.io/sitemap'

import { shareFields } from '../fit-result.js'
import { sitemapInputSchema } from '../schemas.js'
import { readData, register } from './register.js'

const DESCRIPTION =
  'Lists the pages of a site, each as { url, lastmod }, from its sitemaps. It does not open or check them. When no sitemap could be read, `source` is `links`: the pages are only the links of the page at `url`, so the site can have more. `total` counts every page that matches. When there are more than `limit`, `hint` and `cursor` say how to read the next ones. `errors` says what could not be read: when it is not empty, the list can be incomplete.'

const blockedHint = total =>
  `If the \`total\` of a next answer is under ${leastTotal(
    total
  )}, half of this one, the site blocked or failed that call: repeat it once with \`force\`: true, and keep the answer with the higher \`total\`.`

const moreHint = total =>
  `There are more pages. To read the next ones, one more request, repeat this call with this \`cursor\`. ${blockedHint(
    total
  )}`

const PARTIAL = 'This call did not read every sitemap, so pages can be missing'

const keepHint = total =>
  `Keep that answer, unless its \`total\` is under ${leastTotal(
    total
  )}, or it is partial too and its \`total\` is lower than this one.`

const partialMoreHint = total =>
  `${PARTIAL}, and this \`cursor\` can skip them. Before you use it, repeat this same call once with \`force\`: true. ${keepHint(
    total
  )}`

const partialLastHint = total =>
  `${PARTIAL}. To try again, repeat this same call once with \`force\`: true. ${keepHint(
    total
  )}`

const stillPartialMoreHint = total =>
  `${PARTIAL}, also with \`force\`. Do not try again: say so in your answer. To read the next pages, repeat this call with this \`cursor\` and without \`force\`. ${blockedHint(
    total
  )}`

const STILL_PARTIAL_LAST_HINT = `${PARTIAL}, also with \`force\`. Do not try again: say so in your answer.`

const LINKS_HINT =
  'No sitemap could be read, so these pages are only the links of the page at `url`. The site can have more: say so in your answer.'

const withLinksHint = ({ source }, hint) =>
  [source === 'links' && LINKS_HINT, hint].filter(Boolean).join(' ')

const hintOf = (sitemap, { force }) => {
  const hasMore = Boolean(sitemap.cursor)
  if (!isPartial(sitemap, 0)) {
    return hasMore ? moreHint(sitemap.total) : undefined
  }
  if (force) {
    return hasMore
      ? stillPartialMoreHint(sitemap.total)
      : STILL_PARTIAL_LAST_HINT
  }
  return (hasMore ? partialMoreHint : partialLastHint)(sitemap.total)
}

const cutHint = (kept, listed) =>
  `Only the first ${kept} of the ${listed} pages of this answer fit in a tool result. To go on without missing any, repeat this call with \`limit\`: ${kept}. That answer has the \`cursor\` of the next pages.`

const DEAD_END_HINT =
  'This answer does not fit a tool result, and a lower `limit` cannot make it fit. Read the list from code with `sitemap` of `microlink.io`.'

const isCut = ({ pagesTruncated, cursorTruncated }) =>
  Boolean(pagesTruncated || cursorTruncated)

const withHint = (sitemap, ownHint) => {
  const { source, total, pages, cursor, errors } = sitemap
  const hint = withLinksHint(sitemap, ownHint)
  return {
    total,
    ...(source && { source }),
    ...(hint && { hint }),
    cursor,
    errors,
    pages
  }
}

const deadEnd = sitemap => {
  const { cursor, ...answer } = withHint(sitemap, DEAD_END_HINT)
  return shareFields({ ...answer, pagesTruncated: true })
}

/** The longest hint that the repeated call can have. */
const hintRoom = ({ total, pages }) =>
  [
    cutHint(pages.length, pages.length),
    moreHint(total),
    partialMoreHint(total),
    stillPartialMoreHint(total)
  ].reduce((longest, hint) => (hint.length > longest.length ? hint : longest))

const CURSOR_ROOM_PER_URL_BYTE = 2
const CURSOR_ROOM = 100

/**
 * At least as long as the cursor of the repeated call. A cursor holds the last
 * URL, encoded. It is opaque, so one longer than that counts as it came.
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
 * repeated call has a cursor, so the pages that fit are counted next to one. The
 * `limit` of the hint is always lower than the last one, so no call repeats: an
 * answer of one page that is still cut has no lower one to ask for.
 */
const fitPages = (sitemap, options) => {
  const answer = shareFields(withHint(sitemap, hintOf(sitemap, options)))
  if (!isCut(answer)) return answer
  const listed = sitemap.pages.length
  if (listed <= 1) return deadEnd(sitemap)
  const { cursor, cursorTruncated, ...cut } = shareFields(
    withHint({ ...sitemap, cursor: cursorRoom(sitemap) }, hintRoom(sitemap))
  )
  const kept = Math.min(cut.pages.length, listed - 1)
  return {
    ...cut,
    hint: withLinksHint(sitemap, cutHint(kept, listed)),
    pages: cut.pages.slice(0, kept),
    pagesTruncated: true
  }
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
