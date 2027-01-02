# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [4.5.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.5.0...%40microlink%2Fmcp%404.5.1) (2027-01-02)

### Bug Fixes

* **mql:** keep who answered when a 2xx body is not JSON ([#212](https://github.com/microlinkhq/microlink/issues/212)) ([b1dd80f](https://github.com/microlinkhq/microlink/commit/b1dd80fc10a96bc71f0322c6ed2539611a91b03a))

## [4.5.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.4.1...%40microlink%2Fmcp%404.5.0) (2027-01-02)

### Features

* **mcp:** `ttl` in `microlink_crawl`, to keep a crawl for longer ([#210](https://github.com/microlinkhq/microlink/issues/210)) ([9da150e](https://github.com/microlinkhq/microlink/commit/9da150e21c221a5b5cb35dc91727b09515de976c)), closes [#209](https://github.com/microlinkhq/microlink/issues/209)

## [4.4.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.4.0...%40microlink%2Fmcp%404.4.1) (2027-01-02)

### Bug Fixes

* say that a crawl is kept for its `ttl` ([#208](https://github.com/microlinkhq/microlink/issues/208)) ([4c2736f](https://github.com/microlinkhq/microlink/commit/4c2736f7de58d88e6303d28afad9b4b28afff43c))

## [4.4.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.3.1...%40microlink%2Fmcp%404.4.0) (2027-01-02)

### Features

* **mcp:** `depth` in `microlink_crawl`, to follow the links of the pages ([#206](https://github.com/microlinkhq/microlink/issues/206)) ([68377ad](https://github.com/microlinkhq/microlink/commit/68377ad5d87c642dcc7c129ad95d865c742a2ec0))

## [4.3.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.3.0...%40microlink%2Fmcp%404.3.1) (2027-01-01)

**Note:** Version bump only for package @microlink/mcp

## [4.3.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.2.0...%40microlink%2Fmcp%404.3.0) (2026-12-31)

### Features

* **mcp:** `microlink_crawl`, many pages of a site in the background ([#200](https://github.com/microlinkhq/microlink/issues/200)) ([0db3087](https://github.com/microlinkhq/microlink/commit/0db3087468df380fea8c1528c323a363231b6608))

## [4.2.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.1.0...%40microlink%2Fmcp%404.2.0) (2026-12-31)

### Features

* **core:** `crawl`, the same request on every page of a site ([#199](https://github.com/microlinkhq/microlink/issues/199)) ([960206f](https://github.com/microlinkhq/microlink/commit/960206febc51484cd1800ec97d3c7d303e888153))

## [4.1.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.0.4...%40microlink%2Fmcp%404.1.0) (2026-12-30)

### Features

* `source` of a `sitemap`, which says when the site can have more pages ([#202](https://github.com/microlinkhq/microlink/issues/202)) ([d8f97ea](https://github.com/microlinkhq/microlink/commit/d8f97eac6878dfc60d394e7c17f2a9056c3ef032))

## [4.0.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.0.3...%40microlink%2Fmcp%404.0.4) (2026-12-30)

**Note:** Version bump only for package @microlink/mcp

## [4.0.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.0.2...%40microlink%2Fmcp%404.0.3) (2026-12-30)

**Note:** Version bump only for package @microlink/mcp

## [4.0.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.0.1...%40microlink%2Fmcp%404.0.2) (2026-12-30)

**Note:** Version bump only for package @microlink/mcp

## [4.0.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%404.0.0...%40microlink%2Fmcp%404.0.1) (2026-12-30)

**Note:** Version bump only for package @microlink/mcp

## [4.0.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.7.1...%40microlink%2Fmcp%404.0.0) (2026-12-30)

### ⚠ BREAKING CHANGES

* **mcp:** `microlink_seo` has no `sitemap` action. Call `microlink_sitemap` to list the pages of a site.

### Features

* **mcp:** add microlink_sitemap, the pages of a site ([#190](https://github.com/microlinkhq/microlink/issues/190)) ([1c5e7aa](https://github.com/microlinkhq/microlink/commit/1c5e7aadcae52f3ace8068d478ed56680a92d28b)), closes [#188](https://github.com/microlinkhq/microlink/issues/188)

## [3.7.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.7.0...%40microlink%2Fmcp%403.7.1) (2026-12-29)

**Note:** Version bump only for package @microlink/mcp

## [3.7.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.6.1...%40microlink%2Fmcp%403.7.0) (2026-12-29)

### Features

* **core:** add sitemap, every page of a site ([#189](https://github.com/microlinkhq/microlink/issues/189)) ([c95e5b3](https://github.com/microlinkhq/microlink/commit/c95e5b391790908f50bf70c49eea37e10f9f7e23)), closes [#187](https://github.com/microlinkhq/microlink/issues/187)

## [3.6.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.6.0...%40microlink%2Fmcp%403.6.1) (2026-12-28)

**Note:** Version bump only for package @microlink/mcp

## [3.6.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.5.2...%40microlink%2Fmcp%403.6.0) (2026-12-27)

### Features

* your own function as the type of a data rule ([#184](https://github.com/microlinkhq/microlink/issues/184)) ([8cc99d1](https://github.com/microlinkhq/microlink/commit/8cc99d13eee324b1f14329f4ff8bcb027a52cba7))

## [3.5.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.5.1...%40microlink%2Fmcp%403.5.2) (2026-12-27)

**Note:** Version bump only for package @microlink/mcp

## [3.5.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.5.0...%40microlink%2Fmcp%403.5.1) (2026-12-27)

**Note:** Version bump only for package @microlink/mcp

## [3.5.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.7...%40microlink%2Fmcp%403.5.0) (2026-12-27)

### Features

* **mcp:** search by dates and domains, and drop duplicate images ([#182](https://github.com/microlinkhq/microlink/issues/182)) ([ba0e261](https://github.com/microlinkhq/microlink/commit/ba0e2614afa4a389862118d1c8364efaea6eb2ff)), closes [#178](https://github.com/microlinkhq/microlink/issues/178)

## [3.4.7](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.6...%40microlink%2Fmcp%403.4.7) (2026-12-27)

**Note:** Version bump only for package @microlink/mcp

## [3.4.6](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.5...%40microlink%2Fmcp%403.4.6) (2026-12-27)

### Bug Fixes

* **mcp:** quote 5 requests a day for a free API key ([#173](https://github.com/microlinkhq/microlink/issues/173)) ([63e76db](https://github.com/microlinkhq/microlink/commit/63e76dba7d47858102a64140265a86f4a3ffa34a))

## [3.4.5](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.4...%40microlink%2Fmcp%403.4.5) (2026-12-27)

**Note:** Version bump only for package @microlink/mcp

## [3.4.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.3...%40microlink%2Fmcp%403.4.4) (2026-12-27)

**Note:** Version bump only for package @microlink/mcp

## [3.4.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.2...%40microlink%2Fmcp%403.4.3) (2026-12-27)

### Bug Fixes

* **mcp:** accept the `enum` type in extract rules ([#172](https://github.com/microlinkhq/microlink/issues/172)) ([90cede9](https://github.com/microlinkhq/microlink/commit/90cede90983a4786bbb0ba50070e734ff184c2e2)), closes [#171](https://github.com/microlinkhq/microlink/issues/171)

## [3.4.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.1...%40microlink%2Fmcp%403.4.2) (2026-12-26)

### Bug Fixes

* **mcp:** call a tool before asking for a sign-in ([#164](https://github.com/microlinkhq/microlink/issues/164)) ([44be41a](https://github.com/microlinkhq/microlink/commit/44be41ab4d8c87ed80c6c1c2fb0a4549ad7baa5a)), closes [#161](https://github.com/microlinkhq/microlink/issues/161)

## [3.4.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.4.0...%40microlink%2Fmcp%403.4.1) (2026-12-26)

### Bug Fixes

* **mcp:** publish a country pattern that accepts `US` ([#170](https://github.com/microlinkhq/microlink/issues/170)) ([7e40b23](https://github.com/microlinkhq/microlink/commit/7e40b23e7ac2cfc4683821cd3b3f9f94c47bed38)), closes [#169](https://github.com/microlinkhq/microlink/issues/169)

## [3.4.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.3.1...%40microlink%2Fmcp%403.4.0) (2026-12-26)

### Features

* **mcp:** read the background data of a page with microlink_extract ([#166](https://github.com/microlinkhq/microlink/issues/166)) ([c20b90f](https://github.com/microlinkhq/microlink/commit/c20b90f1dc6f0e1c97a5c72677d196e02c7e3753)), closes [#163](https://github.com/microlinkhq/microlink/issues/163)

## [3.3.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.3.0...%40microlink%2Fmcp%403.3.1) (2026-12-26)

**Note:** Version bump only for package @microlink/mcp

## [3.3.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.2.0...%40microlink%2Fmcp%403.3.0) (2026-12-26)

### Features

* **mcp:** read phone numbers with microlink_extract ([#165](https://github.com/microlinkhq/microlink/issues/165)) ([0f2a715](https://github.com/microlinkhq/microlink/commit/0f2a715bbe48f516e06835061a1c38b557956024)), closes [#162](https://github.com/microlinkhq/microlink/issues/162)

## [3.2.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.1.0...%40microlink%2Fmcp%403.2.0) (2026-12-26)

### Features

* **core:** add phones, with one or several countries ([#167](https://github.com/microlinkhq/microlink/issues/167)) ([3b0ae24](https://github.com/microlinkhq/microlink/commit/3b0ae245d713e147e171a2bfb7ba2a2368b604de)), closes [#157](https://github.com/microlinkhq/microlink/issues/157)

## [3.1.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%403.0.0...%40microlink%2Fmcp%403.1.0) (2026-12-26)

### Features

* **core:** add network, the data a page loads in the background ([#159](https://github.com/microlinkhq/microlink/issues/159)) ([94404cf](https://github.com/microlinkhq/microlink/commit/94404cf711dd3a8b981372a04d10bc50ba23e21b)), closes [#156](https://github.com/microlinkhq/microlink/issues/156)

## [3.0.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.23.4...%40microlink%2Fmcp%403.0.0) (2026-12-26)

### ⚠ BREAKING CHANGES

* **mcp:** microlink_emails, microlink_links, microlink_images,
  microlink_videos, microlink_audios, microlink_text, microlink_html,
  microlink_video, microlink_audio, microlink_embed, microlink_technologies
  and microlink_logo are removed. The README lists the option of
  microlink_extract that replaces each one. Its `embed` option no longer takes
  text.

### Features

* **mcp:** read every page field in one microlink_extract call ([#155](https://github.com/microlinkhq/microlink/issues/155)) ([a13280b](https://github.com/microlinkhq/microlink/commit/a13280b4e0056e2468e78e2c29e4c22f1956af5b)), closes [#153](https://github.com/microlinkhq/microlink/issues/153)

## [2.23.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.23.3...%40microlink%2Fmcp%402.23.4) (2026-12-26)

### Bug Fixes

* **mcp:** accept nested rules and lists in attr and type ([#154](https://github.com/microlinkhq/microlink/issues/154)) ([ee93481](https://github.com/microlinkhq/microlink/commit/ee93481286f05c809981e7fda9f004803f7b40d9)), closes [#152](https://github.com/microlinkhq/microlink/issues/152)

## [2.23.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.23.2...%40microlink%2Fmcp%402.23.3) (2026-12-25)

### Bug Fixes

* **mcp:** list the hosted server in the registry and README ([#151](https://github.com/microlinkhq/microlink/issues/151)) ([614ac1b](https://github.com/microlinkhq/microlink/commit/614ac1bb81d2fbde29d98c7f99077d8ec760a760))

## [2.23.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.23.1...%40microlink%2Fmcp%402.23.2) (2026-12-22)

**Note:** Version bump only for package @microlink/mcp

## [2.23.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.23.0...%40microlink%2Fmcp%402.23.1) (2026-12-22)

### Bug Fixes

* **mcp:** link the docs from every site tool ([#148](https://github.com/microlinkhq/microlink/issues/148)) ([9908b5f](https://github.com/microlinkhq/microlink/commit/9908b5f054830fb99e27a4dd65892f9d3cf5c91b))

## [2.23.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.22.1...%40microlink%2Fmcp%402.23.0) (2026-12-22)

### Features

* site recipes in the SDK and a tool per site in the MCP server ([#147](https://github.com/microlinkhq/microlink/issues/147)) ([7ae20b6](https://github.com/microlinkhq/microlink/commit/7ae20b678da4388f704aa655983415471e6a6594))

## [2.22.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.22.0...%40microlink%2Fmcp%402.22.1) (2026-12-21)

### Bug Fixes

* **function:** functions need an API key ([#146](https://github.com/microlinkhq/microlink/issues/146)) ([cf0818d](https://github.com/microlinkhq/microlink/commit/cf0818d8807c16dc5268d3849aaca4001c884b4a))

## [2.22.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.21.3...%40microlink%2Fmcp%402.22.0) (2026-12-19)

### Features

* **integrations:** eval the use case prompts listed on microlink.io/integrations ([#144](https://github.com/microlinkhq/microlink/issues/144)) ([6cb2c54](https://github.com/microlinkhq/microlink/commit/6cb2c54af58e601ba248a3ebebaaaa90ef328d0e))

## [2.21.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.21.2...%40microlink%2Fmcp%402.21.3) (2026-12-18)

### Bug Fixes

* **mcp:** hand over the hosted file url, not a placeholder ([#137](https://github.com/microlinkhq/microlink/issues/137)) ([e09ff52](https://github.com/microlinkhq/microlink/commit/e09ff52c7a9b84fbe940ec842c4a475037c5e6ac))

## [2.21.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.21.1...%40microlink%2Fmcp%402.21.2) (2026-12-18)

### Bug Fixes

* **mcp:** answer with the shelf price once an offer carries it ([#136](https://github.com/microlinkhq/microlink/issues/136)) ([eb63b71](https://github.com/microlinkhq/microlink/commit/eb63b711e46515b270e5d37888166cace7e03db8))

## [2.21.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.21.0...%40microlink%2Fmcp%402.21.1) (2026-12-18)

**Note:** Version bump only for package @microlink/mcp

## [2.21.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.20.0...%40microlink%2Fmcp%402.21.0) (2026-12-18)

### Features

* **mcp:** read product prices in one call and evaluate plain-language requests ([#134](https://github.com/microlinkhq/microlink/issues/134)) ([de94770](https://github.com/microlinkhq/microlink/commit/de947702cc160bc60d949347af7658acce0cc4aa)), references [#118](https://github.com/microlinkhq/microlink/issues/118) [#125](https://github.com/microlinkhq/microlink/issues/125)

## [2.20.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.19.0...%40microlink%2Fmcp%402.20.0) (2026-12-17)

### Features

* add the brand product to mql, the SDK, the CLI and the MCP server ([#122](https://github.com/microlinkhq/microlink/issues/122)) ([8c6d2d7](https://github.com/microlinkhq/microlink/commit/8c6d2d75e61140aed010e127741ad17815763e93))

## [2.19.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.7...%40microlink%2Fmcp%402.19.0) (2026-12-16)

### Features

* **mcp:** send the Microlink title, website and logo at initialize ([#127](https://github.com/microlinkhq/microlink/issues/127)) ([acb3676](https://github.com/microlinkhq/microlink/commit/acb367628174d82b7b0fce9b8935fed0cabfc8a4))

## [2.18.7](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.6...%40microlink%2Fmcp%402.18.7) (2026-12-15)

**Note:** Version bump only for package @microlink/mcp

## [2.18.6](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.5...%40microlink%2Fmcp%402.18.6) (2026-12-15)

### Bug Fixes

* **mcp:** drop cross-tool pointers from tool descriptions ([#120](https://github.com/microlinkhq/microlink/issues/120)) ([e65bff8](https://github.com/microlinkhq/microlink/commit/e65bff8f72f6631aadc9f0fc565413dd5e26a51f))

## [2.18.5](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.4...%40microlink%2Fmcp%402.18.5) (2026-12-14)

### Bug Fixes

* **mcp:** set annotations.title and link each tool's API docs ([#119](https://github.com/microlinkhq/microlink/issues/119)) ([10928e1](https://github.com/microlinkhq/microlink/commit/10928e1e5d560430c9b555bf223046a700f73b60))

## [2.18.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.3...%40microlink%2Fmcp%402.18.4) (2026-12-14)

### Bug Fixes

* **mcp:** get agents past bot walls and the API firewall on product pages ([#113](https://github.com/microlinkhq/microlink/issues/113)) ([9993578](https://github.com/microlinkhq/microlink/commit/99935782465c01291cd0ef26c93b7f09ee80459e))

## [2.18.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.2...%40microlink%2Fmcp%402.18.3) (2026-12-14)

### Bug Fixes

* **mcp:** remote hints state the limit and link the pricing page instead of asking to upgrade ([#117](https://github.com/microlinkhq/microlink/issues/117)) ([3f37f92](https://github.com/microlinkhq/microlink/commit/3f37f92078a3bbad9e6464cf3e9880f31f24448b))

## [2.18.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.1...%40microlink%2Fmcp%402.18.2) (2026-12-13)

**Note:** Version bump only for package @microlink/mcp

## [2.18.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.18.0...%40microlink%2Fmcp%402.18.1) (2026-12-13)

**Note:** Version bump only for package @microlink/mcp

## [2.18.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.17.1...%40microlink%2Fmcp%402.18.0) (2026-12-13)

### Features

* **mcp:** options for hosting the server remotely ([#115](https://github.com/microlinkhq/microlink/issues/115)) ([7c4c7da](https://github.com/microlinkhq/microlink/commit/7c4c7da7796d9bdb9e0ccfb6b600b31afdf58c5d)), references [microlinkhq/gateway#579](https://github.com/microlinkhq/gateway/issues/579) [microlinkhq/skills#62](https://github.com/microlinkhq/skills/issues/62)

## [2.17.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.17.0...%40microlink%2Fmcp%402.17.1) (2026-12-13)

### Reverts

* **mcp:** remove the Claude Desktop extension (.mcpb) ([#112](https://github.com/microlinkhq/microlink/issues/112)) ([e207a66](https://github.com/microlinkhq/microlink/commit/e207a6669eb1586411b6c2f08bdd29cf16d3807a)), references [#111](https://github.com/microlinkhq/microlink/issues/111)

## [2.17.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.16.1...%40microlink%2Fmcp%402.17.0) (2026-12-13)

### Features

* **mcp:** ship a Claude Desktop extension (.mcpb) ([#111](https://github.com/microlinkhq/microlink/issues/111)) ([3a55f44](https://github.com/microlinkhq/microlink/commit/3a55f44c4562072cf5f0fe56c1601ce26f492b6e))

## [2.16.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.16.0...%40microlink%2Fmcp%402.16.1) (2026-12-12)

### Bug Fixes

* **mcp:** publish every release to the MCP Registry ([#110](https://github.com/microlinkhq/microlink/issues/110)) ([ed1311b](https://github.com/microlinkhq/microlink/commit/ed1311baff70d481b80763be9f49b1a6d87410f5))

## [2.16.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.15.3...%40microlink%2Fmcp%402.16.0) (2026-12-12)

### Features

* **mcp:** measure tool usage by tagging API requests ([#109](https://github.com/microlinkhq/microlink/issues/109)) ([84ad48a](https://github.com/microlinkhq/microlink/commit/84ad48a3f18d213ad43d8d220b72696d8e072fe3))

## [2.15.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.15.2...%40microlink%2Fmcp%402.15.3) (2026-12-11)

**Note:** Version bump only for package @microlink/mcp

## [2.15.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.15.1...%40microlink%2Fmcp%402.15.2) (2026-12-10)

### Bug Fixes

* **cli:** resolve the API key like the MCP server, saved login before MICROLINK_API_KEY ([#107](https://github.com/microlinkhq/microlink/issues/107)) ([50c40e1](https://github.com/microlinkhq/microlink/commit/50c40e1b25c11282b385a242d77cde4b3ebb8247))

## [2.15.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.15.0...%40microlink%2Fmcp%402.15.1) (2026-12-09)

### Bug Fixes

* **mcp:** EAUTH mentions the header only when the key came from one; mask keys like the dashboard ([#106](https://github.com/microlinkhq/microlink/issues/106)) ([8459384](https://github.com/microlinkhq/microlink/commit/8459384cfdad7ef3861cbc5637add63170f14567))

## [2.15.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.14.0...%40microlink%2Fmcp%402.15.0) (2026-12-09)

### Features

* **mcp:** get API keys from the dashboard with microlink_login ([#105](https://github.com/microlinkhq/microlink/issues/105)) ([1fd6d05](https://github.com/microlinkhq/microlink/commit/1fd6d055e90ee039987f5229eedfed1b95d60980))

## [2.14.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.13.0...%40microlink%2Fmcp%402.14.0) (2026-12-07)

### Features

* **markdown:** chunk option for embeddings ([#104](https://github.com/microlinkhq/microlink/issues/104)) ([711844e](https://github.com/microlinkhq/microlink/commit/711844ed15e6e4994aa0b8b5a8ce4a03b6faa2eb))

## [2.13.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.12.3...%40microlink%2Fmcp%402.13.0) (2026-12-06)

### Features

* accept webp as screenshot.type ([#103](https://github.com/microlinkhq/microlink/issues/103)) ([eaa5380](https://github.com/microlinkhq/microlink/commit/eaa5380342d936b754feb3a85970788343e54cbb))

## [2.12.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.12.2...%40microlink%2Fmcp%402.12.3) (2026-12-06)

**Note:** Version bump only for package @microlink/mcp

## [2.12.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.12.1...%40microlink%2Fmcp%402.12.2) (2026-12-04)

**Note:** Version bump only for package @microlink/mcp

## [2.12.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.12.0...%40microlink%2Fmcp%402.12.1) (2026-12-04)

**Note:** Version bump only for package @microlink/mcp

## [2.12.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.11.0...%40microlink%2Fmcp%402.12.0) (2026-12-04)

### Features

* pass Chromium PDF header and footer options through ([#99](https://github.com/microlinkhq/microlink/issues/99)) ([571388f](https://github.com/microlinkhq/microlink/commit/571388f9da6c4adf1ff172c94db40b4f7e0df397))

## [2.11.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.10.1...%40microlink%2Fmcp%402.11.0) (2026-12-04)

### Features

* **markdown:** exclude, toc, images and links options ([#98](https://github.com/microlinkhq/microlink/issues/98)) ([a0ed8ba](https://github.com/microlinkhq/microlink/commit/a0ed8ba5419d49c06e49f8c9a48093902fdb7ef7))

## [2.10.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.10.0...%40microlink%2Fmcp%402.10.1) (2026-12-03)

**Note:** Version bump only for package @microlink/mcp

## [2.10.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.9.1...%40microlink%2Fmcp%402.10.0) (2026-12-03)

### Features

* support detach in mql, the SDK, function, CLI and MCP ([#94](https://github.com/microlinkhq/microlink/issues/94)) ([1af0994](https://github.com/microlinkhq/microlink/commit/1af0994747dff6eb10cf9ca81765c7b4e959781c))

## [2.9.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.9.0...%40microlink%2Fmcp%402.9.1) (2026-11-30)

### Bug Fixes

* **mcp:** publish to the MCP Registry as io.microlink/mcp ([#93](https://github.com/microlinkhq/microlink/issues/93)) ([608a1e6](https://github.com/microlinkhq/microlink/commit/608a1e690d85f48b346197451001ac958eeadc64))

## [2.9.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.20...%40microlink%2Fmcp%402.9.0) (2026-11-30)

### Features

* **mcp:** prepare to publish to the MCP Registry ([#92](https://github.com/microlinkhq/microlink/issues/92)) ([3d52148](https://github.com/microlinkhq/microlink/commit/3d52148c85ce2b80e0fbbdb758f0a63a56868e95))

## [2.8.20](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.19...%40microlink%2Fmcp%402.8.20) (2026-11-18)

### Bug Fixes

* **mcp,core:** accept connect tokens only from the dashboard origin ([#90](https://github.com/microlinkhq/microlink/issues/90)) ([85ed467](https://github.com/microlinkhq/microlink/commit/85ed467ef0b5aff0931dafcec441c3cbf9c8fb61))

## [2.8.19](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.18...%40microlink%2Fmcp%402.8.19) (2026-11-16)

**Note:** Version bump only for package @microlink/mcp

## [2.8.18](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.17...%40microlink%2Fmcp%402.8.18) (2026-11-07)

**Note:** Version bump only for package @microlink/mcp

## [2.8.17](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.16...%40microlink%2Fmcp%402.8.17) (2026-10-31)

**Note:** Version bump only for package @microlink/mcp

## [2.8.16](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.15...%40microlink%2Fmcp%402.8.16) (2026-10-29)

**Note:** Version bump only for package @microlink/mcp

## [2.8.15](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.14...%40microlink%2Fmcp%402.8.15) (2026-10-29)

**Note:** Version bump only for package @microlink/mcp

## [2.8.14](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.13...%40microlink%2Fmcp%402.8.14) (2026-10-29)

**Note:** Version bump only for package @microlink/mcp

## [2.8.13](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.12...%40microlink%2Fmcp%402.8.13) (2026-10-27)

**Note:** Version bump only for package @microlink/mcp

## [2.8.12](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.11...%40microlink%2Fmcp%402.8.12) (2026-10-26)

### Bug Fixes

* state the keyless and free key limits ([#76](https://github.com/microlinkhq/microlink/issues/76)) ([6916de9](https://github.com/microlinkhq/microlink/commit/6916de92aec97a91945e206b8831f57a91211d8f))

## [2.8.11](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.10...%40microlink%2Fmcp%402.8.11) (2026-10-26)

### Bug Fixes

* **mcp:** keyed 429s get the API key quota hint, not the keyless one ([#79](https://github.com/microlinkhq/microlink/issues/79)) ([bf2cb67](https://github.com/microlinkhq/microlink/commit/bf2cb67cfaad406fc3c8f6a78c986967da24e0e0))
* **mcp:** the keyless endpoint gives 5 requests per day ([#77](https://github.com/microlinkhq/microlink/issues/77)) ([94c321c](https://github.com/microlinkhq/microlink/commit/94c321cfcf931f23ca49a3ddb8eec100786b7cc1))

## [2.8.10](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.9...%40microlink%2Fmcp%402.8.10) (2026-10-16)

### Bug Fixes

* **mcp:** open checkout through the connect handshake ([#75](https://github.com/microlinkhq/microlink/issues/75)) ([6e69cd0](https://github.com/microlinkhq/microlink/commit/6e69cd00022878df481295204eff90de999e1f69))

## [2.8.9](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.8...%40microlink%2Fmcp%402.8.9) (2026-10-14)

### Bug Fixes

* **mcp:** open guest signup instead of authenticated checkout ([#73](https://github.com/microlinkhq/microlink/issues/73)) ([a807b1c](https://github.com/microlinkhq/microlink/commit/a807b1cc54dd7276d9de6bdf474f50333e6538c7))

## [2.8.8](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.7...%40microlink%2Fmcp%402.8.8) (2026-10-01)

**Note:** Version bump only for package @microlink/mcp

## [2.8.7](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.6...%40microlink%2Fmcp%402.8.7) (2026-09-28)

**Note:** Version bump only for package @microlink/mcp

## [2.8.6](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.5...%40microlink%2Fmcp%402.8.6) (2026-09-26)

**Note:** Version bump only for package @microlink/mcp

## [2.8.5](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.4...%40microlink%2Fmcp%402.8.5) (2026-09-20)

**Note:** Version bump only for package @microlink/mcp

## [2.8.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.3...%40microlink%2Fmcp%402.8.4) (2026-09-20)

**Note:** Version bump only for package @microlink/mcp

## [2.8.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.2...%40microlink%2Fmcp%402.8.3) (2026-09-20)

**Note:** Version bump only for package @microlink/mcp

## [2.8.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.1...%40microlink%2Fmcp%402.8.2) (2026-09-17)

**Note:** Version bump only for package @microlink/mcp

## [2.8.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.8.0...%40microlink%2Fmcp%402.8.1) (2026-09-17)

**Note:** Version bump only for package @microlink/mcp

## [2.8.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.7.0...%40microlink%2Fmcp%402.8.0) (2026-09-17)

### Features

* expose product docs through MCP ([#60](https://github.com/microlinkhq/microlink/issues/60)) ([cb414bb](https://github.com/microlinkhq/microlink/commit/cb414bb2ceae26abe59416bb97b4719a87e71d45))

## [2.7.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.6.2...%40microlink%2Fmcp%402.7.0) (2026-09-17)

### Features

* **cli:** add buy command ([#59](https://github.com/microlinkhq/microlink/issues/59)) ([61ce1ec](https://github.com/microlinkhq/microlink/commit/61ce1ec519f4bb01717212d6a877f49bfb3fd834))

## [2.6.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.6.1...%40microlink%2Fmcp%402.6.2) (2026-09-17)

**Note:** Version bump only for package @microlink/mcp

## [2.6.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.6.0...%40microlink%2Fmcp%402.6.1) (2026-09-16)

**Note:** Version bump only for package @microlink/mcp

## [2.6.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.5.2...%40microlink%2Fmcp%402.6.0) (2026-09-16)

### Features

* **mcp:** add agent onboarding tools ([#58](https://github.com/microlinkhq/microlink/issues/58)) ([2a85f63](https://github.com/microlinkhq/microlink/commit/2a85f6311ac869c846e31f87cf036aa61ef07058))

## [2.5.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.5.1...%40microlink%2Fmcp%402.5.2) (2026-09-13)

### Bug Fixes

* **mcp:** correct VS Code configuration guide ([#56](https://github.com/microlinkhq/microlink/issues/56)) ([0ad4a4d](https://github.com/microlinkhq/microlink/commit/0ad4a4db84e7d94a23e3d965f132541009ea5971))

## [2.5.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.5.0...%40microlink%2Fmcp%402.5.1) (2026-09-13)

### Bug Fixes

* **mcp:** point README to live integration guide ([#55](https://github.com/microlinkhq/microlink/issues/55)) ([b6adb17](https://github.com/microlinkhq/microlink/commit/b6adb177e5ad203f68872e2f3ac3abc64becc05e))
* **mcp:** preserve errors in schema-valid clients ([#54](https://github.com/microlinkhq/microlink/issues/54)) ([0fb8de9](https://github.com/microlinkhq/microlink/commit/0fb8de9a23b1800424df464ce2e5aef29eb60bb3))

## [2.5.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.4.1...%40microlink%2Fmcp%402.5.0) (2026-09-13)

### Features

* **mcp:** add server instructions and human-friendly tool titles ([#52](https://github.com/microlinkhq/microlink/issues/52)) ([ce1ab27](https://github.com/microlinkhq/microlink/commit/ce1ab27161aaf49754dcb946f8303278c01e042e))

### Bug Fixes

* **core:** respect an explicit meta option in extract ([#50](https://github.com/microlinkhq/microlink/issues/50)) ([8cf3372](https://github.com/microlinkhq/microlink/commit/8cf33727a8be8cf425a8450f1825b4eaa03369a0))

## [2.4.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.4.0...%40microlink%2Fmcp%402.4.1) (2026-09-12)

**Note:** Version bump only for package @microlink/mcp

## [2.4.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.3.0...%40microlink%2Fmcp%402.4.0) (2026-09-12)

### Features

* **mcp:** label PRO parameters in tool input schemas ([#44](https://github.com/microlinkhq/microlink/issues/44)) ([83e0b14](https://github.com/microlinkhq/microlink/commit/83e0b149e02d7c8464df857f76c37dac4dcb6201))

### Bug Fixes

* **mcp:** turn capability errors into actionable agent-facing guidance ([#39](https://github.com/microlinkhq/microlink/issues/39)) ([2b0b64e](https://github.com/microlinkhq/microlink/commit/2b0b64efd17dd81250aa359a7dd4fd9d30688ec0))

## [2.3.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.2.0...%40microlink%2Fmcp%402.3.0) (2026-09-12)

### Features

* **mcp:** declare output schemas for every tool ([#47](https://github.com/microlinkhq/microlink/issues/47)) ([be241fe](https://github.com/microlinkhq/microlink/commit/be241fe79cc4e75b9a11535fd92c9bf654177c6a))
* **mcp:** describe url and apiKey fields in tool input schemas ([#41](https://github.com/microlinkhq/microlink/issues/41)) ([3a414c8](https://github.com/microlinkhq/microlink/commit/3a414c811590a811f4a9ebea893163403e9f109b))

## [2.2.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.12...%40microlink%2Fmcp%402.2.0) (2026-09-12)

### Features

* **mcp:** declare read-only tool annotations ([#43](https://github.com/microlinkhq/microlink/issues/43)) ([0046056](https://github.com/microlinkhq/microlink/commit/0046056d816d6883c637c394cd9de3f850e39897))

## [2.1.12](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.11...%40microlink%2Fmcp%402.1.12) (2026-09-12)

### Bug Fixes

* **mcp:** expose input validation errors in structuredContent ([#40](https://github.com/microlinkhq/microlink/issues/40)) ([2e16aba](https://github.com/microlinkhq/microlink/commit/2e16aba8b474117ad5321bf30272b234f4f28f60))

## [2.1.11](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.10...%40microlink%2Fmcp%402.1.11) (2026-09-12)

**Note:** Version bump only for package @microlink/mcp

## [2.1.10](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.9...%40microlink%2Fmcp%402.1.10) (2026-09-11)

**Note:** Version bump only for package @microlink/mcp

## [2.1.9](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.8...%40microlink%2Fmcp%402.1.9) (2026-09-08)

**Note:** Version bump only for package @microlink/mcp

## [2.1.8](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.7...%40microlink%2Fmcp%402.1.8) (2026-09-08)

**Note:** Version bump only for package @microlink/mcp

## [2.1.7](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.6...%40microlink%2Fmcp%402.1.7) (2026-09-08)

**Note:** Version bump only for package @microlink/mcp

## [2.1.6](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.5...%40microlink%2Fmcp%402.1.6) (2026-09-08)

**Note:** Version bump only for package @microlink/mcp

## [2.1.5](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.4...%40microlink%2Fmcp%402.1.5) (2026-09-08)

**Note:** Version bump only for package @microlink/mcp

## [2.1.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.3...%40microlink%2Fmcp%402.1.4) (2026-09-07)

**Note:** Version bump only for package @microlink/mcp

## [2.1.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.2...%40microlink%2Fmcp%402.1.3) (2026-08-31)

**Note:** Version bump only for package @microlink/mcp

## [2.1.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.1...%40microlink%2Fmcp%402.1.2) (2026-08-27)

**Note:** Version bump only for package @microlink/mcp

## [2.1.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.1.0...%40microlink%2Fmcp%402.1.1) (2026-08-25)

**Note:** Version bump only for package @microlink/mcp

## [2.1.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.9...%40microlink%2Fmcp%402.1.0) (2026-08-25)

### Features

* **search:** expose page to match the API ([#24](https://github.com/microlinkhq/microlink/issues/24)) ([a6da33a](https://github.com/microlinkhq/microlink/commit/a6da33a9538dbeaf7eb168126a34818c7e5ed782))

## [2.0.9](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.8...%40microlink%2Fmcp%402.0.9) (2026-08-25)

**Note:** Version bump only for package @microlink/mcp

## [2.0.8](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.7...%40microlink%2Fmcp%402.0.8) (2026-08-25)

**Note:** Version bump only for package @microlink/mcp

## [2.0.7](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.6...%40microlink%2Fmcp%402.0.7) (2026-08-24)

**Note:** Version bump only for package @microlink/mcp

## [2.0.6](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.5...%40microlink%2Fmcp%402.0.6) (2026-08-23)

**Note:** Version bump only for package @microlink/mcp

## [2.0.5](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.4...%40microlink%2Fmcp%402.0.5) (2026-08-23)

**Note:** Version bump only for package @microlink/mcp

## [2.0.4](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.3...%40microlink%2Fmcp%402.0.4) (2026-08-23)

**Note:** Version bump only for package @microlink/mcp

## [2.0.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.2...%40microlink%2Fmcp%402.0.3) (2026-08-20)

**Note:** Version bump only for package @microlink/mcp

## [2.0.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.1...%40microlink%2Fmcp%402.0.2) (2026-08-19)

**Note:** Version bump only for package @microlink/mcp

## [2.0.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%402.0.0...%40microlink%2Fmcp%402.0.1) (2026-08-05)

### Bug Fixes

* **mcp:** expose shared API query params on all URL tools ([#8](https://github.com/microlinkhq/microlink/issues/8)) ([7a7ccb0](https://github.com/microlinkhq/microlink/commit/7a7ccb064b63fcf6c6f7745544d90f4c5295d3bf))

## [2.0.0](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%401.1.3...%40microlink%2Fmcp%402.0.0) (2026-08-05)

### ⚠ BREAKING CHANGES

* @microlink/mql, @microlink/mcp and @microlink/function
  now require Node >= 24.

### Features

* require Node >= 24 across all packages ([fa6d0a7](https://github.com/microlinkhq/microlink/commit/fa6d0a7e025d4a6b13e041be79bbdca04a125ceb))

## [1.1.3](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%401.1.2...%40microlink%2Fmcp%401.1.3) (2026-08-03)

**Note:** Version bump only for package @microlink/mcp

## [1.1.2](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%401.1.1...%40microlink%2Fmcp%401.1.2) (2026-07-29)

**Note:** Version bump only for package @microlink/mcp

## [1.1.1](https://github.com/microlinkhq/microlink/compare/%40microlink%2Fmcp%401.1.0...%40microlink%2Fmcp%401.1.1) (2026-07-23)

**Note:** Version bump only for package @microlink/mcp

## 1.1.0 (2026-07-07)

### Features

* add @microlink/mcp package ([#3](https://github.com/microlinkhq/microlink/issues/3)) ([e4c7388](https://github.com/microlinkhq/microlink/commit/e4c738859575d10ed91d206d801e8060dbe65375))

## [1.0.0](https://github.com/microlinkhq/mcp/compare/v0.1.3...v1.0.0) (2026-06-30)
## 0.1.4 (2026-06-30)
## 0.1.3 (2026-06-30)
## 0.1.2 (2026-06-30)
## 0.1.1 (2026-06-30)
