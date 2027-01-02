# Microlink MCP

<div align="center">
  <img src="https://github.com/microlinkhq/cdn/raw/master/dist/logo/banner.png#gh-light-mode-only" alt="microlink logo">
  <img src="https://github.com/microlinkhq/cdn/raw/master/dist/logo/banner-dark.png#gh-dark-mode-only" alt="microlink logo">
</div>

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server that exposes [Microlink API](https://microlink.io) capabilities to AI assistants. Connect to the hosted server at `https://mcp.microlink.io` with nothing to install, or run it on your computer over stdio with `npx -y @microlink/mcp`. Both work with Claude, VS Code, Cursor, and other MCP clients.

It turns natural-language requests into Microlink calls: take screenshots, generate PDFs, extract metadata or readable text, detect video/audio sources, run Lighthouse audits, and scrape custom fields with CSS selectors, all without leaving the assistant.

See the [MCP integration page](https://microlink.io/integrations/mcp) for a guided walkthrough, or the [`@microlink/mcp`](https://www.npmjs.com/package/@microlink/mcp) npm package.

## Table of contents

- [Connect by URL](#connect-by-url)
- [Install](#install)
- [MCP client configuration](#mcp-client-configuration)
- [Usage](#usage)
- [Tools](#tools)
- [Authentication](#authentication)
- [Usage data](#usage-data)
- [Host the server](#host-the-server)
- [Development](#development)
- [License](#license)

## Connect by URL

Add this URL to any client that supports remote MCP servers over Streamable HTTP with OAuth:

```
https://mcp.microlink.io
```

Sign in to your Microlink account when the client asks. There is nothing to install and no API key to copy, and calls use your account's plan. The [integrations page](https://microlink.io/integrations) has the steps for Claude, ChatGPT, Gemini and other clients.

The hosted server has every product and site tool, plus `microlink_docs`, and none of them takes the `apiKey` argument listed in the tool reference. `microlink_login` and the plan and checkout tools are only in the local server.

## Install

Run the server on your computer for scripts and CI, where nobody can sign in, and for clients that only run local servers. Requires Node.js 24 or newer.

### Use the published package (recommended)

No local installation is required. Run directly with `npx`:

```bash
npx -y @microlink/mcp
```

### Optional: install globally

```bash
npm install -g @microlink/mcp
microlink-mcp
```

During installation, the package prints a console reminder about the free Microlink plan (`5 requests/day` without a key, `5 requests/day` with a free API key) and where to get a paid plan for more at [microlink.io/#pricing](https://microlink.io/#pricing).

## MCP client configuration

### Claude Desktop

Open the config from Claude Desktop with **Settings → Developer → Edit Config**, or edit the file directly:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "microlink": {
      "command": "npx",
      "args": ["-y", "@microlink/mcp"]
    }
  }
}
```

On Windows, if the server does not start, launch `npx` through `cmd`: set `"command": "cmd"` and `"args": ["/c", "npx", "-y", "@microlink/mcp"]`.

Quit Claude Desktop completely and open it again. It reads the config only at startup.

### VS Code

Add the published package to `.vscode/mcp.json`:

```json
{
  "servers": {
    "microlink": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@microlink/mcp"]
    }
  }
}
```

For a local repository checkout, replace the server command with:

```json
{
  "type": "stdio",
  "command": "node",
  "args": ["/absolute/path/to/mcp/src/index.js"]
}
```

### Cursor

Add to your Cursor MCP settings (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "microlink": {
      "command": "npx",
      "args": ["-y", "@microlink/mcp"]
    }
  }
}
```

No API key goes in the client config. Ask the assistant to sign in to Microlink: it calls `microlink_login`, you approve in the dashboard, and the key is saved for every later call (see [Authentication](#authentication)).

## Usage

Once the server is configured, talk to your assistant in plain language. It picks the right tool and parameters for you:

- *"Take a full-page screenshot of https://example.com in dark mode."* → `microlink_screenshot`
- *"Generate a Letter-size PDF of https://example.com."* → `microlink_pdf`
- *"Get the title, description, and image for https://example.com."* → `microlink_metadata`
- *"Convert https://news.ycombinator.com to Markdown."* → `microlink_markdown`
- *"Get the emails, links and images of this contact page."* → `microlink_extract` with `emails`, `links` and `images`
- *"Which phone numbers are on https://web.mit.edu/contact/?"* → `microlink_extract` with `phones`
- *"Get the JSON that https://quotes.toscrape.com/scroll loads from its own API."* → `microlink_extract` with `network`
- *"What is https://vercel.com built with?"* → `microlink_extract` with `insights`
- *"Run a Lighthouse performance audit on https://example.com."* → `microlink_lighthouse`
- *"Get the colors, fonts and button styles of https://stripe.com."* → `microlink_brand`
- *"Scrape every article title from this page using the `.title` selector."* → `microlink_extract` with `data`
- *"How much does this cost, and is it in stock?"* → `microlink_extract` with `product`
- *"What do the last tweets of @vercel say?"* → `microlink_x` with `action: tweets`
- *"Summarize this YouTube video."* → `microlink_youtube` with `action: transcript`
- *"Which pages of https://example.com have no meta description?"* → `microlink_seo` with `action: audit`
- *"List the blog posts of https://example.com."* → `microlink_sitemap` with `include`
- *"Which posts of https://example.com/blog mention pricing?"* → `microlink_crawl` with `include` and `markdown`
- *"Read the docs at https://example.com, which has no sitemap"* → `microlink_crawl` with `depth` and `markdown`
- *"What parameters does screenshot take?"* → `microlink_docs`

Tools can also be invoked directly. URL-processing tools take a `url`; onboarding tools use the inputs listed below; `microlink_docs` takes a `product`. Every tool returns `structuredContent` (see [Response shape](#response-shape)):

```json
{
  "name": "microlink_screenshot",
  "arguments": {
    "url": "https://example.com",
    "screenshot": { "fullPage": true, "type": "png" },
    "colorScheme": "dark"
  }
}
```

## Tools

### Capabilities at a glance

URL-processing tools are thin wrappers over a [`microlink.io`](https://github.com/microlinkhq/microlink/tree/master/packages/core) library method — same inputs, same result, one source of truth. Onboarding tools call the dashboard. `microlink_login` and checkout listen on localhost for the same Connect handshake as `microlink login` and `microlink buy`. `microlink_docs` loads canonical product markdown from microlink.io (the same source as `microlink <product> docs`).

- `microlink_login`: sign in at the dashboard and save an API key for this server. Give its `connectUrl` to the human on this machine, then poll with `sessionId` until `ready`. With several keys, `state` is `choose`: pass `key` (a `label` or `maskedKey`). The secret is never returned.
- `microlink_list_plans`: list plans available to a new customer.
- `microlink_create_checkout_session`: start paid Checkout for a `planId`. Give its `connectUrl` to the human on this machine. A free development key is [dashboard Sign up](https://dashboard.microlink.io/signup), not this tool.
- `microlink_get_checkout_session`: poll until `checkoutUrl` appears (give that to the human to pay), then until `ready` or `expired`. For a session this server created (`hs_…`), `ready` saves the new key for this server (`saved: true`); a raw Stripe checkout id can report `ready` but saves nothing. Only `saved: true` confirms the save. On `saved: false` (`reason: "config_write_failed"`) follow `hint` and poll again. A `ready` with no `saved` field means the dashboard has not handed over a usable key yet: poll again, and if it stays that way, run `microlink_login` to fetch the key from the dashboard. The secret is never returned.
- `microlink_docs`: canonical parameter docs for a product. Call this before a product tool whose parameters you do not know well.
- `microlink_metadata`: normalized metadata extraction with include/exclude config.
- `microlink_brand`: the design of a site (logo variants, colors, typography, layout, components) to replicate it.
- `microlink_markdown`: URL to Markdown.
- `microlink_screenshot`: screenshot generation with element/full-page/animated modes and browser controls.
- `microlink_pdf`: PDF generation with page/layout controls.
- `microlink_lighthouse`: Google Lighthouse audit.
- `microlink_search`: Google as structured data (requires an API key).
- `microlink_sitemap`: the pages of a site, 100 at a time, with a `cursor` for the next ones. To check them, use `microlink_seo`.
- `microlink_crawl`: the metadata, Markdown or your own fields of up to 10,000 pages of a site, read in the background.
- `microlink_function`: run a JavaScript function in Microlink's server-side browser sandbox (requires an API key; the free one works).
- `microlink_load_metrics`: how a page loads in a real browser: requests, bytes, TTFB, FCP and load time (requires an API key; the free one works).
- `microlink_seo`, `microlink_x`, `microlink_instagram`, `microlink_youtube`, `microlink_tiktok`, `microlink_facebook`, `microlink_amazon`, `microlink_linkedin`, `microlink_substack`, `microlink_spotify`, `microlink_github`: one tool per site, with an `action`. See [Site tools](#site-tools).
- `microlink_extract`: every field of a page in one request: `emails`, `phones`, `links`, `images`, `videos`, `audios`, `text`, `html`, `logo`, `embed`, `video`, `audio`, technologies (`insights`), metadata (`meta`), product data (`product`), the data the page loads in the background (`network`), a screenshot, a PDF, and your own rules (`data`).
- Cross-cutting request capabilities: device/viewport emulation, click/scroll actions, JS/CSS injection, modules, wait conditions, cache controls (`ttl`, `staleTtl`, `force`), background requests (`detach`, stopped when the client cancels the call), retries/timeouts, media mode, headers/proxy, and endpoint/auth routing.

### Response shape

- URL-processing tools return the library's **direct result** under `structuredContent.data` (and the same value as pretty-printed JSON text). For example `microlink_markdown` → `{ data: "# Title\n..." }`, `microlink_screenshot` → `{ data: { url, type, width, height, size } }`, `microlink_extract` with `emails` → `{ data: { emails: ["hello@example.com"] } }`. Onboarding tools return dashboard login and Checkout payloads under the same envelope. `microlink_docs` returns the product markdown string.
- Every tool also declares an MCP `outputSchema` describing its `structuredContent.data`. URL-processing schemas mirror the TypeScript types shipped by the library (`Asset`, `Metadata`, `FunctionResult`, ...); onboarding schemas mirror the dashboard login and Checkout API; `docs` is a markdown string. Error results are exempt from output validation. Fields that can legitimately be absent are nullable (for example `logo` when no brand logo is detected, or `markdown` when the selector matches nothing).
- Every tool declares a `title` and sets `readOnlyHint`, `destructiveHint` and `openWorldHint` explicitly. Tools are annotated `readOnlyHint: true` when they only read remote state. `microlink_function` executes user-supplied code, `microlink_create_checkout_session` creates remote Checkout state, and `microlink_login` and `microlink_get_checkout_session` save a key on this machine, so they are `readOnlyHint: false`. None of them deletes or overwrites anything, so every tool is `destructiveHint: false`.
- A result whose JSON text is longer than 150,000 characters, the tool result size Claude accepts, is cut to fit. The limit applies to the text the client receives, escaping included. The result is kept in reading order until the limit runs out: every object keeps all its keys, a string keeps its beginning, an array its first items, and whatever comes after the cut point is left as an empty string or array. Error payloads are cut the same way, with `details` last so it is cut first. `structuredContent` then carries `truncated: true` next to `data`, and a second text block gives the full length. If a result can't be cut to fit (its keys alone are over the limit, or it is nested too deep to serialize) or the cut no longer matches the tool's output schema, the tool returns an error with `reason: "result_too_large"`. Narrow the request, for example with `selector`, to get the part you need. When a `microlink_extract` call asks for a page field, `logo`, `embed` or `network`, the fields are cut one by one instead, each with its own flag: see [Page fields](#page-fields).
- On failure the tool sets MCP `isError` and returns `{ error: { message, code?, status?, statusCode?, url?, more?, details? } }`, where `message` carries the specific cause reported by the API. An invalid key (`EAUTH`) includes `reason: "invalid_api_key"` and a `hint` to run `microlink_login`. A function, `network` or a search called without a key (`EFUNCTION`, `ENETWORK`, `EINTEGRATION`) includes `reason: "api_key_required"`. Capability errors that retrying cannot fix (for example `EPROXYNEEDED`, or `EINTEGRATION` with a key) also include machine-readable `reason` (`upgrade_required`), `capability`, an `upgrade` object with the plan and pricing URL, and an agent-facing `hint` with the next step. With `hints: 'remote'`, `reason` is `not_in_plan`, a `pricing` URL replaces the `upgrade` object, and `message` and `details` keep the limit the API states but drop its upgrade prompt ("Upgrade to a PRO plan."). A `403` from the firewall in front of the API (known trigger: `catch (err) {` inside an `evaluate` rule or a `type` function) includes `reason: "firewall_blocked"` and a `hint`, without the HTML block page. A `429` includes `reason: "quota_exceeded"` and a `hint`: the keyless daily quota without an API key, or the quota on your key with one.

Parameters that require a paid plan are labeled `PRO` in their own schema descriptions, mirroring the official Microlink docs.
For compatibility with some MCP clients:
- boolean parameters also accept the strings `"true"` and `"false"` and are normalized before validation.
- parameters that accept objects also accept JSON stringified objects (for example, `screenshot: "{\"overlay\":{\"browser\":\"dark\"}}"`).

### `microlink_docs`

Fetch the canonical parameter documentation for a Microlink product. Returns the same markdown as `microlink <product> docs` (`https://microlink.io/docs/sdk/methods/<product>.md`).

Call this before using a product tool whose parameters you do not know well.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `product` | `string` | Product name *(required)*. One of: `metadata`, `logo`, `markdown`, `html`, `text`, `video`, `audio`, `emails`, `phones`, `links`, `images`, `videos`, `audios`, `extract`, `screenshot`, `pdf`, `brand`, `embed`, `network`, `sitemap`, `crawl`, `technologies`, `lighthouse`, `search`, `function` |

---

### `microlink_extract`

Get every field you need from a page in one request. Set each field to `true`, and add your own with CSS selectors in `data`.

For `screenshot`, `pdf`, and `insights`, use `true` for defaults or an object for options. Empty objects (`{}`) are treated as `true`.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to extract data from *(required)* |
| `apiKey` | `string` | Microlink API key *(optional; see [Authentication](#authentication))* |
| `data` | `object` | Custom CSS-selector extraction rules (see [Data rules](#data-rules)) |
| `emails` | `boolean` | Every email address on the page |
| `phones` | `boolean \| object` | Every phone number, in international format. `{ country: ["US", "ES"] }` also finds local numbers (see [Page fields](#page-fields)) |
| `links` | `boolean` | Every link, as `{ url, text }` (see [Page fields](#page-fields)) |
| `images` | `boolean` | Every image URL |
| `videos` | `boolean` | Every video file URL |
| `audios` | `boolean` | Every audio file URL |
| `text` | `boolean` | The readable text |
| `html` | `boolean` | The HTML of the page |
| `logo` | `boolean \| object` | The logo of the site. `{ square: true }` prefers the icon-shaped one |
| `embed` | `boolean \| object` | The embeddable player or post, as `{ html, scripts }`. Takes `maxWidth` and `maxHeight` |
| `product` | `boolean` | Return the page's product as `product: { name, sku, offers }` (see [Product data](#product-data)) |
| `meta` | `boolean \| object` | Include/exclude normalized metadata fields |
| `iframe` | `boolean \| object` | Include iframe payload options |
| `function` | `string` | Custom Microlink function hook |
| `ping` | `boolean \| object` | Enable ping checks |
| `screenshot` | `boolean \| object` | Capture a screenshot |
| `pdf` | `boolean \| object` | Generate a PDF |
| `video` | `boolean` | The primary playable video, or `null` |
| `audio` | `boolean` | The primary playable audio, or `null` |
| `network` | `string \| string[]` | The responses the page loads in the background whose URL matches a pattern (see [Background data](#background-data)). Requires an API key; the free one works |
| `insights` | `boolean \| object` | `{ technologies: true, lighthouse: false }` returns the technologies of the site. `true` also runs Lighthouse |
| `palette` | `boolean` | Extract color palette |
| `adblock` | `boolean` | Enable ad blocking |
| `animations` | `boolean` | Enable/disable animations |
| `device` | `string` | Emulate a device (e.g. `"iPhone 12"`) |
| `colorScheme` | `"light" \| "dark" \| "no-preference"` | Preferred color scheme |
| `viewport` | `object` | Custom viewport dimensions |
| `click` | `string \| string[]` | CSS selector(s) to click before capture |
| `scroll` | `string` | CSS selector to scroll to |
| `javascript` | `boolean` | Toggle JavaScript execution |
| `modules` | `string \| string[]` | Browser module(s) to inject |
| `scripts` | `string \| string[]` | JavaScript to inject |
| `styles` | `string \| string[]` | CSS to inject |
| `mediaType` | `"screen" \| "print"` | CSS media mode |
| `prerender` | `"auto" \| boolean` | Prerender strategy |
| `proxy` | `string \| object` | Forces a specific exit: a country (`{ location: 'es' }`) or your own proxy. Leave it unset otherwise: Microlink detects antibot protection and picks a proxy on its own *(PRO)* |
| `retry` | `number` | Retry count |
| `ttl` | `string \| number` | Cache TTL |
| `cacheKey` | `string` | Custom cache key for the request *(PRO)* |
| `staleTtl` | `string \| number \| boolean` | Stale cache TTL policy *(PRO)* |
| `force` | `boolean` | Bypass cache |
| `detach` | `boolean` | Run in the background (up to 5 minutes) and wait for the result; only the first try and the one that gets the result count as requests |
| `timeout` | `string \| number` | Request timeout |
| `headers` | `object` | Custom HTTP headers *(PRO)* |
| `filename` | `string` | Preferred output filename *(PRO)* |
| `filter` | `string` | Response filter |
| `waitForSelector` | `string` | Wait for element before capture |
| `waitForTimeout` | `string \| number` | Wait an additional timeout before capture |
| `waitUntil` | `string \| string[]` | Navigation event(s): `auto`, `load`, `domcontentloaded`, `networkidle0`, `networkidle2` |

#### Page fields

```json
{
  "name": "microlink_extract",
  "arguments": {
    "url": "https://example.com/contact",
    "emails": true,
    "links": true,
    "images": true
  }
}
```

```json
{
  "emails": ["hello@example.com"],
  "links": [{ "url": "https://example.com/about", "text": "About" }],
  "images": ["https://example.com/team.jpg"]
}
```

This is one request, however many fields it asks for.

- `emails`, `phones`, `links`, `images`, `videos` and `audios` are `[]` when the page has none. The other fields are `null`.
- `phones` finds the numbers written with `+`, in `tel:` links and in the text of the page. To also find local numbers, such as `617-253-1000`, set `country` to a two-letter code or to a list of up to 5, in order of preference: `"phones": { "country": ["US", "ES"] }`.
- `links` has each absolute URL once, in page order, as the page writes it: redirects are not followed and dead links are not left out. `text` is `null` for a link with no text, such as an icon.
- `images`, `videos` and `audios` are checked first: a redirect gives its final URL, and a file that does not answer is left out.
- When a call asks for a page field, `logo`, `embed` or `network` and the answer is over the size limit, the longest fields are cut and share the space the short ones leave. Each cut one comes with its flag, such as `textTruncated` or `linksTruncated`, which replaces a `data` rule with that name. A field that cannot be cut, such as a large audit report, is `null` with its flag. A call without those options is cut as a whole, as [Response shape](#response-shape) says.
- An option that returns a field takes the place of a `data` rule with the same name. With `embed`, a rule cannot be named `iframe`.
- A `data` rule named like a metadata field, such as `title`, takes the place of that field. Next to `logo` or `meta`, a rule that matches nothing gives the metadata of the page instead of `null`.

#### Background data

Many pages arrive almost empty and load their content from the API of the site. `network` returns those answers, usually clean JSON, so there are no selectors to write:

```json
{
  "name": "microlink_extract",
  "arguments": {
    "url": "https://quotes.toscrape.com/scroll",
    "network": "https://quotes.toscrape.com/api/*"
  }
}
```

```json
{
  "url": "https://quotes.toscrape.com/scroll",
  "network": [
    {
      "url": "https://quotes.toscrape.com/api/quotes?page=1",
      "status": 200,
      "headers": { "content-type": "application/json" },
      "body": { "has_next": true, "page": 1, "quotes": [{ "author": { "name": "Albert Einstein" } }] }
    }
  ]
}
```

- A pattern is a full URL where `*` matches any text. Send one, or a list of up to 10, which is still one request. `https://*` lists the responses of the page, to find the URL of the data.
- `network` is `[]` when nothing matches. It has up to 100 responses, in the order they arrive, and up to 20 of them have a body. A `body` that is missing for that or any other reason is `null`, and `error` says why.
- When the answer is over the size limit, the bodies share the space with the other fields. Each cut one has `bodyTruncated: true` next to it, and one that cannot be cut is `null` with that flag. The list of responses keeps at least half of the space: `networkTruncated: true` says that the last ones were left out.
- `network` and `function` do not go in the same call: the function would get the patterns, and no response would come back.
- `headers` are the ones the site sent, and can hold cookies and tokens: do not publish them.
- It needs an API key, and the free one works. Without one, the call fails with `ENETWORK` and `reason: "api_key_required"`.

#### Coming from version 2

Version 3 removed the 12 tools that returned one field each. `microlink_extract` returns the same data, except for `links`:

| Removed tool | Option of `microlink_extract` |
|---|---|
| `microlink_emails` | `"emails": true` |
| `microlink_links` | `"links": true`, now with the text of each link, and with the links that redirect or do not answer |
| `microlink_images` | `"images": true` |
| `microlink_videos` | `"videos": true` |
| `microlink_audios` | `"audios": true` |
| `microlink_text` | `"text": true` |
| `microlink_html` | `"html": true` |
| `microlink_video` | `"video": true` |
| `microlink_audio` | `"audio": true` |
| `microlink_embed` | `"embed": true`, or `"embed": { "maxWidth": 350 }` |
| `microlink_technologies` | `"insights": { "technologies": true, "lighthouse": false }` |
| `microlink_logo` | `"logo": true`, or `"logo": { "square": true }` |

A server that names one of these tools in the `exclude` option of `createMicrolinkServer` has to take the name out: an unknown name throws.

Two things work in another way:

- `selector`, `selectorAll`, `attr` and `type` of the removed tools are now a `data` rule: `"links": { "selectorAll": "nav a", "attr": "href", "type": "url" }` reads only the links of the menu.
- The `embed` option of `microlink_extract` no longer takes text: that form returned nothing.

#### Data rules

Each key of `data` is a field of the result, and its value is a rule, or a list of rules where the first one that yields a value wins. A rule takes:

- `selector` or `selectorAll`: a CSS selector for the first match or for every match. A list of selectors is a fallback.
- `attr`: what to read from the match, an HTML attribute or `text`, `html`, `outerHTML`, `markdown` or `val`. A list is a fallback: the first attribute with a value wins. An object nests rules under each match.
- `type`: how to parse the value, such as `url`, `number`, `date` or `image`. A list is the type and its option, such as `["number", ","]`, or `["enum", ["S", "M", "L"]]`, which returns the value only when it is one of those texts, and `null` otherwise. Read it with `"attr": "text"`: without `attr`, the value is the HTML of the match. `["image", { "dedupe": true }]` returns a list of image URLs and, when the page repeats an image in several sizes, keeps only the largest. It needs an API key (the free one works), `selectorAll`, and an `attr` that reads the URL, such as `"attr": "src"`. For anything else, write your own function as text, such as `"value => Number(value.slice(1))"`: an arrow or a function expression, `async` or not, that gets the text of the value and returns the final one, or `null` to reject it. It runs once per value, needs an API key (the free one works), and is refused next to `evaluate`, on Markdown and on a rule with nested rules: set it on each nested rule. When it fails, the field is `null`, a list leaves out the values that failed, and `warnings`, next to `data`, says why. Write `catch {` with no binding in it: the API firewall blocks `catch (err) {`.
- `evaluate`: JavaScript that runs on the page instead of a selector.

Nested rules turn a list of items into a list of objects in one request:

```json
{
  "name": "microlink_extract",
  "arguments": {
    "url": "https://news.ycombinator.com",
    "data": {
      "stories": {
        "selectorAll": ".athing",
        "attr": {
          "title": { "selector": ".titleline > a", "attr": "text" },
          "href": { "selector": ".titleline > a", "attr": "href", "type": "url" }
        }
      }
    }
  }
}
```

```json
{
  "stories": [
    { "title": "Show HN: …", "href": "https://example.com/post" }
  ]
}
```

A rule that nests rules needs `selector` or `selectorAll`, and so does each nested rule, there with one selector instead of a list. A nested rule takes only `attr` and `type` besides, and is one rule, not a list of them. Its name cannot be a number or contain a dot. Its `attr` can nest rules again, but cannot read `markdown`.

#### Product data

`product: true` reads the product JSON-LD of the page and returns its name, SKU and offers (price, currency, stock):

```json
{
  "name": "microlink_extract",
  "arguments": {
    "url": "https://www.deathwishcoffee.com/products/death-wish-coffee",
    "product": true
  }
}
```

The result is under `data.product`, next to the fields of any `data` rules on the same call:

- The URL names a variant (by its path or a query parameter such as `?variant=ID`): that variant. Tracking parameters are ignored.
- The URL names no variant, and several share the page: the group's name and SKU, with the offers of every variant. Each offer carries `itemOffered: { name, sku }`, so a price is never shown without saying whose it is.
- The URL names a variant no offer lists, or the page has no product JSON-LD: `null`. Use a `data` rule with a selector for the price element instead.

`price` is the one the site publishes in its JSON-LD, which some shops give without VAT. Each offer therefore says how it compares with the page:

- `shownOnPage`: whether that price is visible on the page. `true` is not a guarantee: the same amount can belong to something else.
- `priceWithVat`: the price shoppers see. Present when `price` is not visible, the product has one offer, and exactly one visible price in that currency equals it plus a VAT rate. The currency has to match. That match is not a guarantee: another number in the same currency can still be the one it picks.

With `shownOnPage: false` and no `priceWithVat`, read the price element with a `data` rule.

Seller, shipping and return-policy details are left out of each offer; read them with a `data` rule. It understands `@graph`, `hasVariant`, `isVariantOf`, and offers or variants referenced by `@id`. It takes the place of a `data` rule named `product`.

---

### `microlink_screenshot`

Capture a screenshot of any public URL and return the screenshot asset object (`url`, `type`, `width`, `height`, `size`).
Set `screenshot` to `true` for defaults, or pass `screenshot: { ... }` for options. `screenshot: {}` is treated as `true`.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to screenshot *(required)* |
| `screenshot` | `boolean \| object` | Enable screenshot with defaults (`true`) or provide screenshot options (`{...}`); `{}` behaves as `true` |
| `screenshot.fullPage` | `boolean` | Capture the full scrollable page |
| `screenshot.element` | `string` | CSS selector to capture a specific element |
| `screenshot.type` | `"jpeg" \| "png" \| "webp"` | Output format (default: `"png"`) |
| `screenshot.omitBackground` | `boolean` | Transparent background |
| `screenshot.overlay` | `object` | Browser chrome overlay (`browser`: `"light"\|"dark"`, `background`: CSS color) |
| `screenshot.codeScheme` | `string` | Syntax-highlight theme for code pages (e.g. `"dracula"`) |
| `colorScheme` | `"light" \| "dark" \| "no-preference"` | Preferred color scheme |
| `device` | `string` | Device emulation |
| `viewport` | `object` | Custom viewport |
| `click` | `string \| string[]` | Click before capture |
| `scroll` | `string` | Scroll to element |
| `scripts` | `string \| string[]` | JavaScript to inject before capture |
| `styles` | `string \| string[]` | CSS to inject before capture |
| `modules` | `string \| string[]` | Browser module(s) to inject |
| `proxy` | `string \| object` | Forces a specific exit: a country (`{ location: 'es' }`) or your own proxy. Leave it unset otherwise: Microlink detects antibot protection and picks a proxy on its own *(PRO)* |
| `headers` | `object` | Custom HTTP headers *(PRO)* |
| `force` | `boolean` | Bypass cache |
| `detach` | `boolean` | Run in the background (up to 5 minutes) and wait for the result; only the first try and the one that gets the result count as requests |
| `ttl` | `string \| number` | Cache TTL |
| `cacheKey` | `string` | Custom cache key for the request *(PRO)* |
| `staleTtl` | `string \| number \| boolean` | Stale cache TTL policy *(PRO)* |
| `retry` | `number` | Retry count |
| `timeout` | `string \| number` | Request timeout |
| `prerender` | `"auto" \| boolean` | Prerender strategy |
| `adblock` | `boolean` | Enable ad blocking |
| `animations` | `boolean` | Enable/disable animations |
| `javascript` | `boolean` | Toggle JavaScript execution |
| `mediaType` | `"screen" \| "print"` | CSS media mode |
| `filename` | `string` | Preferred output filename *(PRO)* |
| `filter` | `string` | Response filter |
| `waitForSelector` | `string` | Wait for element |
| `waitForTimeout` | `string \| number` | Wait an additional timeout before capture |
| `waitUntil` | `string \| string[]` | Navigation event(s): `auto`, `load`, `domcontentloaded`, `networkidle0`, `networkidle2` |

---

### `microlink_pdf`

Generate a PDF of any public URL and return the PDF asset object (`url`, `type`, `size`).
Set `pdf` to `true` for defaults, or pass `pdf: { ... }` for options. `pdf: {}` is treated as `true`.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to convert *(required)* |
| `pdf` | `boolean \| object` | Enable PDF with defaults (`true`) or provide PDF options (`{...}`); `{}` behaves as `true` |
| `pdf.format` | `string` | Paper size: `"A4"` (default), `"Letter"`, `"Legal"`, `"Tabloid"`, `"Ledger"`, `"A0"`–`"A6"` |
| `pdf.landscape` | `boolean` | Landscape orientation |
| `pdf.margin` | `string \| object` | Page margins (e.g. `"0.35cm"` or `{top, bottom, left, right}`) |
| `pdf.scale` | `number` | Page scale factor (0.1–2.0) |
| `pdf.pageRanges` | `string` | Page range (e.g. `"1-5"`) |
| `pdf.width` / `pdf.height` | `string` | Custom dimensions (overrides `format`) |
| `pdf.displayHeaderFooter` | `boolean` | Print `headerTemplate` and `footerTemplate` |
| `pdf.headerTemplate` | `string` | HTML for the page header |
| `pdf.footerTemplate` | `string` | HTML for the page footer |
| `pdf.preferCSSPageSize` | `boolean` | Use the CSS `@page` size instead of `format`, `width` and `height` |
| `scripts` | `string \| string[]` | JavaScript to inject before rendering |
| `styles` | `string \| string[]` | CSS to inject before rendering |
| `modules` | `string \| string[]` | Browser module(s) to inject |
| `proxy` | `string \| object` | Forces a specific exit: a country (`{ location: 'es' }`) or your own proxy. Leave it unset otherwise: Microlink detects antibot protection and picks a proxy on its own *(PRO)* |
| `headers` | `object` | Custom HTTP headers *(PRO)* |
| `force` | `boolean` | Bypass cache |
| `detach` | `boolean` | Run in the background (up to 5 minutes) and wait for the result; only the first try and the one that gets the result count as requests |
| `ttl` | `string \| number` | Cache TTL |
| `cacheKey` | `string` | Custom cache key for the request *(PRO)* |
| `staleTtl` | `string \| number \| boolean` | Stale cache TTL policy *(PRO)* |
| `retry` | `number` | Retry count |
| `timeout` | `string \| number` | Request timeout |
| `prerender` | `"auto" \| boolean` | Prerender strategy |
| `adblock` | `boolean` | Enable ad blocking |
| `animations` | `boolean` | Enable/disable animations |
| `javascript` | `boolean` | Toggle JavaScript execution |
| `device` | `string` | Device emulation |
| `viewport` | `object` | Custom viewport |
| `filename` | `string` | Preferred output filename *(PRO)* |
| `filter` | `string` | Response filter |
| `mediaType` | `"screen" \| "print"` | CSS media type |
| `waitForSelector` | `string` | Wait for element |
| `waitForTimeout` | `string \| number` | Wait an additional timeout before rendering |
| `waitUntil` | `string \| string[]` | Navigation event(s): `auto`, `load`, `domcontentloaded`, `networkidle0`, `networkidle2` |

---

### `microlink_lighthouse`

Run a Google Lighthouse audit (performance, accessibility, best-practices, SEO) for any URL. Returns the Lighthouse report.

Mirrors the `microlink.lighthouse(url)` library method.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to analyze *(required)* |
| `apiKey` | `string` | Microlink API key *(optional)* |

---

### `microlink_metadata`

Extract normalized metadata from any public URL. Returns: `title`, `description`, `lang`, `author`, `publisher`, `date`, `url`, `image` (with dimensions and file info), and `logo` (publisher favicon).

Mirrors the `microlink.metadata(url)` library method.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to inspect *(required)* |
| `meta` | `boolean \| object` | `false` to skip all metadata; object to include/exclude specific fields (e.g. `{ logo: true, title: true }`) |

---

### `microlink_brand`

Extract the design of any public URL. Returns `colorScheme` plus five groups: `logo` (`icon`, `wordmark`, `dark`), `colors` (roles, `palette` by usage, CSS `variables`), `typography` (`fonts` and a type `scale`), `layout` (spacing, radius, shadows, `maxWidth`, breakpoints, motion) and `components` (button, link, input, card, nav, with `hover` and `focus`). Returns `null` when the URL is not HTML.

Mirrors the `microlink.brand(url, options)` library method. One request on every plan, the free endpoint included.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to analyze *(required)* |
| `logo` / `colors` / `typography` / `layout` / `components` | `boolean` | `false` skips that group; every group is on by default |
| `colorScheme` | `string` | `dark` reads the dark theme (default `light`) |

---

### `microlink_markdown`

Convert any public URL to Markdown. Returns the page content as a Markdown string, useful for extracting readable content from web pages, articles, and documentation. With `chunk`, it returns a list of `{ text, tokens, headings }` ready to embed instead.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to convert *(required)* |
| `selector` | `string \| string[]` | CSS selector to scope the content |
| `exclude` | `string \| string[]` | CSS selector(s), up to 50, removed before conversion |
| `toc` | `boolean` | `false` skips the table of contents |
| `images` | `boolean` | `false` removes images |
| `links` | `boolean` | `false` keeps link text and drops the URLs |
| `chunk` | `boolean \| { tokens?, overlap? }` | Split into chunks for embeddings. `true` uses 512 tokens with 64 of overlap; `tokens` from 256 to 8192, `overlap` from 0 to 1024 and at most half of `tokens`. Not with `toc: true` |
| `apiKey` | `string` | Microlink API key *(optional)* |

---

### `microlink_search`

Search Google and get structured results (requires an API key: when none is saved, the error says to run `microlink_login`). Returns `results` (title, url, description, and `date` when Google gives one) plus `knowledgeGraph`, `peopleAlsoAsk`, and `relatedSearches` when Google surfaces them.

Mirrors the `microlink.search(query)` library method. Google search operators (`site:`, `filetype:`, quotes, ...) work as-is.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `query` | `string` | The search query *(required)* |
| `apiKey` | `string` | Microlink API key *(a key is required for this tool; omit it to use the saved one)* |
| `type` | `string` | Vertical: `search` (default), `news`, `images`, `videos`, `places`, `maps`, `shopping`, `scholar`, `patents`, `autocomplete` |
| `limit` | `number` | Max results |
| `location` | `string` | Two-letter country code (e.g. `es`) |
| `period` | `string` | Recency filter: `hour`, `day`, `week`, `month`, `year`. Not with `from` or `to` |
| `from` / `to` | `string` | First and last day of the results, such as `2026-11-01`, both included. Either one works alone. Only for the `search`, `news`, `videos` and `images` types |
| `include` / `exclude` | `string \| string[]` | Only results from these domains, or none from them, such as `github.com`. Up to 10 between the two. Only for the `search`, `videos` and `images` types |
| `html` / `markdown` | `boolean` | Also fetch the results page and every result in that format, one more request each: set `limit`. The results page ignores the filters. A page that fails is `null`, with the error code in `htmlError` or `markdownError`. When the answer is too long the pages are cut first, sharing the space, and each cut one has `htmlTruncated` or `markdownTruncated`; results that do not fit without them are cut like any other |

A search with dates or domains can take longer than a minute. The server sets no time limit, but many clients do: the TypeScript MCP SDK stops waiting after 60 seconds unless you pass a longer `timeout` to `callTool`.

---

### `microlink_function`

Run a JavaScript function against any public URL inside Microlink's server-side browser sandbox. The function receives `{ page, response, ...args }` and its return value comes back in `value` (plus `isFulfilled`, `profiling`, `logging`).

Mirrors the `microlink.function(url, code)` library method. Requires an API key; the free one works ([sign up](https://dashboard.microlink.io/signup)). Without one, the API answers `EFUNCTION`.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | The URL to run against *(required)* |
| `code` | `string` | Function source, e.g. `"async ({ page }) => page.title()"` *(required)* |
| `args` | `object` | Values handed to the function next to `page` and `url`, e.g. `{ "limit": 10 }`. Any JSON value; they count towards the size of the code |
| `apiKey` | `string` | Microlink API key *(a key is required for this tool, and the free one works; omit it to use the saved one)* |

---

### `microlink_load_metrics`

How a page loads in a real browser. Returns `requests`, `transferSize` and `resourcesSize` in bytes, and `ttfb`, `fcp`, `domContentLoaded` and `loadEventEnd` in milliseconds, `null` for a milestone the page never reached. Requires an API key; the free one works. It takes the browser options, such as `device`.

---

### `microlink_sitemap`

List the pages of a site from its sitemaps, or only the links of the page when no sitemap could be read. The listed pages are never opened. Each call is one request, on every plan and without an API key too. It reads at most 500 sitemaps, and a very large site can take 90 seconds: raise the tool timeout of your client if it is lower.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | URL of the site *(required)* |
| `include` | `string \| string[]` | Only the pages with these paths, which start with `/` and where `*` matches anything, such as `/blog/*` |
| `exclude` | `string \| string[]` | Not the pages with these paths. It wins over `include` |
| `subdomains` | `boolean` | Also the pages of the subdomains |
| `limit` | `number` | Pages in this answer, `100` by default, about 3,000 tokens |
| `cursor` | `string` | The `cursor` of the last answer, to read the next pages with the same filters |
| `apiKey` | `string` | Microlink API key *(optional)* |
| `force` | `boolean` | Skip the cache, to repeat a partial call |

```json
{
  "total": 248,
  "source": "sitemap",
  "hint": "There are more pages. To read the next ones, one more request, repeat this call with this `cursor`. If the `total` of a next answer is under 124, half of this one, the site blocked or failed that call: repeat it once with `force`: true, and keep the answer with the higher `total`.",
  "cursor": "eyJhZnRlciI6Imh0dHBzOi8vc2hvcC5jb20vc2hvZXMvdHJhaWwtMSJ9",
  "errors": [
    { "url": "https://shop.com/sitemap-old.xml", "message": "The sitemap answered 404" }
  ],
  "pages": [
    { "url": "https://shop.com/shoes/runner-1", "lastmod": "2026-12-01" },
    { "url": "https://shop.com/shoes/trail-1", "lastmod": null }
  ]
}
```

- `total` counts every page that matches the filters. `cursor` is `null` on the last answer.
- `source` is `"sitemap"`, or `"links"` when no sitemap could be read. With `"links"` the pages are only the links of the page at `url`, so the site can have more, even when `errors` is empty, and `hint` tells the agent to say so. An answer cached before the API had this field does not have it.
- `errors` lists what could not be read: up to 100 entries, with a count of the sitemaps left out. When it is not empty, the list can be incomplete.
- Each error has a `code`. One that ends in `TIMEOUT`, such as `ETIMEOUT`, means that the call was partial and its `cursor` can skip pages. `hint` then says to repeat the call once with `force` before using the `cursor`, and to keep the new answer, unless the site blocked it or it is partial too with a lower `total`.
- When the `total` of a next answer is under half of the highest one so far, the site blocked or failed that call, and the list did not end there. `hint` gives that number, to repeat the call once with `force`.
- `total` can change between calls, because the site can answer each one differently.
- A tool result has room for about 1,000 pages. When more were asked for than fit, `pagesTruncated` is `true`, there is no `cursor`, since it would skip the pages that were cut, and `hint` says which `limit` to repeat the call with.

---

### `microlink_crawl`

Read many pages of a site in the background, with the same request on each one: its metadata, its Markdown, or your own fields. A tool call cannot wait for a crawl, which takes from seconds to 24 hours, so the same call starts it, checks it and reads it:

1. The first call starts the crawl. It answers `status: "pending"` with the progress, and `hint` says when to call again. The tool waits before it answers, as long as the API asks for and 30 seconds at most, so that an agent that cannot wait does not pay for checks that come too soon.
2. The same call with `start: false` answers the progress again, or `status: "ended"` with the first `pages`.
3. The same call with the `cursor` of that answer reads the next pages.

**What it costs:** each call of this tool is one request, whether it starts the crawl, checks it or reads its pages, and each page is one request, except pages served from the edge cache. Without an API key they count towards the free daily quota, which is too small for most crawls. Set the key before the first call: with another key, or none, the same arguments are another crawl. With `depth`, the links of a page cost nothing more, and a page already cached by an ordinary request is read again.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `url` | `string` | URL of the site *(required)* |
| `limit` | `number` | The most pages to read, from `1` to `10000` *(required)* |
| `depth` | `number` | How many levels of links to follow, from `1` to `5`, to pages under the path of `url`. Without it, only the listed pages are read |
| `ttl` | `string \| number` | How long the pages can be read after the crawl ends, such as `7d`, in the call that starts it. `24h` by default. It needs an API key |
| `include` | `string \| string[]` | Only the pages with these paths, which start with `/` and where `*` matches anything, such as `/blog/*` |
| `exclude` | `string \| string[]` | Not the pages with these paths. It wins over `include` |
| `markdown` | `boolean` | Also the content of each page as Markdown |
| `data` | `object` | Your own fields of each page, with the rules of `microlink_extract` |
| `meta` | `boolean \| object` | `false` leaves the metadata out |
| `start` | `boolean` | `false` only checks or reads: it never starts a crawl, so it never pays for one |
| `pageSize` | `number` | Pages in each answer, `10` by default |
| `cursor` | `string` | The `cursor` of the last answer, to read the next pages |
| `apiKey` | `string` | Microlink API key *(optional)* |

```json
{
  "status": "pending",
  "hint": "The crawl goes on in the background: 6 of 12 pages were finished when this call began. Wait 15 seconds more, then repeat this call with `start`: false. …",
  "total": 12,
  "completed": 6,
  "failed": 0
}
```

```json
{
  "status": "ended",
  "total": 1,
  "completed": 1,
  "failed": 0,
  "stopped": null,
  "cursor": null,
  "errors": [],
  "truncated": false,
  "disallowed": 0,
  "endedAt": "2026-12-30T04:46:31.615Z",
  "expiresAt": "2026-12-31T04:46:31.615Z",
  "pages": [
    {
      "url": "https://shop.com/shoes/runner-1",
      "statusCode": 200,
      "data": { "title": "Runner 1" },
      "error": null
    }
  ]
}
```

- A changed argument starts another crawl, which pays for every page again. Only `start`, `pageSize`, `cursor` and `ttl` can change.
- A page that failed has `data: null` and its reason in `error`.
- Without `depth`, when no sitemap could be read, the crawl only reads the links of the `url` you send, and `truncated` is `true`, since the site may have more pages. Set `depth` to `2` or more to follow the links of those pages too.
- With `depth`, the crawl starts from the page at `url`, which `include` and `exclude` do not leave out, and the listed pages, then follows links to pages of the same site, under the path of `url`, that robots.txt allows and that `include` and `exclude` want: `{ "url": "https://example.com", "limit": 50, "depth": 2 }` reads the page, the pages it links to, and the pages those link to, up to 50. The pages of a sitemap count like the page at `url`. A sitemap file as `url` is not a page to read, and sets no path. It ends at `limit`, at `depth`, or when no page adds a link.
- With `depth`, `total` grows while the crawl runs, and is final only when `status` is `"ended"`. `truncated` is `true` when `limit` or a limit of the API left a page or a link out, `errors` names a part that could not be listed, the links of a page were lost, or the crawl stopped before it followed them, and never because of `depth`.
- A site that makes endless addresses that look exactly like its own sections can take most of `limit`. `exclude` leaves them out.
- `stopped` says why a crawl ended early: `"quota"`, `"time"` (24 hours) or `"error"`. `truncated` says that the site has, or may have, pages that are not in the crawl. `hint` tells the agent to say so.
- The pages can be read until `expiresAt`: the `ttl` of the call that started the crawl, counted from its end, or 24 hours without one. Reading them, or a later call with another `ttl`, does not move it, and it is never later than 30 days and 1 hour after the crawl started. Until then the same call gives the same pages, and `endedAt` says how old they are.
- A crawl that used up the quota can expire before the quota resets. A `ttl` in the first call that outlasts the wait avoids that. When it expires, its pages are lost, and the same call without `start: false` starts the crawl again and pays for it. `hint` tells the agent to read with `start: false`, and to ask the user before it starts another.
- When the pages of an answer do not fit in a tool result, `pagesTruncated` is `true`, there is no `cursor`, since it would skip the ones that were cut, and `hint` says which `pageSize` to repeat the call with. A page that does not fit on its own is cut, or comes without its `data` when it cannot be, and `hint` names it.
- When there is no crawl to read, the call fails with `ECRAWLNOTFOUND`, and nothing is paid.

---

### Site tools

One tool per site, a thin wrapper over the [recipes](https://github.com/microlinkhq/microlink/tree/master/packages/core#recipes) of the library.

**Key parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `action` | `string` | What to get, from the table below *(required)* |
| `url` | `string` | The input of that action: a URL, or the handle, id or `owner/repo` it accepts *(required)* |
| `apiKey` | `string` | Microlink API key *(optional)* |
| `force` | `boolean` | Skip the cache |
| `limit` / `cursor` | `number` / `object` | `microlink_seo` `audit` only: pages per call (up to 50, the default), and the `next` of the last answer to read the following ones. The audit is over when `next` is `null`; a sitemap with a `problem` was not read. A site with thousands of sitemaps can give a cursor that does not fit a tool result: the tool then returns `result_too_large` instead of a cut cursor |
| `authToken` | `string` | `microlink_x` `tweets` and `profile` only: the `auth_token` cookie of the user's X session. The model sees it, so pass it only when you accept that. It travels in a header, never in a URL |

| Tool and action | Input | Result |
|---|---|---|
| `microlink_seo` `audit` | site URL | facts of every page in the sitemaps (status, title, description, headings, noindex, canonicals, words), a batch per call |
| `microlink_seo` `page` | page URL | search tags, headings, structured data, social tags and image alt text of one page, with its issues |
| `microlink_seo` `crawlers` | site URL | which search and AI crawlers robots.txt allows (Googlebot, GPTBot, ClaudeBot…) |
| `microlink_seo` `links` | page URL | broken links among up to 500 same-site links of a page |
| `microlink_x` `tweet` | tweet URL or id | text, author, likes, replies, media and quoted tweet |
| `microlink_x` `screenshot` | tweet URL or id | image of the tweet card alone |
| `microlink_x` `tweets` | X handle or profile URL | latest tweets of a profile, pinned first: about 5, or dozens with `authToken`; `unread` lists the ones X did not return in time |
| `microlink_x` `profile` | X handle or profile URL | name, bio, avatar, banner and follower counts |
| `microlink_x` `article` | X article URL, or the tweet that shares it | a long-form article as Markdown |
| `microlink_instagram` `post` | Instagram post or reel URL | caption, author, likes, comments and cover image |
| `microlink_instagram` `embed` | Instagram post or reel URL | official embed HTML |
| `microlink_instagram` `screenshot` | Instagram post or reel URL | image of the post card alone |
| `microlink_instagram` `profile` | Instagram handle or profile URL | name, bio, avatar, follower, following and post counts |
| `microlink_youtube` `transcript` | YouTube video URL or id | what is said in the video, as Markdown |
| `microlink_youtube` `metadata` | YouTube video URL or id | title, channel, description, publish date and thumbnail |
| `microlink_youtube` `video` | YouTube video URL or id | direct video file URL |
| `microlink_youtube` `audio` | YouTube video URL or id | direct audio file URL |
| `microlink_youtube` `embed` | YouTube video URL or id | official player HTML |
| `microlink_tiktok` `metadata` | TikTok video URL | caption, author, date and cover image of a video |
| `microlink_tiktok` `audio` | TikTok video URL | the sound of a video as an audio file URL |
| `microlink_tiktok` `embed` | TikTok video URL | official embed HTML |
| `microlink_tiktok` `screenshot` | TikTok video URL | image of the video in its player; needs the full video URL |
| `microlink_tiktok` `profile` | TikTok handle or profile URL | name, bio and avatar |
| `microlink_facebook` `post` | Facebook post, reel or video URL | text, views, reactions and image of a public post, reel or video |
| `microlink_facebook` `embed` | Facebook post, reel or video URL | official player HTML |
| `microlink_facebook` `screenshot` | Facebook post, reel or video URL | image of a public post, reel or page |
| `microlink_facebook` `page` | Facebook page URL | name, description, followers and avatar of a public page |
| `microlink_amazon` `product` | Amazon product URL or ASIN | title, price, currency, rating, review count and image |
| `microlink_amazon` `screenshot` | Amazon product URL or ASIN | image of the product page |
| `microlink_linkedin` `profile` | LinkedIn profile, company, school or showcase URL | name, headline and avatar of a person, or a company page with followers |
| `microlink_linkedin` `post` | LinkedIn post URL | text, author and image of a public post |
| `microlink_linkedin` `screenshot` | LinkedIn post URL | image of the post card alone |
| `microlink_substack` `article` | Substack post URL, custom domains included | full text of a post as Markdown |
| `microlink_substack` `metadata` | Substack post URL, custom domains included | title, subtitle, author, date and cover image |
| `microlink_substack` `screenshot` | Substack post URL, custom domains included | image of the post |
| `microlink_spotify` `metadata` | Spotify link or URI | title, artist and cover art of a track, album, playlist or episode |
| `microlink_spotify` `audio` | Spotify link or URI | 30 second preview as an MP3 URL |
| `microlink_spotify` `embed` | Spotify link or URI | official player HTML |
| `microlink_github` `repo` | GitHub repository URL or owner/repo | description, owner and social image of a repository |
| `microlink_github` `readme` | GitHub repository URL or owner/repo | README of a repository as Markdown |
| `microlink_github` `profile` | GitHub user or organization | name, bio and avatar of a user or organization |
| `microlink_github` `screenshot` | GitHub repository URL or owner/repo | image of the repository page |

The first page of an `audit` is the site URL itself, with `source: "start"`. It comes again when a sitemap lists it.

Every `microlink_seo` action, and `tweet`, `tweets` and `profile` of `microlink_x`, need a paid plan. On a plan that does not run them the tool fails with `reason: "upgrade_required"`, and without an API key with `reason: "api_key_required"`.

---

## Authentication

This section describes the local server. The [hosted server](#connect-by-url) signs you in with OAuth instead.

API keys come from the [Microlink dashboard](https://dashboard.microlink.io). There are two ways to get one into this server, and neither touches the MCP client config:

- **Sign in.** The assistant calls `microlink_login`, you open the `connectUrl` it gives you and approve. The key is saved to `~/.config/microlink/config.json` (or `$XDG_CONFIG_HOME/microlink/config.json`).
- **Buy a plan.** `microlink_create_checkout_session` and `microlink_get_checkout_session` save the new key to the same file once checkout is `ready`.

That file is shared with the `microlink` CLI when both resolve the same path (the same `XDG_CONFIG_HOME` and home directory), so `microlink login` or `microlink buy` in a terminal also signs the MCP server in, and `microlink logout` removes that saved login (a key from `apiKey`, a request header, or `MICROLINK_API_KEY` still authenticates later calls). If the server runs with another `XDG_CONFIG_HOME`, its saved login lives in that path; delete `microlink/config.json` there to sign it out. The file is read on every call, so a new login applies at once, with no restart. The secret is never returned in a tool result.

Every tool also accepts an optional `apiKey` parameter. The key is resolved from these sources in order of priority:

1. `apiKey` field in the tool input parameters
2. `Authorization: Bearer <key>` header from the MCP request
3. `x-api-key` header from the MCP request
4. The key saved by a dashboard login (`microlink_login`, checkout, `microlink login`)
5. `MICROLINK_API_KEY` environment variable

The saved login ranks above `MICROLINK_API_KEY` on purpose, here and in the `microlink` CLI: an env var in an MCP client config is set once and goes stale, while a login is the newest thing you did. Keep `MICROLINK_API_KEY` for headless setups that cannot open a browser.

When a key is rejected (`EAUTH`), the error tells the assistant to run `microlink_login`, and, only when the rejected key came from an `Authorization` or `x-api-key` header, to remove that header first, since it overrides the saved key.

If an API key is present, requests are sent to `https://pro.microlink.io`; otherwise they go to `https://api.microlink.io` (free endpoint). `microlink_search`, `microlink_function`, `microlink_load_metrics` and the site actions that run a function (all of `microlink_seo`, and `tweet`, `tweets` and `profile` of `microlink_x`) need a key: the free endpoint does not run them.

When the free endpoint returns `429`, this MCP adds a clear hint in the tool error message: free daily quota reached, plus upgrade/API key guidance at [microlink.io/#pricing](https://microlink.io/#pricing) and how to use a key you already have. With an API key, the hint points at the quota on that key instead: wait a second and retry once (too many concurrent requests), and if it fails again, wait for the reset or upgrade. A `429` for too many concurrent requests (`ECONCURRENCY`) only says to wait a second and retry, with or without a key.

## Usage data

Every request a tool sends to the Microlink API carries these HTTP headers, so Microlink can count requests per tool and per MCP client:

| Header | Value | Example |
| --- | --- | --- |
| `user-agent` | This server and its version | `microlink-mcp/2.15.3` |
| `x-microlink-tool` | The tool name without the `microlink_` prefix | `screenshot` |
| `x-microlink-agent` | The `clientInfo.name` your MCP client sent at startup, or the [`agent` option](#host-the-server) when the server sets one: lowercased, every run of other characters turned into `-`, capped at 64 characters, with leading and trailing `-` removed. Left out when nothing remains | `claude-code` |

They add no new data source: there is no telemetry endpoint, and tool arguments and results are not part of these headers. The API does not forward them to the target website. The count is per API request, so a `detach` call that waits for its result counts twice (the first try and the one that gets it). `microlink_docs`, `microlink_login`, `microlink_list_plans` and the checkout tools do not call the Microlink API, so they send nothing.

## Host the server

`createMicrolinkServer(options)` returns the `McpServer` with every tool registered, ready for any transport. Without options it is the stdio server. An unknown option, or a value of the wrong type, throws. A hosted server, where each user signs in and the server picks their Microlink API key, sets these:

| Option | Default | What it does |
| --- | --- | --- |
| `fetch` | `globalThis.fetch` | Sends Microlink API requests, the `microlink_docs` page, and the `microlink_list_plans` dashboard call. `microlink_login` and the checkout tools keep the default request. It receives the final request, with the [usage headers](#usage-data) and any API key, so it can add the user's key or retry with another one. Without a key the tools target the free endpoint, `https://api.microlink.io`, so a `fetch` that adds `x-api-key` must also move the request to `https://pro.microlink.io`; the free endpoint does not use the key. Requests that aren't API requests should pass through unchanged. |
| `exclude` | `[]` | Tool names not to register. An unknown name throws. |
| `apiKeyArgument` | `true`, `false` with `hints: 'remote'` | `false` removes the `apiKey` argument from every tool, and a call that sends one fails validation. It also drops `x-api-key` and `authorization` from the `headers` argument, so the model cannot choose the key that way. `x-api-header-*` headers for the target website still pass. It must match `hints`: `true` with `hints: 'remote'` throws, because the argument's description names `microlink_login`, and `false` with the default local hints throws, because those hints tell the model to pass `apiKey`. |
| `headerApiKey` | `true` | `false` stops reading `Authorization: Bearer` and `x-api-key` from the MCP request as an API key, and the fallbacks to the saved login and `MICROLINK_API_KEY`. The per-call `apiKey` argument stays until `apiKeyArgument` is `false`. Local instructions, tool descriptions, input schemas and error hints then say to pass `apiKey`, and do not say a saved login is used on the next call. Set it when that header carries your own auth, such as an OAuth token, so it never reaches the Microlink API. |
| `agent` | `clientInfo.name` | The client name for `x-microlink-agent`, with the same slug rules. A value that slugs to nothing sends no header. In stateless HTTP, `initialize` and `tools/call` arrive in different requests, so the server never sees `clientInfo`. |
| `hints` | `'local'` | `'remote'` makes error hints and tool descriptions state which limit stopped a call and link the pricing page (https://microlink.io/pricing), never ask the user to upgrade (the API's own upgrade prompt is cut from `message` and `details`), and never point at `microlink_login`, `apiKey` or checkout. It also makes `apiKeyArgument` default to `false` and `REMOTE_INSTRUCTIONS` the default `instructions`. It doesn't remove any tool: the login and checkout tools keep their own descriptions, so a hosted server also lists them in `exclude`, as in the example below. Any other value throws. |
| `instructions` | The stdio instructions | What the server tells the model at `initialize`. `REMOTE_INSTRUCTIONS`, exported by the package, leaves out login and checkout. |

```js
import { createMicrolinkServer } from '@microlink/mcp'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'

export async function POST (request) {
  const server = createMicrolinkServer({
    fetch: (input, init) => fetch(input, init),
    exclude: [
      'microlink_login',
      'microlink_create_checkout_session',
      'microlink_get_checkout_session'
    ],
    apiKeyArgument: false,
    headerApiKey: false,
    agent: 'claude-ai',
    hints: 'remote'
  })
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  })
  await server.connect(transport)
  return transport.handleRequest(request)
}
```

With `headerApiKey: false`, neither a saved login nor `MICROLINK_API_KEY` is read, so a variable set on the host can't charge every user to one key.

## Development

### Publish to the MCP Registry

The server is listed as `io.microlink/mcp`. To use that name, the workflow proves that we control `microlink.io`. This setup is needed once:

1. Create a GitHub environment named `mcp-registry`. Allow only the `master` branch, and don't let administrators bypass the rules. Do this before you add the key.
2. Outside this repository, create an Ed25519 key pair with OpenSSL 3 or later. Follow the [HTTP authentication steps](https://github.com/modelcontextprotocol/registry/blob/v1.8.26/docs/modelcontextprotocol-io/authentication.mdx#http-authentication). Never commit the private key.
3. Add the private key to the environment as the `MCP_PRIVATE_KEY` secret. Use its 64-character hex value, not the PEM file. Don't add it as a repository or organization secret.
4. Serve the public key at `https://microlink.io/.well-known/mcp-registry-auth`. The file must contain `v=MCPv1; k=ed25519; p=<base64 public key>`. The URL must return `200` without a redirect.

Every release publishes itself. When lerna bumps `@microlink/mcp`, the package's `version` script writes the new version into `server.json`, so the `chore(release): publish` commit changes it. That push starts the `mcp-registry` workflow:

1. The `check` job asks the registry whether that version is already listed. If it is, the workflow stops. Otherwise it waits up to 15 minutes for the version to appear on npm with `mcpName` set to `io.microlink/mcp`. It has no access to the private key.
2. The `publish` job runs only when there is a version to publish. It runs in the `mcp-registry` environment, the only place the key is readable. Then it validates `server.json`, logs in and publishes, with no approval step.

Runs share one concurrency group, so only one publishes at a time. A release or manual run that lands while another is running waits its turn, and every waiting run is kept (`queue: max`), so no intermediate version is skipped. GitHub does not guarantee the order of waiting runs, which is fine because the registry orders versions by semver.

To retry a failed run, re-run that workflow. It checks out the commit that failed, so a later release does not take its place. Running the workflow by hand from `master` publishes the version in `server.json` on `master`, or does nothing if the registry already lists that version.

### Update the hosted server

`mcp.microlink.io` runs `createMicrolinkServer` from the `@microlink/mcp` release pinned in `microlinkhq/gateway` (`dashboard/package.json` and its lockfile). The same release push starts the `hosted-mcp` workflow:

1. The `check` job reads `package.json` and `server.json` and fails if their versions or names disagree. It then reads the gateway's `@microlink/mcp` range. When it pins this version or a newer one, the workflow stops. Otherwise it waits up to 15 minutes for the version to appear on npm.
2. The `bump` job checks out the gateway and reads the pin again, so a release that waited on npm does not rewrite a pin that has since moved to this version or a newer one. It then opens a pull request that sets the range to `~<version>` and updates `pnpm-lock.yaml`, from a branch named `chore/microlink-mcp-<version>`. If that branch has ever had a pull request onto `master`, open, merged or closed, it does nothing, even when the branch was deleted. If the branch exists without one, it opens one without another commit. It never closes a pull request: close an older bump by hand once the newer one merges.

A patch release is bumped too, because the gateway lockfile holds the exact version. A release that adds or removes a tool fails the gateway's `mcp-endpoint` route test, which lists every tool the hosted server exposes, so someone decides whether the new tool belongs there before it ships. Both jobs use the `GH_TOKEN` secret, which must be able to read the private gateway, push a branch to it and open a pull request. The bump job also needs the `GIT_EMAIL` and `GIT_USERNAME` secrets for the commit. Running the workflow by hand from `master` checks the version on `master`.

`server.json` lists both ways to connect: the npm package over stdio in `packages`, and the gateway deploy described above in `remotes`.

## License

**microlink** © [Microlink](https://microlink.io), released under the [MIT](https://github.com/microlinkhq/microlink/blob/master/packages/mcp/LICENSE.md) License.<br>
Authored and maintained by [Kiko Beats](https://kikobeats.com) with help from [contributors](https://github.com/microlinkhq/microlink/graphs/contributors).

> [microlink.io](https://microlink.io) · GitHub [microlinkhq](https://github.com/microlinkhq) · X [@microlinkhq](https://x.com/microlinkhq)
