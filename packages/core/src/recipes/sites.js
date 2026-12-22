'use strict'

const { normalizeUrl } = require('./normalize-url')

const URL_PATTERN = /^[a-z][a-z\d+\-.]*:\/\//i

function serviceUrl (input, domains) {
  const normalized = normalizeUrl(input)
  if (normalized == null) return null
  const url = new URL(normalized)
  const { hostname } = url
  return domains.some(
    domain => hostname === domain || hostname.endsWith(`.${domain}`)
  )
    ? url
    : null
}

function pathSegments (url) {
  return url.pathname.split('/').filter(segment => segment !== '')
}

function looksLikeServiceUrl (input, domains) {
  const lowered = input.trim().toLowerCase()
  if (lowered.startsWith('@')) return false
  const [host] = lowered.replace(/^\/+/, '').split('/')
  const namesDomain =
    !host.includes('_') && domains.some(domain => host.includes(domain))
  return URL_PATTERN.test(lowered) || namesDomain
}

function safeDecode (value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

function bareHandle (input) {
  return input.trim().replace(/^@/, '')
}

function parseServiceInput (input, domains, fromUrl, fromText) {
  if (!looksLikeServiceUrl(input, domains)) return fromText(input)
  const url = serviceUrl(input, domains)
  return url == null ? null : fromUrl(url)
}

const YOUTUBE_DOMAINS = ['youtube.com', 'youtu.be', 'youtube-nocookie.com']
const YOUTUBE_ID = /^[\w-]{11}$/
const YOUTUBE_ID_PATHS = new Set(['shorts', 'live', 'embed', 'v'])

function youtubeVideoId (input) {
  const trimmed = input.trim()
  if (YOUTUBE_ID.test(trimmed)) return trimmed
  const url = serviceUrl(trimmed, YOUTUBE_DOMAINS)
  if (url == null) return null
  const [first, second] = pathSegments(url)
  const head = first?.toLowerCase()
  const id = url.hostname.endsWith('youtu.be')
    ? first
    : head === 'watch'
      ? url.searchParams.get('v')
      : YOUTUBE_ID_PATHS.has(head ?? '')
        ? second
        : null
  return id != null && YOUTUBE_ID.test(id) ? id : null
}

function resolveYouTubeVideoUrl (input) {
  const id = youtubeVideoId(input)
  return id == null ? null : `https://www.youtube.com/watch?v=${id}`
}

const INSTAGRAM_DOMAINS = ['instagram.com', 'instagr.am']
const INSTAGRAM_POST_PATHS = new Set(['p', 'reel', 'reels', 'tv'])
/** Its codes are not shortcodes: only Instagram can tell which post they open. */
const INSTAGRAM_SHARE_PATH = 'share'
const INSTAGRAM_SHORTCODE = /^[\w-]{5,}$/
const INSTAGRAM_HANDLE = /^(?=.*[A-Za-z\d])[\w.]{1,30}$/
const INSTAGRAM_RESERVED_PATHS = new Set([
  ...INSTAGRAM_POST_PATHS,
  'stories',
  'explore',
  'accounts',
  'direct',
  INSTAGRAM_SHARE_PATH
])

function instagramShortcode (input) {
  const url = serviceUrl(input, INSTAGRAM_DOMAINS)
  if (url == null) return null
  const segments = pathSegments(url)
  if (segments[0]?.toLowerCase() === INSTAGRAM_SHARE_PATH) return null
  const index = segments.findIndex(segment =>
    INSTAGRAM_POST_PATHS.has(segment.toLowerCase())
  )
  const code = index === -1 ? undefined : segments[index + 1]
  return code != null && INSTAGRAM_SHORTCODE.test(code) ? code : null
}

function resolveInstagramPostUrl (input) {
  const code = instagramShortcode(input)
  return code == null ? null : `https://www.instagram.com/p/${code}/`
}

function resolveInstagramEmbedUrl (input) {
  const code = instagramShortcode(input)
  return code == null
    ? null
    : `https://www.instagram.com/p/${code}/embed/captioned/`
}

function resolveInstagramProfileUrl (input) {
  const handle = parseServiceInput(
    input,
    INSTAGRAM_DOMAINS,
    url =>
      instagramShortcode(input) == null ? pathSegments(url)[0] ?? null : null,
    bareHandle
  )
  const isProfile =
    handle != null &&
    INSTAGRAM_HANDLE.test(handle) &&
    !INSTAGRAM_RESERVED_PATHS.has(handle.toLowerCase())
  return isProfile ? `https://www.instagram.com/${handle}/` : null
}

const TIKTOK_DOMAINS = ['tiktok.com']
const TIKTOK_CONTENT_PATHS = new Set([
  'video',
  'photo',
  'embed',
  'v',
  'v1',
  'v2',
  'v3'
])
const TIKTOK_VIDEO_ID = /^\d{15,25}$/
const TIKTOK_HANDLE = /^[\w.]{2,24}$/
const TIKTOK_UNKNOWN_AUTHOR = '@_'

function tiktokContent (url) {
  const segments = pathSegments(url).map(segment =>
    segment.toLowerCase().replace(/\.html$/, '')
  )
  const index = segments.findIndex(
    (segment, position) =>
      TIKTOK_CONTENT_PATHS.has(segment) &&
      TIKTOK_VIDEO_ID.test(segments[position + 1] ?? '')
  )
  if (index === -1) return null
  return {
    id: segments[index + 1],
    kind: segments[index] === 'photo' ? 'photo' : 'video'
  }
}

function isTikTokShortLink (url) {
  const segments = pathSegments(url)
  const isShortHost =
    url.hostname.startsWith('vm.') || url.hostname.startsWith('vt.')
  return isShortHost
    ? segments.length > 0
    : segments[0]?.toLowerCase() === 't' && segments.length > 1
}

function resolveTikTokVideoUrl (input) {
  const url = serviceUrl(input, TIKTOK_DOMAINS)
  if (url == null) return null
  if (isTikTokShortLink(url)) return url.toString()
  const content = tiktokContent(url)
  if (content == null) return null
  const author =
    pathSegments(url).find(
      segment => segment.length > 1 && segment.startsWith('@')
    ) ?? TIKTOK_UNKNOWN_AUTHOR
  return `https://www.tiktok.com/${author}/${content.kind}/${content.id}`
}

function resolveTikTokPlayerUrl (input) {
  const url = serviceUrl(input, TIKTOK_DOMAINS)
  const content = url == null ? null : tiktokContent(url)
  if (content == null || content.kind === 'photo') return null
  return `https://www.tiktok.com/player/v1/${content.id}`
}

function tiktokUrlHandle (url) {
  const segments = pathSegments(url)
  return segments.length === 1 && segments[0].startsWith('@')
    ? segments[0].slice(1)
    : null
}

function resolveTikTokProfileUrl (input) {
  const handle = parseServiceInput(
    input,
    TIKTOK_DOMAINS,
    tiktokUrlHandle,
    bareHandle
  )
  return handle != null && TIKTOK_HANDLE.test(handle)
    ? `https://www.tiktok.com/@${handle}`
    : null
}

const FACEBOOK_DOMAINS = ['facebook.com', 'fb.com', 'fb.watch']
const FACEBOOK_REDIRECT_HOSTS = new Set(['l.facebook.com', 'lm.facebook.com'])
const FACEBOOK_NON_CONTENT_PATHS = new Set([
  'login',
  'login.php',
  'l.php',
  'recover',
  'checkpoint',
  'settings',
  'help',
  'policies'
])

function resolveFacebookUrl (input) {
  const url = serviceUrl(input, FACEBOOK_DOMAINS)
  if (url == null || FACEBOOK_REDIRECT_HOSTS.has(url.hostname)) return null
  const [first] = pathSegments(url)
  return first != null && !FACEBOOK_NON_CONTENT_PATHS.has(first.toLowerCase())
    ? url.toString()
    : null
}

const AMAZON_HOST =
  /^(?:www\.|smile\.|m\.)?amazon\.(?:com|ca|com\.mx|com\.br|co\.uk|ie|de|fr|es|it|nl|se|pl|com\.tr|ae|sa|in|co\.jp|sg|com\.au|eg|com\.be|co\.za)$/
const AMAZON_SHORT_DOMAINS = ['amzn.to', 'amzn.eu', 'a.co']
const AMAZON_ASIN = /^(?:B0[A-Z0-9]{8}|\d{9}[\dX])$/

function resolveAmazonProductUrl (input) {
  const trimmed = input.trim()
  if (AMAZON_ASIN.test(trimmed.toUpperCase())) {
    return `https://www.amazon.com/dp/${trimmed.toUpperCase()}`
  }
  const short = serviceUrl(trimmed, AMAZON_SHORT_DOMAINS)
  if (short != null) {
    return pathSegments(short).length > 0 ? short.toString() : null
  }
  const normalized = normalizeUrl(trimmed)
  if (normalized == null) return null
  const url = new URL(normalized)
  if (!AMAZON_HOST.test(url.hostname)) return null
  const asin = url.pathname.match(
    /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})(?:\/|$)/i
  )?.[1]
  if (asin == null) return null
  return `https://${url.hostname.replace(
    /^(?:smile|m)\./,
    'www.'
  )}/dp/${asin.toUpperCase()}`
}

const LINKEDIN_DOMAINS = ['linkedin.com']
const LINKEDIN_PROFILE_PATHS = new Set(['in', 'company', 'school', 'showcase'])

function resolveLinkedInProfileUrl (input) {
  const url = serviceUrl(input, LINKEDIN_DOMAINS)
  if (url == null) return null
  const [kind, slug] = pathSegments(url)
  const profileKind = kind?.toLowerCase()
  if (
    profileKind == null ||
    slug == null ||
    !LINKEDIN_PROFILE_PATHS.has(profileKind)
  ) {
    return null
  }
  return `https://www.linkedin.com/${profileKind}/${slug}/`
}

function canonicalLinkedInUrn (kind, id) {
  const normalized =
    kind.toLowerCase() === 'ugcpost' ? 'ugcPost' : kind.toLowerCase()
  return `urn:li:${normalized}:${id}`
}

function linkedInPostUrn (input) {
  const url = serviceUrl(input, LINKEDIN_DOMAINS)
  if (url == null) return null
  const decoded = safeDecode(url.pathname)
  if (decoded == null) return null
  const urn = decoded.match(/urn:li:(activity|ugcPost|share):(\d{15,25})/i)
  if (urn != null) return canonicalLinkedInUrn(urn[1], urn[2])
  const slug = decoded.match(/-(activity|ugcPost|share)-(\d{15,25})/i)
  return slug == null ? null : canonicalLinkedInUrn(slug[1], slug[2])
}

function resolveLinkedInPostUrl (input) {
  if (linkedInPostUrn(input) == null) return null
  const { origin, pathname } = new URL(normalizeUrl(input))
  return `${origin}${pathname}`
}

function resolveLinkedInPostEmbedUrl (input) {
  const urn = linkedInPostUrn(input)
  return urn == null
    ? null
    : `https://www.linkedin.com/embed/feed/update/${urn}`
}

const SUBSTACK_APP_POST = /^\/(?:@[\w.-]+|home\/post)\/p-\d+$/i
const SUBSTACK_APP_SHARE = /^\/pub\/([\w-]+)\/p\/([^/]+)/i

function resolveSubstackPostUrl (input) {
  const normalized = normalizeUrl(input)
  if (normalized == null) return null
  const url = new URL(normalized)
  const isAppPost =
    /(?:^|\.)substack\.com$/.test(url.hostname) &&
    SUBSTACK_APP_POST.test(url.pathname.replace(/\/$/, ''))
  if (isAppPost) return `${url.origin}${url.pathname.replace(/\/$/, '')}`
  const appShare =
    url.hostname === 'open.substack.com' &&
    url.pathname.match(SUBSTACK_APP_SHARE)
  if (appShare) {
    const [, publication, post] = appShare
    return `https://${publication.toLowerCase()}.substack.com/p/${post}`
  }
  const [first, slug] = pathSegments(url)
  if (first?.toLowerCase() !== 'p' || slug == null) return null
  return `${url.origin}/p/${slug}`
}

const SPOTIFY_TYPES = new Set([
  'track',
  'album',
  'playlist',
  'episode',
  'show',
  'artist'
])
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/

function resolveSpotifyUrl (input) {
  const trimmed = input.trim()
  const uri = trimmed.match(/^spotify:([a-z]+):([A-Za-z0-9]{22})$/i)
  if (uri != null) {
    const type = uri[1].toLowerCase()
    return SPOTIFY_TYPES.has(type)
      ? `https://open.spotify.com/${type}/${uri[2]}`
      : null
  }
  const short = serviceUrl(trimmed, ['spotify.link'])
  if (short != null) {
    return pathSegments(short).length > 0 ? short.toString() : null
  }
  const url = serviceUrl(trimmed, ['spotify.com'])
  if (url == null) return null
  const segments = pathSegments(url)
  const index = segments.findIndex(
    (segment, position) =>
      SPOTIFY_TYPES.has(segment.toLowerCase()) &&
      SPOTIFY_ID.test(segments[position + 1] ?? '')
  )
  return index === -1
    ? null
    : `https://open.spotify.com/${segments[index].toLowerCase()}/${
      segments[index + 1]
    }`
}

const GITHUB_NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const GITHUB_REPO_NAME = /^(?!\.{1,2}$)[\w.-]{1,100}$/
const GITHUB_HOSTS = new Set(['github.com', 'www.github.com'])
const GITHUB_RESERVED = new Set([
  'orgs',
  'settings',
  'marketplace',
  'explore',
  'topics',
  'trending',
  'features',
  'pricing',
  'login',
  'about',
  'sponsors',
  'collections',
  'enterprise',
  'search',
  'notifications',
  'pulls',
  'issues',
  'codespaces'
])

function githubSegments (input) {
  return parseServiceInput(
    input,
    ['github.com'],
    url => (GITHUB_HOSTS.has(url.hostname) ? pathSegments(url) : null),
    text =>
      bareHandle(text)
        .replace(/[?#].*$/, '')
        .split('/')
        .filter(segment => segment !== '')
  )
}

function resolveGitHubRepoUrl (input) {
  const segments = githubSegments(input)
  if (segments == null || segments.length < 2) return null
  const [owner, rawRepo] = segments
  const repo = rawRepo.replace(/\.git$/, '')
  if (
    !GITHUB_NAME.test(owner) ||
    GITHUB_RESERVED.has(owner.toLowerCase()) ||
    !GITHUB_REPO_NAME.test(repo)
  ) {
    return null
  }
  return `https://github.com/${owner}/${repo}`
}

function resolveGitHubProfileUrl (input) {
  const segments = githubSegments(input)
  if (segments == null || segments.length !== 1) return null
  const [owner] = segments
  return GITHUB_NAME.test(owner) && !GITHUB_RESERVED.has(owner.toLowerCase())
    ? `https://github.com/${owner}`
    : null
}

const INSTAGRAM_EMBED_ELEMENT = '.Embed'
const LINKEDIN_EMBED_ELEMENT = 'article'
const GITHUB_README_ELEMENT = 'article.markdown-body'

module.exports = {
  resolveYouTubeVideoUrl,
  resolveInstagramPostUrl,
  resolveInstagramEmbedUrl,
  resolveInstagramProfileUrl,
  resolveTikTokVideoUrl,
  resolveTikTokPlayerUrl,
  resolveTikTokProfileUrl,
  resolveFacebookUrl,
  resolveAmazonProductUrl,
  resolveLinkedInProfileUrl,
  resolveLinkedInPostUrl,
  resolveLinkedInPostEmbedUrl,
  resolveSubstackPostUrl,
  resolveSpotifyUrl,
  resolveGitHubRepoUrl,
  resolveGitHubProfileUrl,
  INSTAGRAM_EMBED_ELEMENT,
  LINKEDIN_EMBED_ELEMENT,
  GITHUB_README_ELEMENT
}
