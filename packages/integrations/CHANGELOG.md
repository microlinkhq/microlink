# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.13.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.12.1...%40microlink%2Fintegrations%400.13.0) (2026-12-31)

### Features

* **mcp:** `microlink_crawl`, many pages of a site in the background ([#200](https://github.com/microlinkhq/microlink/issues/200)) ([0db3087](https://github.com/microlinkhq/microlink/commit/0db3087468df380fea8c1528c323a363231b6608))

## [0.12.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.12.0...%40microlink%2Fintegrations%400.12.1) (2026-12-30)

**Note:** Version bump only for package @microlink/integrations

## [0.12.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.11.0...%40microlink%2Fintegrations%400.12.0) (2026-12-30)

### ⚠ BREAKING CHANGES

* **mcp:** `microlink_seo` has no `sitemap` action. Call `microlink_sitemap` to list the pages of a site.

### Features

* **mcp:** add microlink_sitemap, the pages of a site ([#190](https://github.com/microlinkhq/microlink/issues/190)) ([1c5e7aa](https://github.com/microlinkhq/microlink/commit/1c5e7aadcae52f3ace8068d478ed56680a92d28b)), closes [#188](https://github.com/microlinkhq/microlink/issues/188)

## [0.11.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.10.0...%40microlink%2Fintegrations%400.11.0) (2026-12-26)

### ⚠ BREAKING CHANGES

* **mcp:** microlink_emails, microlink_links, microlink_images,
  microlink_videos, microlink_audios, microlink_text, microlink_html,
  microlink_video, microlink_audio, microlink_embed, microlink_technologies
  and microlink_logo are removed. The README lists the option of
  microlink_extract that replaces each one. Its `embed` option no longer takes
  text.

### Features

* **mcp:** read every page field in one microlink_extract call ([#155](https://github.com/microlinkhq/microlink/issues/155)) ([a13280b](https://github.com/microlinkhq/microlink/commit/a13280b4e0056e2468e78e2c29e4c22f1956af5b)), closes [#153](https://github.com/microlinkhq/microlink/issues/153)

## [0.10.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.9.0...%40microlink%2Fintegrations%400.10.0) (2026-12-22)

### Features

* site recipes in the SDK and a tool per site in the MCP server ([#147](https://github.com/microlinkhq/microlink/issues/147)) ([7ae20b6](https://github.com/microlinkhq/microlink/commit/7ae20b678da4388f704aa655983415471e6a6594))

## [0.9.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.8.0...%40microlink%2Fintegrations%400.9.0) (2026-12-21)

### Features

* **integrations:** own the MCP use cases list in the manifest ([#145](https://github.com/microlinkhq/microlink/issues/145)) ([e3fa0e7](https://github.com/microlinkhq/microlink/commit/e3fa0e7327fd00cbd12e2511cae66ba3562456e1))

## [0.8.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.7.5...%40microlink%2Fintegrations%400.8.0) (2026-12-19)

### Features

* **integrations:** eval the use case prompts listed on microlink.io/integrations ([#144](https://github.com/microlinkhq/microlink/issues/144)) ([6cb2c54](https://github.com/microlinkhq/microlink/commit/6cb2c54af58e601ba248a3ebebaaaa90ef328d0e))

## [0.7.5](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.7.4...%40microlink%2Fintegrations%400.7.5) (2026-12-19)

### Bug Fixes

* **integrations:** do not score command -v as an install ([#143](https://github.com/microlinkhq/microlink/issues/143)) ([7d7568b](https://github.com/microlinkhq/microlink/commit/7d7568b873fb28887ddc1698c1c3192b0f1e2bc7))

## [0.7.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.7.3...%40microlink%2Fintegrations%400.7.4) (2026-12-19)

### Bug Fixes

* **integrations:** hermes runs the add command before asking ([#142](https://github.com/microlinkhq/microlink/issues/142)) ([c7b1077](https://github.com/microlinkhq/microlink/commit/c7b1077a2407f2203904bfd8f3c090721f77006d))

## [0.7.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.7.2...%40microlink%2Fintegrations%400.7.3) (2026-12-18)

### Bug Fixes

* **integrations:** separate the client steps with a blank line ([#141](https://github.com/microlinkhq/microlink/issues/141)) ([66ee56c](https://github.com/microlinkhq/microlink/commit/66ee56cfd90b66be1908f6226ddb151068ebcef7))

## [0.7.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.7.1...%40microlink%2Fintegrations%400.7.2) (2026-12-18)

### Bug Fixes

* **integrations:** say the connector can act on pages ([#140](https://github.com/microlinkhq/microlink/issues/140)) ([86bf732](https://github.com/microlinkhq/microlink/commit/86bf7324b5b802d4dff574a7b509359fa3ec0095))

## [0.7.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.7.0...%40microlink%2Fintegrations%400.7.1) (2026-12-18)

### Bug Fixes

* **integrations:** hermes runs the add command itself ([#139](https://github.com/microlinkhq/microlink/issues/139)) ([567b0e0](https://github.com/microlinkhq/microlink/commit/567b0e0f571b25bddabb028bc2d327f4ce263338))

## [0.7.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.6.0...%40microlink%2Fintegrations%400.7.0) (2026-12-18)

### Features

* **integrations:** list brand and product prices ([#138](https://github.com/microlinkhq/microlink/issues/138)) ([abd6d4c](https://github.com/microlinkhq/microlink/commit/abd6d4c26a7f9f28da1a28730aac1dc191cb197f))

## [0.6.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.5.0...%40microlink%2Fintegrations%400.6.0) (2026-12-17)

### Features

* **integrations:** confine the eval shell on linux and own its events ([#133](https://github.com/microlinkhq/microlink/issues/133)) ([d2a2b19](https://github.com/microlinkhq/microlink/commit/d2a2b19e6c89be9aa165ad01552756ba9a95452a)), closes [#128](https://github.com/microlinkhq/microlink/issues/128)

## [0.5.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.4.1...%40microlink%2Fintegrations%400.5.0) (2026-12-17)

### Features

* **integrations:** add meta muse ([#132](https://github.com/microlinkhq/microlink/issues/132)) ([261d78c](https://github.com/microlinkhq/microlink/commit/261d78c20bb39bd1d6e6550f9bac24a1c7e85fa0))

## [0.4.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.4.0...%40microlink%2Fintegrations%400.4.1) (2026-12-17)

**Note:** Version bump only for package @microlink/integrations

## [0.4.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.3.0...%40microlink%2Fintegrations%400.4.0) (2026-12-17)

### Features

* **integrations:** add gemini and mistral ([#130](https://github.com/microlinkhq/microlink/issues/130)) ([702b4fb](https://github.com/microlinkhq/microlink/commit/702b4fbf77daaf025794253ae1589d5b0f6c26e1))

## [0.3.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.2.0...%40microlink%2Fintegrations%400.3.0) (2026-12-17)

### Features

* **integrations:** one grok page for grok.com and grok bot ([#129](https://github.com/microlinkhq/microlink/issues/129)) ([c7d960c](https://github.com/microlinkhq/microlink/commit/c7d960cfb602e5e9e1c92091bf3fa8ae98bcf3b0))

## [0.2.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fintegrations%400.1.0...%40microlink%2Fintegrations%400.2.0) (2026-12-17)

### Features

* **integrations:** chat apps only, plus Grok Bot, Perplexity, Manus, Hermes and OpenClaw ([#126](https://github.com/microlinkhq/microlink/issues/126)) ([9b3d32d](https://github.com/microlinkhq/microlink/commit/9b3d32d7b206a981a016d04c18019bfda2c61a1c)), references [#123](https://github.com/microlinkhq/microlink/issues/123) [#123](https://github.com/microlinkhq/microlink/issues/123)

## 0.1.0 (2026-12-16)

### Features

* **integrations:** agent setup instructions and the evals that prove models follow them ([#123](https://github.com/microlinkhq/microlink/issues/123)) ([d9e14e5](https://github.com/microlinkhq/microlink/commit/d9e14e5e5b5a2d6828a4393dba024eb6935bb0aa))
