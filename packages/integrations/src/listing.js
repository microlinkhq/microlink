export const LISTING_ONE_LINER =
  'read any page, capture screenshots and PDFs, and turn URLs into structured data.'

export const LISTING_INTRO =
  'Give it any public URL and your agent gets the page in the shape it needs: readable content, a visual capture, structured data or the media behind it.'

export const CAPABILITIES = [
  {
    name: 'Markdown, text and HTML',
    text: 'The page as clean markdown, plain text or rendered HTML.'
  },
  {
    name: 'Metadata',
    text: 'Title, description, author, publisher, date, language, image and logo, unified from Open Graph, Twitter Cards, JSON-LD and the HTML.'
  },
  { name: 'Logo', text: 'The brand logo behind any URL.' },
  {
    name: 'Brand',
    text: 'The design behind a site: logo, colors, typography, layout and components.'
  },
  {
    name: 'Screenshot',
    text: 'The page as a hosted image, viewport or full page.'
  },
  { name: 'PDF', text: 'The page as a hosted PDF.' },
  {
    name: 'Video and audio',
    text: 'The direct playable file behind a page or post.'
  },
  {
    name: 'Links, images, videos, audios and emails',
    text: 'Every one found on the page.'
  },
  {
    name: 'Extract',
    text: "Specific fields pulled out with CSS selectors, or a product's name, SKU, price and stock."
  },
  {
    name: 'Function',
    text: 'Your own JavaScript run against the page in a browser sandbox.'
  },
  {
    name: 'Embed',
    text: 'oEmbed iframe markup for YouTube, X, Spotify, TikTok and hundreds of other providers.'
  },
  { name: 'Technologies', text: 'The tech stack a site runs on.' },
  {
    name: 'Lighthouse',
    text: 'A performance, accessibility and SEO audit.'
  },
  { name: 'Search', text: 'Google results as structured data.' },
  {
    name: 'Popular sites',
    text: 'Posts, profiles, transcripts, products and READMEs from X, Instagram, YouTube, TikTok, Facebook, Amazon, LinkedIn, Substack, Spotify and GitHub, from a link, and often from a handle or an id. Reading tweets and profiles on X needs a paid plan.'
  },
  {
    name: 'SEO',
    text: 'The pages of a site, the crawlers its robots.txt allows, and broken links, checked for issues. Needs a paid plan.'
  },
  {
    name: 'Sitemap',
    text: 'The pages of a site, from its sitemaps, with the date each one changed when the site gives it.'
  },
  {
    name: 'Crawl',
    text: 'Many pages of a site read in the background: the metadata, Markdown or your own fields of each one.'
  },
  {
    name: 'Load metrics',
    text: 'Requests, bytes and load times of a page.'
  }
]

export const DATA_ACCESS = [
  'Calls run on the Microlink account you sign in with, through OAuth.',
  'The connector opens the URLs it is given and can act on the page first: click, scroll, wait for elements, add scripts, or run your own JavaScript, which can type and submit forms. It can only sign in to a site with credentials you send it, for example in cookies, headers or your JavaScript. It does not read your files or conversation history, or change anything in your Microlink account.',
  'Screenshots and PDFs come back as links to files hosted by Microlink.'
]

export const BEFORE_CONNECTING =
  'A Microlink account. A free one works, and paid plans raise the quota.'
