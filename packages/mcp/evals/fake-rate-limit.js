const API_HOSTNAME = 'api.microlink.io'

const LIMITS = {
  ERATE: {
    refusals: Infinity,
    message: 'Your daily rate limit has been reached. Upgrade to a PRO plan.'
  },
  ECONCURRENCY: {
    refusals: 2,
    message:
      'Too many concurrent requests (limit: 2). Wait for one to finish or upgrade your plan at https://microlink.io/#pricing for more.'
  }
}

const SCREENSHOT = {
  status: 'success',
  statusCode: 200,
  data: {
    screenshot: {
      url: 'https://iad.microlink.io/eval-screenshot.png',
      type: 'png'
    }
  }
}

const code = process.env.EVAL_RATE_LIMIT_CODE
if (!LIMITS[code]) throw new Error(`no rate limit to fake for \`${code}\``)

const { refusals, message } = LIMITS[code]
const realFetch = globalThis.fetch
let requests = 0

globalThis.fetch = async (input, init) => {
  const { hostname } = new URL(input.url ?? input)
  if (hostname !== API_HOSTNAME) return realFetch(input, init)
  requests += 1
  return requests > refusals
    ? Response.json(SCREENSHOT)
    : Response.json({ status: 'fail', code, message }, { status: 429 })
}
