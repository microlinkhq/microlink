'use strict'

const { gray, white } = require('./style')

const col = (name, desc) => `  ${white(name.padEnd(21))}   ${gray(desc)}`

const cmd = (rest, comment) =>
  `${comment ? `  ${gray(`# ${comment}`)}\n` : ''}  ${white(
    'microlink'
  )} ${gray(rest)}`

const rows = items => items.map(([name, desc]) => col(name, desc)).join('\n')

const CLI = [
  [
    '--api-key',
    'Microlink API key (else `microlink login`, else MICROLINK_API_KEY)'
  ],
  ['--endpoint', 'Microlink API endpoint'],
  ['--header, -H', "Extra request header as 'Name: value' (repeatable)"],
  [
    '--http.header.<name>',
    'HTTP request header (e.g. --http.header.authorization)'
  ],
  ['--trace', 'Print request & response payload (API key masked)'],
  ['--trace-full', 'Same as --trace, including the full API key'],
  ['--help', 'Show this help']
]

const CLI_NO_TRACE = CLI.filter(
  ([name]) => name !== '--trace' && name !== '--trace-full'
)

const DETACH = [
  ['--detach', 'Run in the background and wait for the result'],
  [
    '--detach.webhook <url>',
    'Run in the background and post the result to <url>'
  ]
]

const BROWSER = [
  ['--adblock', 'Block ads and trackers'],
  ['--animations', 'Enable CSS animations'],
  ['--cacheKey', 'Custom cache key'],
  ['--click', 'CSS selector(s) to click before capture'],
  ['--colorScheme', 'Color scheme: no-preference, light, dark'],
  ...DETACH,
  ['--device', "Emulate a device (e.g. 'iPhone 11')"],
  ['--filename', 'Suggested download filename'],
  ['--filter', 'Pick response fields'],
  ['--force', 'Bypass the cache'],
  ['--javascript', 'Enable or disable JavaScript'],
  ['--mediaType', 'Emulate media: screen, print'],
  ['--modules', 'Inject ES module URLs'],
  ['--prerender', 'Prerender: auto, true, false'],
  ['--proxy', 'Proxy URL or country'],
  ['--retry', 'Retry count'],
  ['--scripts', 'Inject script URLs'],
  ['--scroll', 'CSS selector to scroll into view'],
  ['--staleTtl', 'Stale-while-revalidate TTL'],
  ['--styles', 'Inject stylesheet URLs'],
  ['--timeout', 'Request timeout'],
  ['--ttl', 'Cache TTL'],
  ['--viewport', 'Viewport as JSON (width, height, ...)'],
  ['--waitForSelector', 'Wait until a CSS selector matches'],
  ['--waitForTimeout', 'Wait for a duration before continuing'],
  ['--waitUntil', 'auto, load, domcontentloaded, networkidle0, networkidle2']
]

const CONTENT = [
  ['--selector', 'CSS selector to scope the extraction'],
  ['--selectorAll', 'CSS selector(s) matching many nodes'],
  ['--type', 'Cast the extracted value (url, image, ...)']
]

const MARKDOWN = [
  ...CONTENT,
  ['--exclude', 'CSS selector(s), up to 50, to remove before conversion'],
  ['--no-toc', 'Skip the table of contents'],
  ['--no-images', 'Remove images'],
  ['--no-links', 'Keep link text, drop the URLs'],
  ['--chunk', 'Split into { text, tokens, headings } chunks for embeddings'],
  ['--chunk.tokens', 'Most tokens per chunk, 256 to 8192 (default 512)'],
  [
    '--chunk.overlap',
    'Tokens repeated between chunks, 0 to 1024, at most half of tokens (default 64)'
  ]
]

const COLLECTION = [
  ['--selector', 'CSS selector (single node)'],
  ['--selectorAll', 'CSS selector(s) matching many nodes'],
  ['--attr', 'Attribute to read (href, src, ...)'],
  ['--type', 'Cast each value (url, image, email, ...)']
]

const PHONES = [
  ...COLLECTION,
  [
    '--country',
    'Two-letter country to read local numbers (repeatable, up to 5)'
  ]
]

const COMMANDS = {
  help: {
    usage: 'help [command]',
    desc: 'Show this help',
    flags: [],
    cli: [],
    examples: [
      ['help', 'show this help'],
      ['help screenshot', 'show screenshot help']
    ]
  },
  buy: {
    usage: 'buy',
    desc: 'Buy a Microlink API key',
    flags: [['--plan', 'Plan id from the catalog']],
    cli: [],
    examples: [
      ['buy', 'sign in on the dashboard, pick a plan, pay'],
      ['buy --plan pro', 'buy a specific plan']
    ]
  },
  login: {
    usage: 'login',
    desc: 'Save an API key from your Microlink account',
    flags: [],
    cli: [],
    examples: [['login', 'open the dashboard and save an API key']]
  },
  logout: {
    usage: 'logout',
    desc: 'Remove the saved API key from this machine',
    flags: [],
    cli: [],
    examples: [['logout', 'forget the saved API key']]
  },
  setup: {
    usage: 'setup',
    desc: 'Install the Microlink skill and the remote MCP server for detected coding agents',
    flags: [],
    cli: [],
    examples: [
      [
        'setup',
        'detect coding agents, install the skill and add the MCP server'
      ]
    ]
  }
}

const content = (name, desc) => ({
  usage: `${name} <url> [options]`,
  desc,
  flags: CONTENT,
  browser: true,
  examples: [[`${name} https://example.com`, desc]]
})

const collection = (name, desc) => ({
  usage: `${name} <url> [options]`,
  desc,
  flags: COLLECTION,
  browser: true,
  examples: [[`${name} https://example.com`, desc]]
})

const PRODUCTS = {
  metadata: {
    usage: ['metadata <url> [options]', '<url> [options]'],
    desc: 'Unified metadata (title, description, image, ...); default',
    flags: [
      ['--palette', 'Also extract dominant colors from images'],
      ['--brand', 'Also extract the design of the site (see `brand`)'],
      [
        '--network',
        'Also return the background data of the page (see `network`)'
      ],
      ['--meta', 'Include metadata fields, or false to skip']
    ],
    browser: true,
    examples: [
      ['https://example.com', 'unified metadata (default)'],
      [
        'https://example.com --trace',
        'print request & response, API key masked'
      ]
    ]
  },
  logo: {
    usage: 'logo <url> [options]',
    desc: 'Brand logo of the site (--square prefers the square variant)',
    flags: [
      ['--square', 'Prefer the square logo variant'],
      ['--palette', 'Also extract dominant colors']
    ],
    browser: true,
    examples: [['logo https://github.com --square', 'square brand logo']]
  },
  markdown: {
    ...content('markdown', 'Page content as Markdown'),
    flags: MARKDOWN,
    examples: [
      ['markdown https://example.com', 'Page content as Markdown'],
      [
        'markdown https://example.com --exclude=nav,footer --no-toc --no-links',
        'trimmed Markdown for an LLM'
      ],
      [
        'markdown https://example.com --chunk.tokens=1024 --chunk.overlap=128',
        'chunks ready to embed'
      ]
    ]
  },
  html: content('html', 'Page content as HTML'),
  text: content('text', 'Page content as plain text'),
  video: {
    usage: 'video <url> [options]',
    desc: 'Primary video of the page (returns the asset object)',
    flags: [['--meta', 'Include metadata fields, or false to skip']],
    browser: true,
    examples: [['video https://example.com', 'primary video asset']]
  },
  audio: {
    usage: 'audio <url> [options]',
    desc: 'Primary audio of the page (returns the asset object)',
    flags: [['--meta', 'Include metadata fields, or false to skip']],
    browser: true,
    examples: [['audio https://example.com', 'primary audio asset']]
  },
  emails: collection('emails', 'Every email address present on the page'),
  phones: {
    ...collection('phones', 'Every phone number present on the page'),
    flags: PHONES,
    examples: [
      ['phones https://example.com/contact', 'numbers written with + only'],
      [
        'phones https://example.com/contact --country=US --country=ES',
        'also local numbers, the first country that accepts one wins'
      ]
    ]
  },
  links: collection('links', 'Every absolute link URL on the page'),
  images: collection('images', 'Every absolute image URL on the page'),
  videos: collection('videos', 'Every absolute video URL on the page'),
  audios: collection('audios', 'Every absolute audio URL on the page'),
  extract: {
    usage: 'extract <url> --data <json> [options]',
    desc: 'Custom MQL data rules',
    flags: [['--data', 'JSON data rules (e.g. --data \'{"field":{...}}\')']],
    browser: true,
    examples: [
      [
        'extract https://microlink.io --data \'{"image":{"selector":"meta[property=og:image]","attr":"content","type":"image"}}\'',
        'extract og:image via MQL'
      ]
    ]
  },
  screenshot: {
    usage: 'screenshot <url> [options]',
    desc: 'Take a screenshot (returns the asset object)',
    flags: [
      ['--fullPage', 'Capture the full scrollable page'],
      ['--type', 'Image format: png, jpeg, webp'],
      ['--element', 'CSS selector of the element to capture'],
      ['--omitBackground', 'Transparent background (png, webp)'],
      ['--optimizeForSpeed', 'Faster encode, larger file'],
      ['--overlay', 'Browser chrome overlay as JSON'],
      ['--codeScheme', 'Syntax theme for code pages'],
      ['--animated', 'Capture a short video (MP4) instead of a still'],
      ['--palette', 'Also extract dominant colors'],
      ['--quality', 'JPEG or WebP quality (0–100)']
    ],
    browser: true,
    examples: [
      ['screenshot https://example.com --fullPage', 'full-page screenshot']
    ]
  },
  pdf: {
    usage: 'pdf <url> [options]',
    desc: 'Generate a PDF (returns the asset object)',
    flags: [
      ['--format', 'Page format: Letter, Legal, A4, ...'],
      ['--margin', "Margin (e.g. '0.5cm' or JSON)"],
      ['--scale', 'Scale (0.1–2)'],
      ['--landscape', 'Landscape orientation'],
      ['--pageRanges', "Pages to print (e.g. '1-3')"],
      ['--width', 'Page width'],
      ['--height', 'Page height'],
      ['--printBackground', 'Print background graphics'],
      ['--displayHeaderFooter', 'Print the header and footer templates'],
      ['--headerTemplate', 'HTML for the page header'],
      ['--footerTemplate', 'HTML for the page footer'],
      ['--preferCSSPageSize', 'Use the CSS @page size']
    ],
    browser: true,
    examples: [['pdf https://example.com --format A4', 'A4 PDF']]
  },
  brand: {
    usage: 'brand <url> [options]',
    desc: 'Design of the site: logo, colors, typography, layout, components',
    flags: [
      ['--no-logo', 'Skip the icon, wordmark and dark logo'],
      ['--no-colors', 'Skip the color roles, palette and CSS variables'],
      ['--no-typography', 'Skip the fonts and the type scale'],
      ['--no-layout', 'Skip spacing, radius, shadows, breakpoints, motion'],
      ['--no-components', 'Skip buttons, links, inputs, cards and nav']
    ],
    browser: true,
    examples: [
      ['brand https://stripe.com', 'every design group'],
      [
        'brand https://stripe.com --colorScheme=dark --no-components',
        'dark theme, without components'
      ],
      [
        'https://stripe.com --brand --brand.components=false',
        'metadata and the design, without components'
      ]
    ]
  },
  embed: {
    usage: 'embed <url> [options]',
    desc: 'oEmbed-style embeddable iframe ({ html, scripts })',
    flags: [
      ['--maxWidth', 'Maximum iframe width'],
      ['--maxHeight', 'Maximum iframe height']
    ],
    browser: true,
    examples: [['embed https://example.com', 'embeddable iframe']]
  },
  network: {
    usage: 'network <url> --network <pattern> [options]',
    desc: 'Data the page loads in the background (needs an API key)',
    flags: [
      [
        '--network',
        'Full URL pattern of the xhr and fetch responses, * matches anything (repeatable, up to 10)'
      ]
    ],
    browser: true,
    examples: [
      [
        "network https://quotes.toscrape.com/scroll --network='https://quotes.toscrape.com/api/quotes*'",
        "clean JSON from the site's own API"
      ],
      [
        "network https://example.com --network='https://example.com/api/products/*' --network='https://example.com/api/stock/*'",
        'several patterns, one request'
      ]
    ]
  },
  sitemap: {
    usage: 'sitemap <url> [options]',
    desc: 'Every page of a site, from its sitemaps or its links',
    flags: [
      ['--include', 'Only these paths, * matches anything (repeatable)'],
      ['--exclude', 'Not these paths, wins over --include (repeatable)'],
      ['--subdomains', 'Also the pages of the subdomains'],
      ['--limit', 'Most pages in total (default: all of them)'],
      ...DETACH,
      ['--force', 'Bypass the cache'],
      ['--timeout', 'Request timeout'],
      ['--ttl', 'Cache TTL']
    ],
    examples: [
      ['sitemap https://example.com', 'every page of the site'],
      [
        "sitemap https://example.com --include='/blog/*' --limit=100",
        'at most 100 pages under /blog/'
      ]
    ]
  },
  crawl: {
    usage: 'crawl <url> --limit <pages> [options]',
    desc: 'The same request on every page of a site',
    flags: [
      ['--limit', 'Most pages to request, 1 to 10000 (required)'],
      ['--depth', 'Follow the links of the pages, 1 to 5 levels'],
      ['--include', 'Only these paths, * matches anything (repeatable)'],
      ['--exclude', 'Not these paths, wins over --include (repeatable)'],
      ['--no-start', 'Only read a crawl that exists, never pay for one'],
      ['--pageSize', 'Most pages in each answer, 1 to 10000'],
      ['--data', 'What to extract from each page, as JSON rules'],
      ['--detach.webhook <url>', 'Post the pages to <url> and do not wait']
    ],
    note: 'Any other flag goes to each page. Stopping the command does not stop the crawl: run the same command again to go on waiting or to read the pages. They are kept for the `--ttl` of the run that started it, counted from its end, or 24 hours without one, and never past 30 days and 1 hour after its start.',
    examples: [
      ['crawl https://example.com --limit=100', 'metadata of up to 100 pages'],
      [
        'crawl https://example.com --limit=50 --depth=2',
        'also the pages found by following links'
      ],
      [
        'crawl https://example.com --limit=100 --include=\'/blog/*\' --meta=false --data=\'{"markdown":{"attr":"markdown"}}\'',
        'every blog post as Markdown'
      ]
    ]
  },
  technologies: {
    usage: 'technologies <url> [options]',
    desc: 'Detect the tech stack behind the site',
    flags: [],
    browser: true,
    examples: [['technologies https://example.com', 'detect the tech stack']]
  },
  lighthouse: {
    usage: 'lighthouse <url> [options]',
    desc: 'Run a Lighthouse report',
    flags: [
      ['--onlyCategories', 'Limit to these categories'],
      ['--onlyAudits', 'Limit to these audits'],
      ['--skipAudits', 'Skip these audits'],
      ['--output', 'Report format: json, html, csv']
    ],
    browser: true,
    examples: [['lighthouse https://example.com', 'run a Lighthouse report']]
  },
  search: {
    usage: 'search <query> [options]',
    desc: 'Google as structured data (query instead of url)',
    flags: [
      [
        '--type',
        'news, images, videos, places, maps, shopping, scholar, patents, autocomplete'
      ],
      ['--limit', 'Maximum number of results'],
      ['--page', 'Results page (1 default)'],
      ['--html', 'Fetch HTML for the results page and each result'],
      ['--markdown', 'Fetch Markdown for the results page and each result'],
      ['--location', 'Country or locale (e.g. es)'],
      ['--period', 'Recency: hour, day, week, month, year'],
      ['--from', 'First day, e.g. 2026-11-01 (search, news, videos, images)'],
      ['--to', 'Last day, e.g. 2026-11-30 (search, news, videos, images)'],
      ['--include', 'Only this domain, repeatable (search, videos, images)'],
      ['--exclude', 'Not this domain, repeatable (search, videos, images)'],
      ...DETACH,
      ['--timeout', 'Request timeout']
    ],
    cli: CLI_NO_TRACE,
    examples: [
      [
        'search "best coffee" --limit 10 --location es',
        'Google results in Spain, limit 10'
      ],
      [
        'search "open source llm" --type news --period week',
        'news results from the past week'
      ],
      [
        'search "web scraping" --from 2026-11-01 --to 2026-11-30',
        'results from November 2026'
      ],
      [
        'search "web scraping" --include github.com --include dev.to',
        'results from two sites'
      ],
      [
        'search "the matrix" --markdown',
        'include Markdown for the SERP and each result'
      ],
      ['search "the matrix" --page 2', 'second page of results']
    ]
  },
  function: {
    usage: 'function <url> --file <path> [options]',
    desc: 'Run code remotely with browser access',
    flags: [['--file', 'Path to the code file']],
    browser: true,
    cli: CLI_NO_TRACE,
    note: 'Extra flags are injected as variables in the function scope.',
    examples: [
      [
        'function https://example.com --file ./fn.js',
        'run ./fn.js with browser access'
      ]
    ]
  }
}

const productList = Object.entries(PRODUCTS)
  .map(([name, product]) => col(name, product.desc))
  .join('\n')

const commandList = Object.entries(COMMANDS)
  .map(([name, command]) => col(name, command.desc))
  .join('\n')

const global = `Usage
${cmd('<url> [options]')}
${cmd('<product> <url|query> [options]')}
${cmd('<product> docs')}
${cmd('help')}
${cmd('buy')}
${cmd('login')}
${cmd('logout')}
${cmd('setup')}

Commands
${commandList}

Products
${productList}

Options
${rows(CLI)}

Examples
${cmd('buy', 'buy an API key')}
${cmd('login', 'save an API key from your account')}
${cmd(
  'setup',
  'install the skill and the MCP server for detected coding agents'
)}
${cmd('markdown docs', 'print the markdown docs page')}
${cmd('https://example.com', 'unified metadata (default)')}
${cmd(
  'https://example.com --trace',
  'print request & response, API key masked'
)}
${cmd(
  'https://example.com --trace-full',
  'same as --trace, including the full API key'
)}
${cmd('markdown https://example.com', 'page content as Markdown')}
${cmd('screenshot https://example.com --fullPage', 'full-page screenshot')}
${cmd('logo https://github.com --square', 'square brand logo')}
${cmd(
  'brand https://stripe.com',
  'logo, colors, typography, layout, components'
)}
${cmd('links https://example.com', 'every absolute link on the page')}
${cmd(
  'search "best coffee" --limit 10 --location es',
  'Google results in Spain, limit 10'
)}
${cmd(
  'search "open source llm" --type news --period week',
  'news results from the past week'
)}
${cmd(
  'extract https://microlink.io --data \'{"image":{"selector":"meta[property=og:image]","attr":"content","type":"image"}}\'',
  'extract og:image via MQL'
)}
${cmd(
  'function https://example.com --file ./fn.js',
  'run ./fn.js with browser access'
)}
`

const render = (name, product) => {
  const usageLines = [].concat(product.usage)
  const examples = [...(product.examples ?? [])]
  if (PRODUCTS[name]) {
    usageLines.push(`${name} docs`)
    examples.push([`${name} docs`, 'print the docs page'])
  }
  const usage = usageLines.map(line => cmd(line)).join('\n')
  const cli = product.cli ?? CLI
  const options = [...product.flags, ...cli]
  const parts = ['Usage', usage, '', gray(product.desc)]
  if (options.length > 0) parts.push('', 'Options', rows(options))
  if (product.browser) parts.push('', 'Browser', rows(BROWSER))
  if (product.note) parts.push('', gray(product.note))
  if (examples.length > 0) {
    parts.push(
      '',
      'Examples',
      ...examples.map(([rest, comment]) => cmd(rest, comment))
    )
  }
  return parts.join('\n') + '\n'
}

module.exports = command => {
  if (COMMANDS[command]) return render(command, COMMANDS[command])
  return PRODUCTS[command] ? render(command, PRODUCTS[command]) : global
}
