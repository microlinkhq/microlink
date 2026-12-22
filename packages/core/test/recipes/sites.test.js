import { describe, expect, it } from 'vitest'
import {
  normalizeUrl,
  resolveAmazonProductUrl,
  resolveFacebookUrl,
  resolveGitHubProfileUrl,
  resolveGitHubRepoUrl,
  resolveInstagramEmbedUrl,
  resolveInstagramPostUrl,
  resolveInstagramProfileUrl,
  resolveLinkedInPostEmbedUrl,
  resolveLinkedInPostUrl,
  resolveLinkedInProfileUrl,
  resolveSpotifyUrl,
  resolveSubstackPostUrl,
  resolveTikTokPlayerUrl,
  resolveTikTokProfileUrl,
  resolveTikTokVideoUrl,
  resolveYouTubeVideoUrl
} from '../../src/recipes/index.js'

describe('normalizeUrl', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['HTTP://Example.com/A', 'http://example.com/A'],
    ['example.com:8080/a', 'https://example.com:8080/a'],
    ['example.com:8080', 'https://example.com:8080/'],
    ['localhost:3000?a', 'https://localhost:3000/?a'],
    ['example.com:8080#a', 'https://example.com:8080/#a'],
    ['http://example.com:8080', 'http://example.com:8080/'],
    ['foo_bar.example.com', 'https://foo_bar.example.com/'],
    ['//example.com', 'https://example.com/'],
    ['example.com.', 'https://example.com./'],
    ['http://[::1]/a', 'http://[::1]/a'],
    ['[2001:db8::1]:8080', 'https://[2001:db8::1]:8080/'],
    ['localhost', 'https://localhost/'],
    ['127.0.0.1', 'https://127.0.0.1/']
  ])('reads %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected)
  })

  it.each([
    '',
    ' ',
    'example',
    'mailto:a@example.com',
    'mailto:1',
    'mailto:1@example.com',
    'ftp://example.com',
    'javascript:alert(1)',
    'https://.',
    'https://-example.com',
    'https://a..com',
    'http://[::1',
    'http://[zz]/'
  ])('rejects %j', input => {
    expect(normalizeUrl(input)).toBeNull()
  })
})

describe('resolveYouTubeVideoUrl', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=PL123',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    'dQw4w9WgXcQ'
  ])('canonicalizes %s to the watch page', input => {
    expect(resolveYouTubeVideoUrl(input)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    )
  })

  it.each([
    'https://www.youtube.com/@microlinkhq',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/clip/dQw4w9WgXcQ',
    'https://vimeo.com/76979871',
    'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
    'never gonna give you up'
  ])('rejects %s', input => {
    expect(resolveYouTubeVideoUrl(input)).toBeNull()
  })
})

describe('Instagram resolvers', () => {
  it.each([
    'https://www.instagram.com/p/DcOX3hWFiey/',
    'instagram.com/p/DcOX3hWFiey?igsh=abc',
    'https://www.instagram.com/reel/DcOX3hWFiey/?utm_source=ig_web_copy_link',
    'https://www.instagram.com/reels/DcOX3hWFiey',
    'https://www.instagram.com/nasa/p/DcOX3hWFiey/',
    'https://instagr.am/p/DcOX3hWFiey'
  ])('reads the shortcode from %s', input => {
    expect(resolveInstagramPostUrl(input)).toBe(
      'https://www.instagram.com/p/DcOX3hWFiey/'
    )
    expect(resolveInstagramEmbedUrl(input)).toBe(
      'https://www.instagram.com/p/DcOX3hWFiey/embed/captioned/'
    )
  })

  it.each([
    'https://www.instagram.com/share/reel/BADa1bC2d3',
    'https://www.instagram.com/Share/p/BADa1bC2d3',
    'https://www.instagram.com/share/BADa1bC2d3'
  ])('does not take the code of the share link %s for a post', input => {
    expect(resolveInstagramPostUrl(input)).toBeNull()
    expect(resolveInstagramEmbedUrl(input)).toBeNull()
    expect(resolveInstagramProfileUrl(input)).toBeNull()
  })

  it('rejects profiles and other hosts as posts', () => {
    expect(resolveInstagramPostUrl('https://www.instagram.com/p/ab')).toBeNull()
    expect(
      resolveInstagramPostUrl('https://www.instagram.com/nasa/')
    ).toBeNull()
    expect(
      resolveInstagramPostUrl('https://example.com/p/DcOX3hWFiey')
    ).toBeNull()
  })

  it.each([
    ['@natgeo', 'https://www.instagram.com/natgeo/'],
    ['natgeo', 'https://www.instagram.com/natgeo/'],
    [
      'https://www.instagram.com/natgeo/?hl=en',
      'https://www.instagram.com/natgeo/'
    ],
    ['instagram.com/nat.geo_', 'https://www.instagram.com/nat.geo_/'],
    ['  @natgeo  ', 'https://www.instagram.com/natgeo/'],
    [
      '  https://www.instagram.com/natgeo/  ',
      'https://www.instagram.com/natgeo/'
    ]
  ])('resolves the profile %s', (input, expected) => {
    expect(resolveInstagramProfileUrl(input)).toBe(expected)
  })

  it.each([
    'https://www.instagram.com/p/DcOX3hWFiey/',
    'https://www.instagram.com/explore/',
    'https://www.tiktok.com/@natgeo',
    'not a handle!'
  ])('rejects %s as a profile', input => {
    expect(resolveInstagramProfileUrl(input)).toBeNull()
  })
})

describe('TikTok resolvers', () => {
  it.each([
    'https://www.tiktok.com/@scout2015/video/6718335390845095173',
    'tiktok.com/@scout2015/video/6718335390845095173?is_from_webapp=1&sender_device=pc',
    'https://m.tiktok.com/@scout2015/video/6718335390845095173'
  ])('canonicalizes the video %s', input => {
    expect(resolveTikTokVideoUrl(input)).toBe(
      'https://www.tiktok.com/@scout2015/video/6718335390845095173'
    )
    expect(resolveTikTokPlayerUrl(input)).toBe(
      'https://www.tiktok.com/player/v1/6718335390845095173'
    )
  })

  it('keeps share links, which only TikTok can expand, and has no player for them', () => {
    expect(resolveTikTokVideoUrl('https://vm.tiktok.com/ZMabc123/')).toBe(
      'https://vm.tiktok.com/ZMabc123/'
    )
    expect(resolveTikTokVideoUrl('https://www.tiktok.com/t/ZPNSAspNT/')).toBe(
      'https://www.tiktok.com/t/ZPNSAspNT/'
    )
    expect(resolveTikTokPlayerUrl('https://vm.tiktok.com/ZMabc123/')).toBeNull()
  })

  it.each([
    'https://m.tiktok.com/v/6718335390845095173.html',
    'https://www.tiktok.com/embed/6718335390845095173',
    'https://www.tiktok.com/embed/v2/6718335390845095173',
    'https://www.tiktok.com/embed/v3/6718335390845095173',
    'https://www.tiktok.com/player/v1/6718335390845095173'
  ])('reads the video of %s', input => {
    expect(resolveTikTokVideoUrl(input)).toBe(
      'https://www.tiktok.com/@_/video/6718335390845095173'
    )
  })

  it('reads the id from embed and player pages', () => {
    expect(
      resolveTikTokPlayerUrl(
        'https://www.tiktok.com/embed/v2/6718335390845095173'
      )
    ).toBe('https://www.tiktok.com/player/v1/6718335390845095173')
    expect(
      resolveTikTokPlayerUrl(
        'https://www.tiktok.com/player/v1/6718335390845095173'
      )
    ).toBe('https://www.tiktok.com/player/v1/6718335390845095173')
  })

  it('fills the author of the page m.tiktok.com sends a video to', () => {
    expect(
      resolveTikTokVideoUrl(
        'https://www.tiktok.com/@/video/6718335390845095173'
      )
    ).toBe('https://www.tiktok.com/@_/video/6718335390845095173')
  })

  it('rejects profiles and other hosts as videos', () => {
    expect(
      resolveTikTokVideoUrl('https://www.tiktok.com/music/6718335390845095173')
    ).toBeNull()
    expect(
      resolveTikTokVideoUrl('https://www.tiktok.com/@scout2015')
    ).toBeNull()
    expect(
      resolveTikTokVideoUrl(
        'https://example.com/@scout2015/video/6718335390845095173'
      )
    ).toBeNull()
  })

  it.each([
    ['@scout2015', 'https://www.tiktok.com/@scout2015'],
    ['scout2015', 'https://www.tiktok.com/@scout2015'],
    [
      'https://www.tiktok.com/@scout2015?lang=en',
      'https://www.tiktok.com/@scout2015'
    ],
    ['  @scout2015  ', 'https://www.tiktok.com/@scout2015'],
    [
      '  https://www.tiktok.com/@scout2015  ',
      'https://www.tiktok.com/@scout2015'
    ]
  ])('resolves the profile %s', (input, expected) => {
    expect(resolveTikTokProfileUrl(input)).toBe(expected)
  })

  it.each([
    '@a',
    'not a handle',
    'x'.repeat(25),
    'https://www.tiktok.com/@a',
    'https://www.tiktok.com/@a-b'
  ])('rejects %s, which is not a TikTok handle', input => {
    expect(resolveTikTokProfileUrl(input)).toBeNull()
  })

  it('rejects a video page as a profile', () => {
    expect(resolveTikTokProfileUrl('https://www.tiktok.com/explore')).toBeNull()
    expect(
      resolveTikTokProfileUrl(
        'https://www.tiktok.com/@scout2015/video/6718335390845095173'
      )
    ).toBeNull()
    expect(
      resolveTikTokProfileUrl(
        'https://www.tiktok.com/@scout2015/photo/6718335390845095173'
      )
    ).toBeNull()
  })
})

describe('resolveFacebookUrl', () => {
  it.each([
    'https://www.facebook.com/watch/?v=10155278547321729',
    'https://www.facebook.com/reel/1107589251684999',
    'https://www.facebook.com/share/r/1EBZJqEcqK/',
    'https://m.facebook.com/Meta',
    'https://fb.watch/abc123/'
  ])('accepts %s', input => {
    expect(resolveFacebookUrl(input)).not.toBeNull()
  })

  it('rejects the home page and other hosts', () => {
    expect(resolveFacebookUrl('https://www.facebook.com/')).toBeNull()
    expect(resolveFacebookUrl('https://notfacebook.com/Meta')).toBeNull()
  })
})

describe('resolveAmazonProductUrl', () => {
  it.each([
    [
      'https://www.amazon.com/Atomic-Habits-Proven-Build-Break/dp/0735211299/ref=sr_1_1?keywords=atomic',
      'https://www.amazon.com/dp/0735211299'
    ],
    ['amazon.com/dp/0735211299', 'https://amazon.com/dp/0735211299'],
    [
      'https://www.amazon.co.uk/gp/product/B0CHWRXH8B?th=1',
      'https://www.amazon.co.uk/dp/B0CHWRXH8B'
    ],
    [
      'https://www.amazon.de/gp/aw/d/b0chwrxh8b',
      'https://www.amazon.de/dp/B0CHWRXH8B'
    ],
    [
      'https://smile.amazon.com/dp/B0CHWRXH8B',
      'https://www.amazon.com/dp/B0CHWRXH8B'
    ],
    ['B0CHWRXH8B', 'https://www.amazon.com/dp/B0CHWRXH8B'],
    ['https://amzn.to/3xyz', 'https://amzn.to/3xyz']
  ])('resolves %s', (input, expected) => {
    expect(resolveAmazonProductUrl(input)).toBe(expected)
  })

  it.each([
    'https://www.amazon.com/s?k=airpods',
    'https://amazon.evil.com/dp/B0CHWRXH8B',
    'https://www.ebay.com/dp/B0CHWRXH8B',
    'airpods'
  ])('rejects %s', input => {
    expect(resolveAmazonProductUrl(input)).toBeNull()
  })
})

describe('LinkedIn resolvers', () => {
  it.each([
    [
      'https://www.linkedin.com/in/williamhgates?trk=public',
      'https://www.linkedin.com/in/williamhgates/'
    ],
    [
      'linkedin.com/company/microsoft/posts',
      'https://www.linkedin.com/company/microsoft/'
    ],
    [
      'https://es.linkedin.com/school/stanford-university',
      'https://www.linkedin.com/school/stanford-university/'
    ]
  ])('resolves the profile %s', (input, expected) => {
    expect(resolveLinkedInProfileUrl(input)).toBe(expected)
  })

  it('rejects feeds and jobs as profiles', () => {
    expect(
      resolveLinkedInProfileUrl('https://www.linkedin.com/company/')
    ).toBeNull()
    expect(
      resolveLinkedInProfileUrl('https://www.linkedin.com/feed/')
    ).toBeNull()
    expect(
      resolveLinkedInProfileUrl('https://www.linkedin.com/jobs/view/123')
    ).toBeNull()
  })

  const post =
    'https://www.linkedin.com/posts/satyanadella_my-annual-letter-activity-7518773411783921665-oUCW'

  it('keeps a post URL without its tracking params and finds its embed', () => {
    expect(resolveLinkedInPostUrl(`${post}?utm_source=share`)).toBe(post)
    expect(resolveLinkedInPostEmbedUrl(post)).toBe(
      'https://www.linkedin.com/embed/feed/update/urn:li:activity:7518773411783921665'
    )
  })

  it.each([
    [
      'https://www.linkedin.com/feed/update/urn:li:activity:7477432308610969600/',
      'urn:li:activity:7477432308610969600'
    ],
    [
      'https://www.linkedin.com/feed/update/urn%3Ali%3AugcPost%3A7495429107460055040',
      'urn:li:ugcPost:7495429107460055040'
    ],
    [
      'https://www.linkedin.com/posts/afdal_kitchen-ugcPost-7495429107460055040-IPyx/',
      'urn:li:ugcPost:7495429107460055040'
    ]
  ])('reads the urn from %s', (input, urn) => {
    expect(resolveLinkedInPostEmbedUrl(input)).toBe(
      `https://www.linkedin.com/embed/feed/update/${urn}`
    )
  })

  it('rejects a profile as a post', () => {
    expect(
      resolveLinkedInPostUrl('https://www.linkedin.com/in/williamhgates')
    ).toBeNull()
  })
})

describe('resolveSubstackPostUrl', () => {
  it('keeps the post on substack.com and custom domains, without query or comments', () => {
    expect(
      resolveSubstackPostUrl(
        'https://garymarcus.substack.com/p/is-agi-the-right-goal-for-ai/comments?utm_campaign=post'
      )
    ).toBe('https://garymarcus.substack.com/p/is-agi-the-right-goal-for-ai')
    expect(resolveSubstackPostUrl('www.noahpinion.blog/p/the-us-economy')).toBe(
      'https://www.noahpinion.blog/p/the-us-economy'
    )
  })

  it('turns a share link of the Substack app into the post of its publication', () => {
    expect(
      resolveSubstackPostUrl(
        'https://open.substack.com/pub/GaryMarcus/p/is-agi-the-right-goal-for-ai?r=1&utm_medium=ios'
      )
    ).toBe('https://garymarcus.substack.com/p/is-agi-the-right-goal-for-ai')
    expect(
      resolveSubstackPostUrl('https://open.substack.com/pub/garymarcus')
    ).toBeNull()
    expect(
      resolveSubstackPostUrl('https://example.com/pub/garymarcus/p/a')
    ).toBeNull()
  })

  it('takes the paths of the Substack app only on substack.com', () => {
    expect(
      resolveSubstackPostUrl('https://example.com/@garymarcus/p-160493849')
    ).toBeNull()
  })

  it('rejects publication home pages', () => {
    expect(
      resolveSubstackPostUrl('https://garymarcus.substack.com/p/')
    ).toBeNull()
    expect(resolveSubstackPostUrl('https://garymarcus.substack.com')).toBeNull()
    expect(
      resolveSubstackPostUrl('https://garymarcus.substack.com/archive')
    ).toBeNull()
  })
})

describe('resolveSpotifyUrl', () => {
  it.each([
    [
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc',
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'
    ],
    [
      'https://open.spotify.com/intl-es/album/6eUW0wxWtzkFdaEFsTJto6',
      'https://open.spotify.com/album/6eUW0wxWtzkFdaEFsTJto6'
    ],
    [
      'open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
    ],
    [
      'spotify:episode:512ojhOuo1ktJprKbVcKyQ',
      'https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ'
    ]
  ])('resolves %s', (input, expected) => {
    expect(resolveSpotifyUrl(input)).toBe(expected)
  })

  it.each([
    'https://open.spotify.com/',
    'https://open.spotify.com/user/spotify',
    'spotify:user:4cOdK2wGLETKBW3PvgPWqT',
    'https://soundcloud.com/track/4cOdK2wGLETKBW3PvgPWqT'
  ])('rejects %s', input => {
    expect(resolveSpotifyUrl(input)).toBeNull()
  })
})

describe('GitHub resolvers', () => {
  it.each([
    ['microlinkhq/browserless', 'https://github.com/microlinkhq/browserless'],
    [
      'https://github.com/microlinkhq/browserless/tree/master/packages',
      'https://github.com/microlinkhq/browserless'
    ],
    [
      'github.com/microlinkhq/browserless.git',
      'https://github.com/microlinkhq/browserless'
    ],
    ['https://github.com/vercel/next.js', 'https://github.com/vercel/next.js'],
    [
      'github/training.github.com',
      'https://github.com/github/training.github.com'
    ],
    [
      '//github.com/microlinkhq/browserless',
      'https://github.com/microlinkhq/browserless'
    ],
    [
      '  microlinkhq/browserless  ',
      'https://github.com/microlinkhq/browserless'
    ],
    [
      '  https://github.com/microlinkhq/browserless  ',
      'https://github.com/microlinkhq/browserless'
    ]
  ])('resolves the repository %s', (input, expected) => {
    expect(resolveGitHubRepoUrl(input)).toBe(expected)
  })

  it.each([
    '-microlinkhq/browserless',
    'https://github.com/microlinkhq',
    'https://github.com/orgs/microlinkhq/people',
    'https://gitlab.com/microlinkhq/browserless'
  ])('rejects %s as a repository', input => {
    expect(resolveGitHubRepoUrl(input)).toBeNull()
  })

  it.each([
    ['@microlinkhq', 'https://github.com/microlinkhq'],
    ['Kikobeats', 'https://github.com/Kikobeats'],
    ['https://github.com/microlinkhq', 'https://github.com/microlinkhq']
  ])('resolves the profile %s', (input, expected) => {
    expect(resolveGitHubProfileUrl(input)).toBe(expected)
  })

  it('rejects repositories and reserved pages as profiles', () => {
    expect(resolveGitHubProfileUrl('-microlinkhq')).toBeNull()
    expect(resolveGitHubProfileUrl('microlinkhq/browserless')).toBeNull()
    expect(resolveGitHubProfileUrl('https://github.com/explore')).toBeNull()
  })
})

describe('resolver hardening', () => {
  it('returns null instead of throwing on a malformed LinkedIn path', () => {
    expect(
      resolveLinkedInPostUrl(
        'linkedin.com/posts/foo-activity-7518773411783921665-%zz'
      )
    ).toBeNull()
    expect(
      resolveLinkedInPostEmbedUrl(
        'https://www.linkedin.com/posts/a%E0%A4-activity-7518773411783921665-x'
      )
    ).toBeNull()
  })

  it('accepts capitalized domains, as mobile keyboards type them', () => {
    expect(resolveInstagramProfileUrl('Instagram.com/natgeo')).toBe(
      'https://www.instagram.com/natgeo/'
    )
    expect(resolveInstagramProfileUrl('instagr.am/natgeo')).toBe(
      'https://www.instagram.com/natgeo/'
    )
    expect(resolveTikTokProfileUrl('TikTok.com/@scout2015')).toBe(
      'https://www.tiktok.com/@scout2015'
    )
    expect(resolveGitHubRepoUrl('Github.com/microlinkhq/browserless')).toBe(
      'https://github.com/microlinkhq/browserless'
    )
  })

  it('anchors the Amazon ASIN and only takes ASIN-shaped bare input', () => {
    expect(resolveAmazonProductUrl('amazon.com/dp/0735211299xyz')).toBeNull()
    expect(resolveAmazonProductUrl('HELLOWORLD')).toBeNull()
    expect(resolveAmazonProductUrl('b0chwrxh8b')).toBe(
      'https://www.amazon.com/dp/B0CHWRXH8B'
    )
    expect(resolveAmazonProductUrl('080442957X')).toBe(
      'https://www.amazon.com/dp/080442957X'
    )
    expect(resolveAmazonProductUrl('https://m.amazon.com/dp/B0CHWRXH8B')).toBe(
      'https://www.amazon.com/dp/B0CHWRXH8B'
    )
    expect(resolveAmazonProductUrl('https://www.amazon.ie/dp/B0CHWRXH8B')).toBe(
      'https://www.amazon.ie/dp/B0CHWRXH8B'
    )
    expect(resolveAmazonProductUrl('https://amzn.to/')).toBeNull()
  })

  it('keeps GitHub to github.com repositories', () => {
    expect(
      resolveGitHubRepoUrl('https://gist.github.com/kikobeats/abc123')
    ).toBeNull()
    expect(
      resolveGitHubRepoUrl(
        'https://api.github.com/repos/microlinkhq/browserless'
      )
    ).toBeNull()
    expect(resolveGitHubRepoUrl('foo/..')).toBeNull()
    expect(resolveGitHubRepoUrl('foo/.')).toBeNull()
    expect(resolveGitHubRepoUrl('microlinkhq/browserless#readme')).toBe(
      'https://github.com/microlinkhq/browserless'
    )
    expect(resolveGitHubRepoUrl('microlinkhq/browserless?tab=readme')).toBe(
      'https://github.com/microlinkhq/browserless'
    )
  })

  it('rejects Instagram handles made only of dots', () => {
    expect(resolveInstagramProfileUrl('.')).toBeNull()
    expect(resolveInstagramProfileUrl('..')).toBeNull()
  })

  it('needs a TikTok share code and fills a missing author', () => {
    expect(resolveTikTokVideoUrl('https://vm.tiktok.com/')).toBeNull()
    expect(resolveTikTokVideoUrl('https://www.tiktok.com/t/')).toBeNull()
    expect(
      resolveTikTokVideoUrl('https://www.tiktok.com/video/6718335390845095173')
    ).toBe('https://www.tiktok.com/@_/video/6718335390845095173')
  })

  it('rejects Facebook login pages and the outbound link redirector', () => {
    expect(resolveFacebookUrl('https://www.facebook.com/login')).toBeNull()
    expect(
      resolveFacebookUrl('https://www.facebook.com/l.php?u=https://evil.com')
    ).toBeNull()
    expect(
      resolveFacebookUrl('https://l.facebook.com/l.php?u=https://evil.com')
    ).toBeNull()
  })

  it('accepts Substack app share links', () => {
    expect(
      resolveSubstackPostUrl('https://substack.com/@garymarcus/p-160493849')
    ).toBe('https://substack.com/@garymarcus/p-160493849')
    expect(
      resolveSubstackPostUrl('https://substack.com/home/post/p-160493849/')
    ).toBe('https://substack.com/home/post/p-160493849')
  })

  it('reads Spotify ids past an unrelated type segment, capitalized URIs, and short links', () => {
    expect(
      resolveSpotifyUrl(
        'https://open.spotify.com/artist/track/4cOdK2wGLETKBW3PvgPWqT'
      )
    ).toBe('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')
    expect(resolveSpotifyUrl('Spotify:Track:4cOdK2wGLETKBW3PvgPWqT')).toBe(
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'
    )
    expect(resolveSpotifyUrl('https://spotify.link/abc123')).toBe(
      'https://spotify.link/abc123'
    )
    expect(resolveSpotifyUrl('https://spotify.link/')).toBeNull()
  })
})

describe('resolver allows', () => {
  it('reads every YouTube id path, including a capitalized one', () => {
    expect(
      resolveYouTubeVideoUrl('https://www.youtube.com/v/dQw4w9WgXcQ')
    ).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(
      resolveYouTubeVideoUrl('https://www.youtube.com/Shorts/dQw4w9WgXcQ')
    ).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(
      resolveYouTubeVideoUrl('https://www.youtube.com/Watch?v=dQw4w9WgXcQ')
    ).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  })

  it.each([
    'p',
    'reel',
    'reels',
    'tv',
    'stories',
    'explore',
    'accounts',
    'direct',
    'share'
  ])('rejects Instagram reserved path %s', path => {
    expect(
      resolveInstagramProfileUrl(`https://www.instagram.com/${path}/`)
    ).toBeNull()
    expect(resolveInstagramProfileUrl(path)).toBeNull()
  })

  it('rejects posts, and hosts that only contain the Instagram name, as profiles', () => {
    expect(
      resolveInstagramProfileUrl(
        'https://www.instagram.com/nasa/p/DcOX3hWFiey/'
      )
    ).toBeNull()
    expect(resolveInstagramProfileUrl('notinstagram.com')).toBeNull()
    expect(resolveInstagramProfileUrl('@my.instagram.com')).toBe(
      'https://www.instagram.com/my.instagram.com/'
    )
    expect(resolveInstagramProfileUrl('instagram.com.example')).toBeNull()
    expect(resolveInstagramProfileUrl('instagram.com_')).toBe(
      'https://www.instagram.com/instagram.com_/'
    )
    expect(resolveGitHubRepoUrl('octocat/github.com')).toBe(
      'https://github.com/octocat/github.com'
    )
    expect(
      resolveInstagramPostUrl('https://www.instagram.com/TV/DcOX3hWFiey')
    ).toBe('https://www.instagram.com/p/DcOX3hWFiey/')
    expect(
      resolveInstagramProfileUrl('https://www.instagram.com/Explore/')
    ).toBeNull()
  })

  it('keeps a TikTok photo on the photo path and plays only videos', () => {
    expect(
      resolveTikTokVideoUrl(
        'https://www.tiktok.com/@scout2015/photo/6718335390845095173'
      )
    ).toBe('https://www.tiktok.com/@scout2015/photo/6718335390845095173')
    expect(
      resolveTikTokVideoUrl(
        'https://www.tiktok.com/@scout2015/Photo/6718335390845095173'
      )
    ).toBe('https://www.tiktok.com/@scout2015/photo/6718335390845095173')
    expect(
      resolveTikTokPlayerUrl(
        'https://www.tiktok.com/@scout2015/photo/6718335390845095173'
      )
    ).toBeNull()
    expect(resolveTikTokVideoUrl('https://vt.tiktok.com/ZMabc123/')).toBe(
      'https://vt.tiktok.com/ZMabc123/'
    )
    expect(resolveTikTokVideoUrl('https://www.tiktok.com/T/ZPNSAspNT/')).toBe(
      'https://www.tiktok.com/T/ZPNSAspNT/'
    )
  })

  it('rejects a host that only contains the TikTok name', () => {
    expect(resolveTikTokProfileUrl('nottiktok.com')).toBeNull()
  })

  it.each([
    'login',
    'login.php',
    'l.php',
    'recover',
    'checkpoint',
    'settings',
    'help',
    'policies'
  ])('rejects Facebook %s', path => {
    expect(resolveFacebookUrl(`https://www.facebook.com/${path}`)).toBeNull()
  })

  it('rejects capitalized Facebook login pages, the mobile redirector, and accepts fb.com', () => {
    expect(resolveFacebookUrl('https://www.facebook.com/Login')).toBeNull()
    expect(resolveFacebookUrl('https://l.facebook.com/Meta')).toBeNull()
    expect(resolveFacebookUrl('https://lm.facebook.com/Meta')).toBeNull()
    expect(resolveFacebookUrl('https://www.fb.com/Meta')).toBe(
      'https://www.fb.com/Meta'
    )
  })

  it.each([
    'com',
    'ca',
    'com.mx',
    'com.br',
    'co.uk',
    'ie',
    'de',
    'fr',
    'es',
    'it',
    'nl',
    'se',
    'pl',
    'com.tr',
    'ae',
    'sa',
    'in',
    'co.jp',
    'sg',
    'com.au',
    'eg',
    'com.be',
    'co.za'
  ])('resolves an amazon.%s product', tld => {
    expect(
      resolveAmazonProductUrl(`https://www.amazon.${tld}/dp/B0CHWRXH8B`)
    ).toBe(`https://www.amazon.${tld}/dp/B0CHWRXH8B`)
  })

  it('reads the legacy Amazon ASIN path and the other short domains', () => {
    expect(
      resolveAmazonProductUrl(
        'https://www.amazon.com/exec/obidos/asin/B0CHWRXH8B'
      )
    ).toBe('https://www.amazon.com/dp/B0CHWRXH8B')
    expect(resolveAmazonProductUrl('https://amzn.eu/d/abc123')).toBe(
      'https://amzn.eu/d/abc123'
    )
    expect(resolveAmazonProductUrl('https://a.co/d/abc123')).toBe(
      'https://a.co/d/abc123'
    )
  })

  it('reads every LinkedIn profile kind and every post urn type', () => {
    expect(
      resolveLinkedInProfileUrl(
        'https://www.linkedin.com/showcase/microsoft-azure'
      )
    ).toBe('https://www.linkedin.com/showcase/microsoft-azure/')
    expect(
      resolveLinkedInProfileUrl('https://www.linkedin.com/IN/williamhgates')
    ).toBe('https://www.linkedin.com/in/williamhgates/')
    expect(
      resolveLinkedInPostEmbedUrl(
        'https://www.linkedin.com/feed/update/urn:li:share:7518773411783921665'
      )
    ).toBe(
      'https://www.linkedin.com/embed/feed/update/urn:li:share:7518773411783921665'
    )
    expect(
      resolveLinkedInPostEmbedUrl(
        'https://www.linkedin.com/posts/a-share-7518773411783921665-x'
      )
    ).toBe(
      'https://www.linkedin.com/embed/feed/update/urn:li:share:7518773411783921665'
    )
    expect(
      resolveLinkedInPostEmbedUrl(
        'https://www.linkedin.com/posts/afdal_kitchen-UGCPost-7495429107460055040-IPyx/'
      )
    ).toBe(
      'https://www.linkedin.com/embed/feed/update/urn:li:ugcPost:7495429107460055040'
    )
    expect(
      resolveLinkedInPostEmbedUrl(
        'https://www.linkedin.com/feed/update/urn:li:Activity:7518773411783921665'
      )
    ).toBe(
      'https://www.linkedin.com/embed/feed/update/urn:li:activity:7518773411783921665'
    )
    expect(
      resolveLinkedInPostEmbedUrl(
        'https://www.linkedin.com/feed/update/urn:li:UGCPost:7495429107460055040'
      )
    ).toBe(
      'https://www.linkedin.com/embed/feed/update/urn:li:ugcPost:7495429107460055040'
    )
  })

  it('reads a capitalized Substack post path', () => {
    expect(
      resolveSubstackPostUrl(
        'https://garymarcus.substack.com/P/is-agi-the-right-goal-for-ai'
      )
    ).toBe('https://garymarcus.substack.com/p/is-agi-the-right-goal-for-ai')
    expect(
      resolveSubstackPostUrl('https://substack.com/@garymarcus/P-160493849')
    ).toBe('https://substack.com/@garymarcus/P-160493849')
  })

  it.each(['show', 'artist'])('resolves a Spotify %s', type => {
    expect(
      resolveSpotifyUrl(
        `https://open.spotify.com/${type}/4cOdK2wGLETKBW3PvgPWqT`
      )
    ).toBe(`https://open.spotify.com/${type}/4cOdK2wGLETKBW3PvgPWqT`)
    expect(resolveSpotifyUrl(`spotify:${type}:4cOdK2wGLETKBW3PvgPWqT`)).toBe(
      `https://open.spotify.com/${type}/4cOdK2wGLETKBW3PvgPWqT`
    )
  })

  it('reads a capitalized Spotify path', () => {
    expect(
      resolveSpotifyUrl('https://open.spotify.com/Show/4cOdK2wGLETKBW3PvgPWqT')
    ).toBe('https://open.spotify.com/show/4cOdK2wGLETKBW3PvgPWqT')
  })

  it('resolves www.github.com', () => {
    expect(
      resolveGitHubRepoUrl('https://www.github.com/microlinkhq/browserless')
    ).toBe('https://github.com/microlinkhq/browserless')
  })

  it.each([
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
  ])('rejects reserved GitHub page %s', name => {
    expect(resolveGitHubProfileUrl(`https://github.com/${name}`)).toBeNull()
    expect(resolveGitHubProfileUrl(name)).toBeNull()
    expect(resolveGitHubRepoUrl(`${name}/browserless`)).toBeNull()
  })

  it('rejects a capitalized GitHub reserved page', () => {
    expect(resolveGitHubProfileUrl('https://github.com/Explore')).toBeNull()
    expect(resolveGitHubRepoUrl('Explore/browserless')).toBeNull()
  })
})
