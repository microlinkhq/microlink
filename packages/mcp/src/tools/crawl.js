import timers from 'node:timers/promises'

import { shareFields } from '../fit-result.js'
import { crawlInputSchema } from '../schemas.js'
import { register } from './register.js'

const DESCRIPTION =
  'Reads up to `limit` pages of a site in the background, and gives the metadata of each one, its Markdown (`markdown`) or your own fields (`data`). It costs one request per page and one per call of this tool. The first call starts the crawl and answers `status`: "pending". Do what `hint` says: repeat the call with `start`: false until `status` is "ended" and `pages` has the results, which can take from seconds to hours. While the crawl runs, each call takes up to 30 seconds to answer. A page that failed has its reason in `error`.'

const DEFAULT_WAIT_SECONDS = 30
const LONGEST_HOLD_SECONDS = 30

const SAME_CRAWL =
  'Change no other argument: that starts another crawl, which pays for every page again.'

const waitOf = headers =>
  Number(headers.get('retry-after')) || DEFAULT_WAIT_SECONDS

const progressOf = ({ total, completed, failed }) =>
  total === null
    ? 'its pages are being listed'
    : `${completed + failed} of ${total} pages are finished`

const whenToRepeat = seconds =>
  seconds > 0
    ? `Wait ${seconds} seconds more, then repeat`
    : 'This call already waited, so now repeat'

const pendingHint = (crawl, seconds) =>
  crawl.started
    ? `The crawl goes on in the background: ${progressOf(
      crawl
    )}. ${whenToRepeat(
      seconds
    )} this call with \`start\`: false. ${SAME_CRAWL} Each check is one request, so do not check sooner. If you cannot go on, tell the user that the crawl continues and can be read later.`
    : `The crawl is not started yet. ${whenToRepeat(seconds)} this same call.`

/**
 * An agent with no way to wait would check again at once, and each check is a
 * request, so the wait happens here, as far as a client keeps a call open.
 */
const hold = async (seconds, signal) => {
  const held = Math.min(seconds, LONGEST_HOLD_SECONDS)
  await timers.setTimeout(held * 1000, undefined, { signal })
  return seconds - held
}

const missingPages = ({ stopped, total, completed, failed }) =>
  ({
    quota: `The quota ran out, so ${
      total - completed - failed
    } pages were not requested and are not in \`pages\`. Say so in your answer.`,
    time: 'The crawl reached its 24 hours. The pages without a result failed with `ECRAWLFAILED`. Say so in your answer.',
    error:
      'The crawl could not go on. The pages without a result failed with `ECRAWLFAILED`. Say so in your answer.'
  }[stopped])

const unlistedPages = ({ truncated }) =>
  truncated &&
  'The site has, or may have, pages that are not in this crawl: `limit` left them out, or `errors` says what could not be listed. Say so in your answer. A higher `limit` starts another crawl, which pays for every page again.'

const nothingFound = ({ total, disallowed }) =>
  total === 0 &&
  (disallowed > 0
    ? 'The robots.txt of the site refuses every page that matches.'
    : 'No page matches.')

const nextPages = ({ cursor }) =>
  cursor &&
  `There are more pages. To read them, one more request, repeat this call with this \`cursor\`. ${SAME_CRAWL}`

const endedHint = crawl =>
  [nextPages, missingPages, nothingFound, unlistedPages]
    .map(hintOf => hintOf(crawl))
    .filter(Boolean)
    .join(' ') || undefined

const cutHint = (kept, listed) =>
  `Only the first ${kept} of the ${listed} pages of this answer fit in a tool result. To go on without missing any, repeat this call with \`pageSize\`: ${kept} and \`start\`: false, and the same \`cursor\` if it had one. ${SAME_CRAWL} That answer has the \`cursor\` of the next pages.`

const CUT_PAGE_HINT =
  'This page is too long for a tool result, so it is cut. To read the rest, ask for that page on its own.'

const withHint = ({ pages, ...crawl }, hint) => ({
  status: 'ended',
  ...(hint && { hint }),
  ...crawl,
  pages
})

const withoutCursor = ({ cursor, ...answer }) => answer

/**
 * The cursor continues after the last page the API sent, so with some pages cut
 * it would skip them: it is left out, and the hint says how to go on. The
 * `pageSize` of the hint is always lower than the pages of this answer, so no
 * call repeats. A page that is cut on its own keeps the cursor.
 */
const fitPages = crawl => {
  const hint = endedHint(crawl)
  const answer = shareFields(withHint(crawl, hint))
  if (!answer.pagesTruncated) return answer
  const listed = crawl.pages.length
  if (listed === 1) {
    const cutPageHint = [CUT_PAGE_HINT, hint].filter(Boolean).join(' ')
    return shareFields(withHint(crawl, cutPageHint))
  }
  const whole = Math.min(answer.pages?.length ?? 0, listed - 1)
  const kept = Math.max(whole, 1)
  return {
    ...withoutCursor(answer),
    hint: cutHint(kept, listed),
    pages: (answer.pages ?? []).slice(0, kept)
  }
}

const crawlSite = async (
  client,
  {
    url,
    limit,
    include,
    exclude,
    start,
    pageSize,
    cursor,
    markdown,
    data,
    ...options
  }
) => {
  const {
    status,
    data: answer,
    response
  } = await client.request(url, {
    ...options,
    ...((markdown || data) && {
      data: { ...(markdown && { markdown: { attr: 'markdown' } }), ...data }
    }),
    crawl: { limit, include, exclude, start, pageSize, cursor }
  })
  const { crawl } = answer
  if (status !== 'pending') return fitPages(crawl)
  const { total, completed, failed } = crawl
  const secondsLeft = await hold(waitOf(response.headers), options.signal)
  return {
    status: 'pending',
    hint: pendingHint(crawl, secondsLeft),
    total,
    completed,
    failed
  }
}

export function crawl (server, settings) {
  return register(
    server,
    {
      name: 'microlink_crawl',
      description: DESCRIPTION,
      inputSchema: crawlInputSchema,
      invoke: crawlSite
    },
    settings
  )
}
