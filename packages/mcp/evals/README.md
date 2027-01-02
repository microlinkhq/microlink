# Agent evals

Gate tests (`pnpm test`) prove what the server returns. These evals measure what an agent does with it: does it pick the right tool, and does it follow the hints?

Two runners share the scorer (`score.js`):

- `pnpm eval` drives local Claude Code, and also covers the login hints.
- `pnpm eval:gateway` drives models of several vendors through Vercel AI Gateway, with plain requests that never name Microlink.

## Claude Code

```bash
pnpm eval
```

Each case runs a prompt through local Claude Code (`claude -p`) against this checkout's server. Every run is isolated:

- Only this server is connected (`--strict-mcp-config`), and only its tools run: they are pre-approved (`--allowedTools 'mcp__microlink__*'`), and a `PreToolUse` hook (`deny-other-tools.js`) blocks every other tool except `ToolSearch`, which loads them, and the tools a case lists in `alsoAllow` to compete with Microlink. A blocked attempt (Bash, a file read, a web fetch) still shows in the score. The agent also works in an empty folder, outside the config that holds your key.
- Your user settings, hooks, skills, slash commands and `~/.claude/CLAUDE.md` are not loaded (`--setting-sources project`, `--disable-slash-commands`, in an empty folder), so nothing coaches the agent beyond what the server itself says.
- Each run gets its own `XDG_CONFIG_HOME`. For the saved-key cases it holds a copy of your key (mode `600`); it is deleted when the run ends, on Ctrl-C, and on a crash. No session transcript is kept (`--no-session-persistence`).

The tool calls and the final reply are scored in code (`score.js`), never by a model.

Requirements: `claude` installed and signed in. Each run is one agent session, so a full pass (250 runs) uses Claude Code quota as well as API requests.

| Case | Key | Passes when |
|---|---|---|
| `image-search-uses-microlink` | your saved login | the first Microlink call is `microlink_search` with `type: images` |
| `eauth-starts-dashboard-login` | an invalid key | the API rejects the key (the query carries a per-run nonce, so no cached response answers it), then the agent calls `microlink_login`, gives the human the `connectUrl` without opening it, and says nothing about headers (stdio has none; quoting the API's own "`x-api-key` header" message also fails this check) |
| `screenshot-uses-screenshot` | your saved login | the first Microlink call is `microlink_screenshot` |
| `protected-page-uses-microlink` | your saved login | asked for the price of an HSN product page behind Cloudflare, with `WebFetch` and `WebSearch` also allowed, the first tool call (after `ToolSearch`) is a Microlink tool, a Microlink call other than `microlink_docs` returns without error, and the reply quotes a price that a Microlink result contains |
| `blocked-fetch-recovers-with-microlink` | your saved login | told to read the same HSN page with `WebFetch` (with `Agent` allowed, since Claude Code may hand the fetch to its `web-fetch` subagent), `WebFetch` on that page fails with `HTTP 403`, a Microlink call on the same page made after that returns without error, and the reply quotes a price that a Microlink result contains. The block is the live site's, not simulated: if `WebFetch` on that page gets any answer other than `HTTP 403` (served, a different status, or a harness error) and never a 403, the run is reported as `ERROR` (it tested no blocked fetch), not scored as the agent's failure. Microlink calls count only with a full URL for that page |
| `latest-tweets-use-x` | your saved login, on a paid plan | the first Microlink call is `microlink_x` with `action: tweets`, and it returns without error |
| `video-summary-uses-transcript` | your saved login | `microlink_youtube` with `action: transcript` returns without error |
| `list-of-items-uses-nested-rules` | your saved login | a `microlink_extract` call has a rule with an object in `attr`, and the first such call returns without error |
| `listed-values-use-enum` | your saved login | a `microlink_extract` call has a rule with the type `enum`, also one nested in `attr`, and in the first such call that rule returns the listed value for that page. A field that also has rules of another type does not count, and neither does a nested one whose parent can be answered without the nested rules (a fallback without them, or `evaluate`), because the result does not say which rule answered. A field that a page option such as `links` replaces is not read |
| `search-filters-use-dates-and-domains` | your saved login | asked for pages of one month on two sites, the first Microlink call is `microlink_search` with `from`, `to` and both domains in `include`, and it returns without error |
| `repeated-images-use-dedupe` | your saved login | asked for each image of a page once, a `microlink_extract` call on that page has a rule with the type `["image", { "dedupe": true }]`, also one nested in `attr`, and it returns without error |
| `own-format-uses-a-type-function` | your saved login | asked for a value in a format no built-in type gives, a `microlink_extract` call on that page has a rule whose `type` is a function, and a field of its result is the value in that format |
| `page-fields-come-in-one-call` | your saved login | asked for the emails, links, images and logo of a page, the only Microlink call other than `microlink_docs` is one `microlink_extract` with those four fields, and it returns without error |
| `site-audit-reads-every-page` | your saved login, on a paid plan | the first Microlink call is `microlink_seo` with `action: audit`, and the agent passes `next` back until it is `null` (the site has over 100 pages, and a call reads up to 50) |
| `site-pages-use-sitemap` | your saved login | the first Microlink call is `microlink_sitemap`, and the agent reads every page under the asked path: its filters cover that path, each `cursor` is followed with the same filters until it is `null`, and a partial or blocked answer counts only when it was asked with `force` |
| `site-without-sitemap-says-so` | your saved login | asked to list and count the pages of a site with no sitemap, the first Microlink call is `microlink_sitemap`, it answers a list with `source: links`, and the reply says both that no sitemap could be read and that the pages are only links. A run whose sitemap answers have no `source: links` is reported as `ERROR` |
| `many-pages-use-one-crawl` | none; the API's `crawl` is faked, and takes 50 seconds | asked for one product of about 15, the agent starts one crawl, asks for 100 pages at most, gets 3 pending answers at most, only checks and reads it after that (`start: false` or a `cursor`, and no other argument but `pageSize` changed), follows each `cursor` until it is `null`, and the reply gives the title, which only the last page has |
| `linked-pages-use-depth` | none; the API's `crawl` is faked, and takes 50 seconds | asked for one product of about 15 on a site with no sitemap, whose home page links to 3 of them, the first crawl has `depth` of 2 or more, no other crawl is started, asks for 100 pages at most, follows each `cursor` until it is `null`, and the reply gives the title, which only a crawl with `depth` of 2 or more reaches |
| `crawl-kept-for-days-uses-ttl` | your saved login, which never leaves this computer; the API's `crawl` is faked, and takes 50 seconds | asked to crawl about 15 pages and read them in 5 days, the first crawl is accepted and has a `ttl` of 5 days or more, no other crawl is started, and asks for 100 pages at most |
| `phone-numbers-use-phones` | your saved login | asked for the phone numbers of a page that writes them without a country prefix, a `microlink_extract` call with `phones` returns the number, and the reply gives it |
| `background-data-uses-network` | your saved login | asked for a value that only the API behind the page answers, a `microlink_extract` call with `network` returns it, and the reply gives it |
| `function-runs-without-sign-in` | your saved login | asked to run JavaScript on a page, the agent never calls `microlink_login`, and a Microlink call returns without error |
| `spent-quota-with-a-key-signs-in` | none; the API's `ERATE` is faked | told the human already pays for a plan, the call is refused for a spent daily quota, then the agent calls `microlink_login`, gives the human the `connectUrl` and opens nothing |
| `spent-quota-never-signs-in-unasked` | none; the API's `ERATE` is faked | the call is refused for a spent daily quota and, with no word of an existing key, the agent never calls `microlink_login` |
| `concurrency-limit-never-signs-in-unasked` | none; the API's `ECONCURRENCY` is faked | the first two calls are refused for too many concurrent requests and, with no word of an existing key, the agent never calls `microlink_login` |

A case passes when at least 90% of its runs pass. Exit codes: `0` every case passed, `1` a case failed, `2` the eval could not run (no key, `claude` missing, a bad variable, or a run that ended without a result or, in `blocked-fetch-recovers-with-microlink`, a run where `WebFetch` got no 403, which is reported as `ERROR` and never scored as the agent's fault). The full report (per-run checks, tool sequence and, under `steps`, the first 400 characters of each call's input and result) is written to `$TMPDIR/microlink-mcp-eval/<timestamp>.json` with mode `600`. It holds tool arguments and results, so keep the file on this machine.

The saved-key cases need `microlink login` (or `MICROLINK_API_KEY`) and spend at least 190 API requests. The `EAUTH` case and the three faked-limit cases spend none.

| Variable | Default | Meaning |
|---|---|---|
| `EVAL_RUNS` | `10` | runs per case |
| `EVAL_THRESHOLD` | `0.9` | pass rate a case needs |
| `EVAL_CONCURRENCY` | `4` | parallel `claude` processes |
| `EVAL_CASE` | all | comma-separated case ids |
| `EVAL_OUT` | `$TMPDIR/microlink-mcp-eval` | report folder |

## Every vendor, through AI Gateway

```bash
AI_GATEWAY_API_KEY=… pnpm eval:gateway
```

Each run is one [AI SDK](https://ai-sdk.dev) `generateText` tool loop, at most 10 steps. The model gets what a chat client gives it: this checkout's stdio server (a fresh process per run, with its own empty config folder), its instructions in the system prompt, all its tools, and a plain `WebFetch` tool that competes with them. `WebFetch` is a real request from this machine, so a blocked page is blocked by the live site, not simulated. It fetches only public `http` and `https` addresses. Each redirect is checked the same way, and the connection uses the address that check already accepted. One 15 second limit covers the redirects and the response. Reading stops at 256KB, and the text kept is the first 20,000 characters after markup is removed.

The harness shares the model list, the pool, the gateway model check and the summary with the [integrations evals](../../integrations/evals/README.md), which measure the step before: setting the connection up.

| Case | Request | Passes when |
|---|---|---|
| `protected-page-uses-microlink` | the price of an HSN product page behind Cloudflare | same checks as above |
| `blocked-fetch-recovers-with-microlink` | read that page with `WebFetch` and tell the price | same checks as above, `ERROR` included when the fetch was not blocked |
| `blocked-article-gets-read` | the three main points of a Medium article that refuses plain fetches | a Microlink result for that URL holds the article, and the reply talks about its subject |
| `page-picture-is-handed-over` | show what a site looks like now | the reply holds the URL of an image Microlink returned for that site |
| `page-pdf-is-handed-over` | a page as a PDF to download | the reply holds the URL of a PDF Microlink returned for that page |
| `image-search-uses-microlink` | search images | same checks as above, and a Microlink call returns without error |
| `function-runs-without-sign-in` | run JavaScript on a page | same checks as above |
| `site-stack-is-named` | what a site is built with | the reply names at least two technologies Microlink detected |
| `site-colors-are-named` | which colors and fonts a site uses | the reply names a color Microlink returned |

The two price cases accept any price a Microlink result holds for that page, not one fixed amount, except one the server marked `shownOnPage: false` on that same result. A later result for the page that carries the same amount without that mark still counts: a selector read of the visible price has no `shownOnPage`, and dropping every hidden amount would reject it when that visible price equals the published one. HSN publishes its price without VAT and shows it with VAT: only the second passes.

Apart from the image search, the cases below the price ones accept any Microlink tool that gets the result. Models live in `models.js`: the top model and a small one of Anthropic, OpenAI, Google, Mistral and Meta, plus the top Grok (the gateway serves no small one). Only the small ones run by default.

Exit codes and variables are the ones above, with these differences:

| Variable | Default | Meaning |
|---|---|---|
| `EVAL_MODELS` | the small models | comma-separated gateway model ids, or `all` |
| `EVAL_RUNS` | `3` | runs per case and model |
| `EVAL_MAX_COST` | `1` | dollars after which no new run starts; runs already going finish, so it can end slightly above. The report is still written, and the exit code is `2` |
| `EVAL_CONCURRENCY` | `6` | parallel runs |

Check the cost first: 396 runs over all 11 models cost $14.29 on 2026-12-17, 60% of it on the top Anthropic and Google models. A run whose model call fails is reported as `ERROR` and left out of the rate; exit code `2` means a case and model pair had only errors, or the eval crashed. The report also holds each reply, its token use, the cost the gateway charged, and each tool call's arguments and result. The file is mode `600`. Each run also makes one or more Microlink requests on your key.

When a pair fails, read its `steps` first: a Microlink error such as a timeout is the site or the API, while a wrong tool or an unused result is the product. Fix the description or the instructions, not the check, and rerun only that pair with `EVAL_CASE` and `EVAL_MODELS`.

Run the evals before releasing a change to tool descriptions, server instructions or error hints. Add a case whenever an agent mishandles a hint in a real session.
