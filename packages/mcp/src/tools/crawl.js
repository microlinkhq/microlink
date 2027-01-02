import { createRequire } from 'node:module'
import timers from 'node:timers/promises'

import { cutToLength, fitResult, shareFields } from '../fit-result.js'
import { KEYLESS_REQUESTS_PER_DAY } from '../free-tier.js'
import { crawlInputSchema } from '../schemas.js'
import { register } from './register.js'

// The same copy that `microlink.io` loads, so its errors are of the same class.
const mql = createRequire(import.meta.url)('@microlink/mql')

const ABOUT =
  'Reads up to `limit` pages of a site in the background, and gives the metadata of each one, its Markdown (`markdown`) or your own fields (`data`). It costs one request per page, except pages served from the edge cache, and one per call of this tool. With `depth` it also follows the links of the pages, at one request per page found: `total` grows while the crawl runs, and is final only when `status` is "ended". The first call starts the crawl and answers `status`: "pending". Do what `hint` says: repeat the call with `start`: false until `status` is "ended" and `pages` has the results, which can take from seconds to hours. The pages can be read until 24 hours after the crawl ends, or for the `ttl` of the call that starts it. While the crawl runs, each call takes up to 30 seconds to answer. A page that failed has its reason in `error`.'

const DESCRIPTION = {
  local: `${ABOUT} Without an API key there are only ${KEYLESS_REQUESTS_PER_DAY} requests a day, and a key added later cannot read the crawl: set the key before the first call.`,
  remote: ABOUT
}

const DEFAULT_WAIT_SECONDS = 30
const LONGEST_HOLD_SECONDS = 30
const REQUEST_TIMEOUT_MS = 2 * 60_000
const MOST_ERRORS_LISTED = 20
const MAX_ERROR_MESSAGE_LENGTH = 300
const PAGE_SIZE_GROWTH = 2

const SAME_CRAWL =
  'Change no other argument: that starts another crawl, which pays for every page again.'

const waitOf = headers => {
  const value = headers?.get?.('retry-after') ?? headers?.['retry-after']
  const seconds = Number(value)
  const wait = Number.isNaN(seconds)
    ? Math.ceil((Date.parse(value) - Date.now()) / 1000)
    : seconds
  return wait > 0 ? wait : DEFAULT_WAIT_SECONDS
}

const withoutCrawlError = url =>
  new mql.MicrolinkError({
    status: 'fail',
    code: 'ENOCRAWL',
    message:
      'The API answered without `crawl`, so there are no pages to read. Tell the user.',
    url
  })

const progressOf = ({ total, completed, failed }, { depth }) => {
  if (total === null) return 'its pages were being listed when this call began'
  const finished = completed + failed
  return depth
    ? `${finished} of the ${total} pages found so far were finished when this call began, and more can be found`
    : `${finished} of ${total} pages were finished when this call began`
}

const whenToRepeat = seconds =>
  seconds > 0
    ? `Wait ${seconds} seconds more, then repeat`
    : 'This call already waited, so now repeat'

const pendingHint = (crawl, input, seconds) =>
  crawl.started
    ? `The crawl goes on in the background: ${progressOf(
      crawl,
      input
    )}. ${whenToRepeat(
      seconds
    )} this call with \`start\`: false. ${SAME_CRAWL} Each check is one request, so do not check sooner. If you cannot go on, tell the user that the crawl continues. The pages can be read until 24 hours after it ends, or for the \`ttl\` of the call that started it.`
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

const TRUNCATION = {
  listed: {
    why: '`limit` left them out, `errors` says what could not be listed, or no sitemap could be read and these are only the links of `url`',
    how: 'A higher `limit` helps only when `limit` left them out, and `depth` of 2 or more follows the links of those pages too. Either one starts another crawl, which pays for every page again.'
  },
  followed: {
    why: '`limit` or a limit of the API left pages or links out, `errors` says what could not be listed, the links of a page were lost, or the crawl stopped before it followed them',
    how: 'A higher `limit` helps only when `limit` left them out, and starts another crawl, which pays for every page again.'
  }
}

const unlistedPages = ({ truncated }, { depth }) => {
  if (!truncated) return
  const { why, how } = TRUNCATION[depth ? 'followed' : 'listed']
  return `The site has, or may have, pages that are not in this crawl: ${why}. Say so in your answer. ${how}`
}

const nothingFound = ({ total, disallowed }) =>
  total === 0 &&
  (disallowed > 0
    ? 'The robots.txt of the site refuses every page that matches.'
    : 'No page matches.')

const fits = value => fitResult(value)?.truncated === false

const roomierPageSize = ({ pages }) => {
  const larger = pages.length * PAGE_SIZE_GROWTH
  return fits([...pages, ...pages, ...pages]) ? larger : undefined
}

const nextPages = crawl => {
  if (!crawl.cursor) return
  const pageSize = roomierPageSize(crawl)
  const fewerRequests = pageSize
    ? ` With \`pageSize\`: ${pageSize} it takes fewer requests.`
    : ''
  return `There are more pages. To read them, one more request, repeat this call with this \`cursor\`.${fewerRequests} ${SAME_CRAWL}`
}

const cutErrors = ({ errors = [] }) =>
  errors.length > MOST_ERRORS_LISTED &&
  `\`errors\` lists the first ${MOST_ERRORS_LISTED} of ${errors.length}.`

const isPlainCall = ({ start, cursor }) => start !== false && !cursor

const alreadyEnded = ({ endedAt, expiresAt }, input) =>
  isPlainCall(input) &&
  endedAt &&
  `This crawl ended before this call, at ${endedAt}, and nothing was requested again: its pages can be older than the site is now. If the user needs them fresh, say so: there is no new crawl with these arguments until ${expiresAt}.`

const endedHint = (crawl, input) =>
  [
    nextPages,
    missingPages,
    nothingFound,
    unlistedPages,
    cutErrors,
    alreadyEnded
  ]
    .map(hintOf => hintOf(crawl, input))
    .filter(Boolean)
    .join(' ') || undefined

const listedErrors = errors =>
  errors.slice(0, MOST_ERRORS_LISTED).map(error => ({
    ...error,
    message: cutToLength(error.message, MAX_ERROR_MESSAGE_LENGTH)
  }))

const withHint = ({ pages, errors, ...crawl }, hint) => ({
  status: 'ended',
  ...(hint && { hint }),
  ...crawl,
  ...(errors && { errors: listedErrors(errors) }),
  pages
})

const cutHint = (kept, listed) => {
  const what =
    kept === 0
      ? 'The first page of this answer is too long to come with others.'
      : `Only the first ${kept} of the ${listed} pages of this answer fit in a tool result.`
  return `${what} To go on without missing any, repeat this call with \`pageSize\`: ${Math.max(
    kept,
    1
  )} and \`start\`: false, and the same \`cursor\` if it had one. ${SAME_CRAWL} That answer has the \`cursor\` of the next pages.`
}

const joinHints = (...hints) => hints.filter(Boolean).join(' ') || undefined

const firstPages = ({ cursor, ...crawl }, input, kept) => ({
  ...withHint(
    { ...crawl, pages: crawl.pages.slice(0, kept) },
    joinHints(cutHint(kept, crawl.pages.length), alreadyEnded(crawl, input))
  ),
  pagesTruncated: true
})

/**
 * The cursor continues after the last page the API sent, so with some pages cut
 * it would skip them: it is left out, and the hint says how to go on. The
 * `pageSize` of the hint is always lower than the pages of this answer, so no
 * call repeats. The answer is measured with that hint in it.
 */
const mostWholePages = (crawl, input) => {
  let kept = 0
  let tooMany = crawl.pages.length
  while (tooMany - kept > 1) {
    const middle = Math.floor((kept + tooMany) / 2)
    if (fits(firstPages(crawl, input, middle))) kept = middle
    else tooMany = middle
  }
  return firstPages(crawl, input, kept)
}

const longPageHint = (url, isCut) =>
  `The page ${url} is too long for a tool result, so its content is ${
    isCut ? 'cut, and the fields after the cut can be empty' : 'left out'
  }. To read it, request that page on its own, outside this crawl, with a \`selector\` for the part you need.`

/** A page that is cut on its own keeps the cursor: no other page is lost. */
const cutLonePage = (crawl, hint) => {
  const [page] = crawl.pages
  const answerWith = isCut =>
    withHint(crawl, joinHints(longPageHint(page.url, isCut), hint))
  const answer = shareFields(answerWith(true))
  if (answer.pages?.length > 0 && fits(answer)) return answer
  return {
    ...answerWith(false),
    pages: [{ ...page, data: null }],
    pagesTruncated: true
  }
}

const fitPages = (crawl, input) => {
  const hint = endedHint(crawl, input)
  const answer = withHint(crawl, hint)
  if (fits(answer)) return answer
  return crawl.pages.length === 1
    ? cutLonePage(crawl, hint)
    : mostWholePages(crawl, input)
}

const isUnanswered = ({ code, statusCode }) =>
  statusCode === undefined || statusCode < 300
    ? code === 'EFATALCLIENT'
    : statusCode >= 500 || statusCode === 408

const isOutOfQuota = ({ statusCode, code }) =>
  code === 'ECREDITS' || (statusCode === 429 && code !== 'ECONCURRENCY')

const KEPT_CRAWL =
  'A crawl that started is kept until 24 hours after its end, or for the `ttl` of the call that started it, so it can expire before the quota resets. When there is quota again, read it with these same arguments, `start`: false and the same API key: that never starts another crawl. If it expired, ask the user before you start one, which pays for every page again.'

const KEY_NAMES_THE_CRAWL =
  'Do not add or change the key to read it: with another key it is another crawl, which pays for every page again.'

const quotaHint = (input, hint, { hints }) => {
  const kept =
    hints === 'remote' ? KEPT_CRAWL : `${KEPT_CRAWL} ${KEY_NAMES_THE_CRAWL}`
  return isPlainCall(input)
    ? `If no earlier call with these arguments started the crawl: ${
      hint ?? 'the quota ran out, so nothing was started. Tell the user.'
    } If one did, or its answer was lost: ${kept}`
    : `The quota ran out, so this call was not answered. ${kept} Tell the user.`
}

const unansweredHint = (error, hint) =>
  [
    hint ?? 'The API did not answer this call.',
    `Wait ${waitOf(
      error.headers
    )} seconds, then repeat this same call: if the crawl started, it goes on, and no page is paid for twice. If it fails 3 times in a row, tell the user.`
  ].join(' ')

const hintOfError = (input, error, hint, context) => {
  if (isOutOfQuota(error)) return quotaHint(input, hint, context)
  if (isUnanswered(error)) return unansweredHint(error, hint)
}

/** With no retries: each one is a request, and holds the call open. */
const crawlSite = async (_client, input) => {
  const {
    url,
    limit,
    depth,
    include,
    exclude,
    start,
    pageSize,
    cursor,
    markdown,
    data,
    headers,
    signal,
    fetch,
    ...options
  } = input
  const {
    status,
    data: body,
    response
  } = await mql(
    url,
    {
      ...options,
      ...((markdown || data) && {
        data: { ...(markdown && { markdown: { attr: 'markdown' } }), ...data }
      }),
      crawl: { limit, depth, include, exclude, start, pageSize, cursor }
    },
    {
      headers,
      signal,
      retry: 0,
      timeout: REQUEST_TIMEOUT_MS,
      ...(fetch && { fetch })
    }
  )
  const crawl = body?.crawl
  if (!crawl) throw withoutCrawlError(url)
  if (status !== 'pending') return fitPages(crawl, input)
  const { total, completed, failed } = crawl
  const secondsLeft = await hold(waitOf(response.headers), signal)
  return {
    status: 'pending',
    hint: pendingHint(crawl, input, secondsLeft),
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
      invoke: crawlSite,
      hintOf: hintOfError
    },
    settings
  )
}
