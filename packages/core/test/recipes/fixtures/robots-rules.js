import { html } from '../test-site.js'

const meta = (content, name = 'robots') =>
  html({ head: `<meta name="${name}" content="${content}">` })
const header = value => ({ headers: { 'x-robots-tag': value }, body: html() })

/**
 * Source: Google's robots meta tag documentation. Page Audit and Site Audit
 * both have to give these answers. Rules without commas between them, and
 * headers that may have been joined together, are not documented: "unclear".
 */
export const NOINDEX_CASES = [
  ['spaces before the rule', meta(' noindex'), 'yes'],
  ['mixed case and several rules', meta('Follow, NOINDEX', 'ROBOTS'), 'yes'],
  ['none', meta('none'), 'yes'],
  ['a Googlebot tag', meta('noindex', 'googlebot'), 'yes'],
  ['a Bingbot tag', meta('noindex', 'bingbot'), 'yes'],
  [
    'a tag in the body',
    html({ body: '<h1>x</h1><meta name="robots" content="noindex">' }),
    'yes'
  ],
  [
    'a sixth robots tag',
    html({
      head:
        '<meta name="robots" content="max-snippet:1">'.repeat(6) +
        '<meta name="robots" content="noindex">'
    }),
    'yes'
  ],
  ['a header for everyone', header('max-snippet: 5, noindex'), 'yes'],
  ['a header for one crawler', header('otherbot: noindex'), 'yes'],
  ['rules separated by spaces', meta('noindex nofollow'), 'unclear'],
  [
    'a header that may be two joined together',
    header('otherbot: nofollow, noindex'),
    'unclear'
  ],
  ['a preview limit of none', meta('max-image-preview: none'), 'no'],
  [
    'an expiry date',
    header('unavailable_after: 25 Jun 2030 15:00:00 PST'),
    'no'
  ],
  [
    'a tag inside a template',
    html({
      head: '<template><meta name="robots" content="noindex"></template>'
    }),
    'no'
  ],
  ['a tag for another name', meta('noindex', 'somebot'), 'no'],
  ['no rules', html(), 'no']
]
