# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [2.5.1](https://github.com/microlinkhq/microlink/compare/microlink.io%402.5.0...microlink.io%402.5.1) (2027-01-02)

### Bug Fixes

* **mql:** keep who answered when a 2xx body is not JSON ([#212](https://github.com/microlinkhq/microlink/issues/212)) ([b1dd80f](https://github.com/microlinkhq/microlink/commit/b1dd80fc10a96bc71f0322c6ed2539611a91b03a))

## [2.5.0](https://github.com/microlinkhq/microlink/compare/microlink.io%402.4.1...microlink.io%402.5.0) (2027-01-02)

### Features

* **mcp:** `ttl` in `microlink_crawl`, to keep a crawl for longer ([#210](https://github.com/microlinkhq/microlink/issues/210)) ([9da150e](https://github.com/microlinkhq/microlink/commit/9da150e21c221a5b5cb35dc91727b09515de976c)), closes [#209](https://github.com/microlinkhq/microlink/issues/209)

## [2.4.1](https://github.com/microlinkhq/microlink/compare/microlink.io%402.4.0...microlink.io%402.4.1) (2027-01-02)

### Bug Fixes

* say that a crawl is kept for its `ttl` ([#208](https://github.com/microlinkhq/microlink/issues/208)) ([4c2736f](https://github.com/microlinkhq/microlink/commit/4c2736f7de58d88e6303d28afad9b4b28afff43c))

## [2.4.0](https://github.com/microlinkhq/microlink/compare/microlink.io%402.3.0...microlink.io%402.4.0) (2027-01-01)

### Features

* **core:** `depth` in `crawl`, to follow the links of the pages ([#205](https://github.com/microlinkhq/microlink/issues/205)) ([c45e096](https://github.com/microlinkhq/microlink/commit/c45e096d8f8dcf143570a666238d0d4903121fea))

## [2.3.0](https://github.com/microlinkhq/microlink/compare/microlink.io%402.2.0...microlink.io%402.3.0) (2026-12-31)

### Features

* **mcp:** `microlink_crawl`, many pages of a site in the background ([#200](https://github.com/microlinkhq/microlink/issues/200)) ([0db3087](https://github.com/microlinkhq/microlink/commit/0db3087468df380fea8c1528c323a363231b6608))

## [2.2.0](https://github.com/microlinkhq/microlink/compare/microlink.io%402.1.0...microlink.io%402.2.0) (2026-12-31)

### Features

* **core:** `crawl`, the same request on every page of a site ([#199](https://github.com/microlinkhq/microlink/issues/199)) ([960206f](https://github.com/microlinkhq/microlink/commit/960206febc51484cd1800ec97d3c7d303e888153))

## [2.1.0](https://github.com/microlinkhq/microlink/compare/microlink.io%402.0.1...microlink.io%402.1.0) (2026-12-30)

### Features

* `source` of a `sitemap`, which says when the site can have more pages ([#202](https://github.com/microlinkhq/microlink/issues/202)) ([d8f97ea](https://github.com/microlinkhq/microlink/commit/d8f97eac6878dfc60d394e7c17f2a9056c3ef032))

## [2.0.1](https://github.com/microlinkhq/microlink/compare/microlink.io%402.0.0...microlink.io%402.0.1) (2026-12-30)

**Note:** Version bump only for package microlink.io

## [2.0.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.22.0...microlink.io%402.0.0) (2026-12-30)

### ⚠ BREAKING CHANGES

* **core:** `microlink.io/recipes` has no `seo` `sitemap` recipe, no `SEO_SITEMAP_FUNCTION_CODE` and no `SEO_LIMITS.sitemapFiles`. Call `microlink.sitemap(url)` to list the pages of a site.

### Features

* **core:** remove the `seo` `sitemap` recipe ([#195](https://github.com/microlinkhq/microlink/issues/195)) ([8d7c273](https://github.com/microlinkhq/microlink/commit/8d7c273762da94460b840e4e2b88e26fce7d7624)), closes [#193](https://github.com/microlinkhq/microlink/issues/193)

## [1.22.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.21.0...microlink.io%401.22.0) (2026-12-29)

### Features

* give the sitemap errors their code in the types ([#192](https://github.com/microlinkhq/microlink/issues/192)) ([29d5b27](https://github.com/microlinkhq/microlink/commit/29d5b27ba3a68acc5b4b082f8d23b8bae9be9513))

## [1.21.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.20.1...microlink.io%401.21.0) (2026-12-29)

### Features

* **core:** add sitemap, every page of a site ([#189](https://github.com/microlinkhq/microlink/issues/189)) ([c95e5b3](https://github.com/microlinkhq/microlink/commit/c95e5b391790908f50bf70c49eea37e10f9f7e23)), closes [#187](https://github.com/microlinkhq/microlink/issues/187)

## [1.20.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.20.0...microlink.io%401.20.1) (2026-12-28)

### Bug Fixes

* ship the README in the npm tarball, with a new header ([#191](https://github.com/microlinkhq/microlink/issues/191)) ([c33a955](https://github.com/microlinkhq/microlink/commit/c33a955bdc880cdd38f80dbfa308caa26ba18424))

## [1.20.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.19.0...microlink.io%401.20.0) (2026-12-27)

### Features

* your own function as the type of a data rule ([#184](https://github.com/microlinkhq/microlink/issues/184)) ([8cc99d1](https://github.com/microlinkhq/microlink/commit/8cc99d13eee324b1f14329f4ff8bcb027a52cba7))

## [1.19.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.18.0...microlink.io%401.19.0) (2026-12-27)

### Features

* **search:** run a search in the background with detach ([#186](https://github.com/microlinkhq/microlink/issues/186)) ([f9517b9](https://github.com/microlinkhq/microlink/commit/f9517b9ce772bd8006ae2048a25ed8ead8ca805b)), closes [#185](https://github.com/microlinkhq/microlink/issues/185)

## [1.18.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.17.0...microlink.io%401.18.0) (2026-12-27)

### Features

* **core:** type the dedupe option of the image rule ([#181](https://github.com/microlinkhq/microlink/issues/181)) ([289cb80](https://github.com/microlinkhq/microlink/commit/289cb80796ce844b89c015c23702a4ae9217fc34)), closes [#177](https://github.com/microlinkhq/microlink/issues/177)

## [1.17.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.16.1...microlink.io%401.17.0) (2026-12-27)

### Features

* **google:** search by dates and domains ([#180](https://github.com/microlinkhq/microlink/issues/180)) ([611ff86](https://github.com/microlinkhq/microlink/commit/611ff868b10c64c9fcfc9ab88fda2a0f9401b4a8)), closes [#176](https://github.com/microlinkhq/microlink/issues/176)

## [1.16.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.16.0...microlink.io%401.16.1) (2026-12-27)

**Note:** Version bump only for package microlink.io

## [1.16.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.15.0...microlink.io%401.16.0) (2026-12-26)

### Features

* **core:** type the phone, price, enum, range and pattern rules ([#168](https://github.com/microlinkhq/microlink/issues/168)) ([c11311e](https://github.com/microlinkhq/microlink/commit/c11311ea508d4dda40ddeec5adc832bcb793e037)), closes [#158](https://github.com/microlinkhq/microlink/issues/158)

## [1.15.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.14.0...microlink.io%401.15.0) (2026-12-26)

### Features

* **core:** add phones, with one or several countries ([#167](https://github.com/microlinkhq/microlink/issues/167)) ([3b0ae24](https://github.com/microlinkhq/microlink/commit/3b0ae245d713e147e171a2bfb7ba2a2368b604de)), closes [#157](https://github.com/microlinkhq/microlink/issues/157)

## [1.14.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.13.0...microlink.io%401.14.0) (2026-12-26)

### Features

* **core:** add network, the data a page loads in the background ([#159](https://github.com/microlinkhq/microlink/issues/159)) ([94404cf](https://github.com/microlinkhq/microlink/commit/94404cf711dd3a8b981372a04d10bc50ba23e21b)), closes [#156](https://github.com/microlinkhq/microlink/issues/156)

## [1.13.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.12.1...microlink.io%401.13.0) (2026-12-22)

### Features

* site recipes in the SDK and a tool per site in the MCP server ([#147](https://github.com/microlinkhq/microlink/issues/147)) ([7ae20b6](https://github.com/microlinkhq/microlink/commit/7ae20b678da4388f704aa655983415471e6a6594))

## [1.12.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.12.0...microlink.io%401.12.1) (2026-12-21)

**Note:** Version bump only for package microlink.io

## [1.12.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.11.0...microlink.io%401.12.0) (2026-12-17)

### Features

* add the brand product to mql, the SDK, the CLI and the MCP server ([#122](https://github.com/microlinkhq/microlink/issues/122)) ([8c6d2d7](https://github.com/microlinkhq/microlink/commit/8c6d2d75e61140aed010e127741ad17815763e93))

## [1.11.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.10.1...microlink.io%401.11.0) (2026-12-15)

### Features

* **core:** microlink setup adds the remote MCP server, not only the skill ([#124](https://github.com/microlinkhq/microlink/issues/124)) ([141abd5](https://github.com/microlinkhq/microlink/commit/141abd511568aabc08bfed42a50f0be1b40884cf))

## [1.10.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.10.0...microlink.io%401.10.1) (2026-12-14)

### Bug Fixes

* **mcp:** set annotations.title and link each tool's API docs ([#119](https://github.com/microlinkhq/microlink/issues/119)) ([10928e1](https://github.com/microlinkhq/microlink/commit/10928e1e5d560430c9b555bf223046a700f73b60))

## [1.10.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.9.0...microlink.io%401.10.0) (2026-12-13)

### Features

* **mcp:** options for hosting the server remotely ([#115](https://github.com/microlinkhq/microlink/issues/115)) ([7c4c7da](https://github.com/microlinkhq/microlink/commit/7c4c7da7796d9bdb9e0ccfb6b600b31afdf58c5d)), references [microlinkhq/gateway#579](https://github.com/microlinkhq/gateway/issues/579) [microlinkhq/skills#62](https://github.com/microlinkhq/skills/issues/62)

## [1.9.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.8.1...microlink.io%401.9.0) (2026-12-12)

### Features

* **mcp:** measure tool usage by tagging API requests ([#109](https://github.com/microlinkhq/microlink/issues/109)) ([84ad48a](https://github.com/microlinkhq/microlink/commit/84ad48a3f18d213ad43d8d220b72696d8e072fe3))

## [1.8.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.8.0...microlink.io%401.8.1) (2026-12-10)

### Bug Fixes

* **cli:** resolve the API key like the MCP server, saved login before MICROLINK_API_KEY ([#107](https://github.com/microlinkhq/microlink/issues/107)) ([50c40e1](https://github.com/microlinkhq/microlink/commit/50c40e1b25c11282b385a242d77cde4b3ebb8247))

## [1.8.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.7.0...microlink.io%401.8.0) (2026-12-09)

### Features

* **mcp:** get API keys from the dashboard with microlink_login ([#105](https://github.com/microlinkhq/microlink/issues/105)) ([1fd6d05](https://github.com/microlinkhq/microlink/commit/1fd6d055e90ee039987f5229eedfed1b95d60980))

## [1.7.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.6.0...microlink.io%401.7.0) (2026-12-07)

### Features

* **markdown:** chunk option for embeddings ([#104](https://github.com/microlinkhq/microlink/issues/104)) ([711844e](https://github.com/microlinkhq/microlink/commit/711844ed15e6e4994aa0b8b5a8ce4a03b6faa2eb))

## [1.6.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.5.1...microlink.io%401.6.0) (2026-12-06)

### Features

* accept webp as screenshot.type ([#103](https://github.com/microlinkhq/microlink/issues/103)) ([eaa5380](https://github.com/microlinkhq/microlink/commit/eaa5380342d936b754feb3a85970788343e54cbb))

## [1.5.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.5.0...microlink.io%401.5.1) (2026-12-06)

**Note:** Version bump only for package microlink.io

## [1.5.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.4.1...microlink.io%401.5.0) (2026-12-04)

### Features

* support `detach.webhook` ([#101](https://github.com/microlinkhq/microlink/issues/101)) ([da5acb1](https://github.com/microlinkhq/microlink/commit/da5acb14200bcfffe9e15c25c77e1e26c6cd2bf3))

## [1.4.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.4.0...microlink.io%401.4.1) (2026-12-04)

**Note:** Version bump only for package microlink.io

## [1.4.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.3.0...microlink.io%401.4.0) (2026-12-04)

### Features

* pass Chromium PDF header and footer options through ([#99](https://github.com/microlinkhq/microlink/issues/99)) ([571388f](https://github.com/microlinkhq/microlink/commit/571388f9da6c4adf1ff172c94db40b4f7e0df397))

## [1.3.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.2.1...microlink.io%401.3.0) (2026-12-04)

### Features

* **markdown:** exclude, toc, images and links options ([#98](https://github.com/microlinkhq/microlink/issues/98)) ([a0ed8ba](https://github.com/microlinkhq/microlink/commit/a0ed8ba5419d49c06e49f8c9a48093902fdb7ef7))

## [1.2.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.2.0...microlink.io%401.2.1) (2026-12-03)

**Note:** Version bump only for package microlink.io

## [1.2.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.7...microlink.io%401.2.0) (2026-12-03)

### Features

* support detach in mql, the SDK, function, CLI and MCP ([#94](https://github.com/microlinkhq/microlink/issues/94)) ([1af0994](https://github.com/microlinkhq/microlink/commit/1af0994747dff6eb10cf9ca81765c7b4e959781c))

## [1.1.7](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.6...microlink.io%401.1.7) (2026-11-18)

### Bug Fixes

* **mcp,core:** accept connect tokens only from the dashboard origin ([#90](https://github.com/microlinkhq/microlink/issues/90)) ([85ed467](https://github.com/microlinkhq/microlink/commit/85ed467ef0b5aff0931dafcec441c3cbf9c8fb61))

## [1.1.6](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.5...microlink.io%401.1.6) (2026-11-16)

**Note:** Version bump only for package microlink.io

## [1.1.5](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.4...microlink.io%401.1.5) (2026-11-07)

**Note:** Version bump only for package microlink.io

## [1.1.4](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.3...microlink.io%401.1.4) (2026-10-31)

**Note:** Version bump only for package microlink.io

## [1.1.3](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.2...microlink.io%401.1.3) (2026-10-29)

### Bug Fixes

* **types:** make puppeteer-core an optional peer for Page typing ([#83](https://github.com/microlinkhq/microlink/issues/83)) ([f9d1fa0](https://github.com/microlinkhq/microlink/commit/f9d1fa086430962295becd268d6ca74b00ccd856))

## [1.1.2](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.1...microlink.io%401.1.2) (2026-10-29)

**Note:** Version bump only for package microlink.io

## [1.1.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.1.0...microlink.io%401.1.1) (2026-10-29)

### Bug Fixes

* **types:** describe the CommonJS export with export = ([#81](https://github.com/microlinkhq/microlink/issues/81)) ([8ea5b31](https://github.com/microlinkhq/microlink/commit/8ea5b314ec4317120da328a1643939a49ae9193c))

## [1.1.0](https://github.com/microlinkhq/microlink/compare/microlink.io%401.0.4...microlink.io%401.1.0) (2026-10-27)

### Features

* **core:** add raw request and apiUrl to the client ([#80](https://github.com/microlinkhq/microlink/issues/80)) ([0c261c6](https://github.com/microlinkhq/microlink/commit/0c261c6b3f360af589022056c95a772a44d43bbf))

## [1.0.4](https://github.com/microlinkhq/microlink/compare/microlink.io%401.0.3...microlink.io%401.0.4) (2026-10-26)

**Note:** Version bump only for package microlink.io

## [1.0.3](https://github.com/microlinkhq/microlink/compare/microlink.io%401.0.2...microlink.io%401.0.3) (2026-10-26)

**Note:** Version bump only for package microlink.io

## [1.0.2](https://github.com/microlinkhq/microlink/compare/microlink.io%401.0.1...microlink.io%401.0.2) (2026-10-01)

**Note:** Version bump only for package microlink.io

## [1.0.1](https://github.com/microlinkhq/microlink/compare/microlink.io%401.0.0...microlink.io%401.0.1) (2026-09-28)

**Note:** Version bump only for package microlink.io

## [1.0.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.17.0...microlink.io%401.0.0) (2026-09-26)

**Note:** Version bump only for package microlink.io

## [0.17.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.16.0...microlink.io%400.17.0) (2026-09-26)

### Features

* **core:** add setup to install the Microlink skill ([#71](https://github.com/microlinkhq/microlink/issues/71)) ([9a69844](https://github.com/microlinkhq/microlink/commit/9a6984489995e173272029d2d3b235227a002be6))

## [0.16.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.15.0...microlink.io%400.16.0) (2026-09-20)

### Features

* **core:** ship puppeteer-core types ([#67](https://github.com/microlinkhq/microlink/issues/67)) ([0f1dbdc](https://github.com/microlinkhq/microlink/commit/0f1dbdc8af5ad8a88b30f7b25b9d0264f47106c7))

## [0.15.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.14.0...microlink.io%400.15.0) (2026-09-20)

### Features

* **core:** re-export puppeteer Page types ([#66](https://github.com/microlinkhq/microlink/issues/66)) ([1d408a9](https://github.com/microlinkhq/microlink/commit/1d408a968c2ad8cc27d2b670a543ec41efd0f9cd))

## [0.14.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.13.1...microlink.io%400.14.0) (2026-09-20)

### Features

* **core:** type page.metadata and page.extract ([#65](https://github.com/microlinkhq/microlink/issues/65)) ([c12d8bf](https://github.com/microlinkhq/microlink/commit/c12d8bf1caa995dd1a24518867e1a63f71c0619d))

## [0.13.1](https://github.com/microlinkhq/microlink/compare/microlink.io%400.13.0...microlink.io%400.13.1) (2026-09-17)

**Note:** Version bump only for package microlink.io

## [0.13.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.12.0...microlink.io%400.13.0) (2026-09-17)

### Features

* expose product docs through MCP ([#60](https://github.com/microlinkhq/microlink/issues/60)) ([cb414bb](https://github.com/microlinkhq/microlink/commit/cb414bb2ceae26abe59416bb97b4719a87e71d45))

## [0.12.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.11.0...microlink.io%400.12.0) (2026-09-17)

### Features

* **cli:** add buy command ([#59](https://github.com/microlinkhq/microlink/issues/59)) ([61ce1ec](https://github.com/microlinkhq/microlink/commit/61ce1ec519f4bb01717212d6a877f49bfb3fd834))

## [0.11.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.10.5...microlink.io%400.11.0) (2026-09-17)

### Features

* **function:** type page, url, and headers on function args ([#62](https://github.com/microlinkhq/microlink/issues/62)) ([de12223](https://github.com/microlinkhq/microlink/commit/de12223fb26618849f99271ee545dff79be4352c))

## [0.10.5](https://github.com/microlinkhq/microlink/compare/microlink.io%400.10.4...microlink.io%400.10.5) (2026-09-16)

**Note:** Version bump only for package microlink.io

## [0.10.4](https://github.com/microlinkhq/microlink/compare/microlink.io%400.10.3...microlink.io%400.10.4) (2026-09-13)

### Bug Fixes

* **core:** respect an explicit meta option in extract ([#50](https://github.com/microlinkhq/microlink/issues/50)) ([8cf3372](https://github.com/microlinkhq/microlink/commit/8cf33727a8be8cf425a8450f1825b4eaa03369a0))

## [0.10.3](https://github.com/microlinkhq/microlink/compare/microlink.io%400.10.2...microlink.io%400.10.3) (2026-09-12)

### Bug Fixes

* **core:** markdown, html and text return string | null ([#48](https://github.com/microlinkhq/microlink/issues/48)) ([f1792c2](https://github.com/microlinkhq/microlink/commit/f1792c2558271646f3a6bcb7de3da3449af221cb))

## [0.10.2](https://github.com/microlinkhq/microlink/compare/microlink.io%400.10.1...microlink.io%400.10.2) (2026-09-12)

### Bug Fixes

* **core:** logo, video and audio return Asset | null ([#46](https://github.com/microlinkhq/microlink/issues/46)) ([62c7d8b](https://github.com/microlinkhq/microlink/commit/62c7d8b5af06123521fb50a398724768bf034940))

## [0.10.1](https://github.com/microlinkhq/microlink/compare/microlink.io%400.10.0...microlink.io%400.10.1) (2026-09-11)

**Note:** Version bump only for package microlink.io

## [0.10.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.9.2...microlink.io%400.10.0) (2026-09-08)

### Features

* **cli:** add <product> docs ([#37](https://github.com/microlinkhq/microlink/issues/37)) ([f3bd9e0](https://github.com/microlinkhq/microlink/commit/f3bd9e059a776be72e34ee5940fde7a4c35fe7ac))

## [0.9.2](https://github.com/microlinkhq/microlink/compare/microlink.io%400.9.1...microlink.io%400.9.2) (2026-09-08)

### Bug Fixes

* **cli:** read x-content-length when Content-Length is missing ([#36](https://github.com/microlinkhq/microlink/issues/36)) ([8108df7](https://github.com/microlinkhq/microlink/commit/8108df74ac7fc2eff58e0126a578eb85b399c625))

## [0.9.1](https://github.com/microlinkhq/microlink/compare/microlink.io%400.9.0...microlink.io%400.9.1) (2026-09-08)

**Note:** Version bump only for package microlink.io

## [0.9.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.8.0...microlink.io%400.9.0) (2026-09-08)

### ⚠ BREAKING CHANGES

* `microlink.run()` and `microlink run` are gone.
  Use `microlink.function()` / `microlink function`.

### Features

* rename run to function ([#34](https://github.com/microlinkhq/microlink/issues/34))

## [0.8.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.7.0...microlink.io%400.8.0) (2026-09-08)

### Features

* **cli:** add help command ([#33](https://github.com/microlinkhq/microlink/issues/33)) ([d673f8e](https://github.com/microlinkhq/microlink/commit/d673f8ec819b9ffc4d206734a63c71dfa8a8f2ac))

## [0.7.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.6.0...microlink.io%400.7.0) (2026-09-07)

### Features

* **cli:** export run() for embedding ([#32](https://github.com/microlinkhq/microlink/issues/32)) ([0c40c82](https://github.com/microlinkhq/microlink/commit/0c40c82863562a95b23447f4daf0458b4295bae4))

### Bug Fixes

* **cli:** space key picker from opening url ([#31](https://github.com/microlinkhq/microlink/issues/31)) ([1c13953](https://github.com/microlinkhq/microlink/commit/1c1395312f4cf8bc3b93e045fa884d1ebaccba82))

## [0.6.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.5.2...microlink.io%400.6.0) (2026-08-31)

### Features

* type proxy as url or location ([#30](https://github.com/microlinkhq/microlink/issues/30)) ([a39ab0f](https://github.com/microlinkhq/microlink/commit/a39ab0f128ea285be45834d60071ddd08e862bc0))

## [0.5.2](https://github.com/microlinkhq/microlink/compare/microlink.io%400.5.1...microlink.io%400.5.2) (2026-08-27)

### Bug Fixes

* **cli:** report search footer size ([#29](https://github.com/microlinkhq/microlink/issues/29)) ([b0d6bfb](https://github.com/microlinkhq/microlink/commit/b0d6bfb5949095f51e292dd1b0c721786ddb0425))

## [0.5.1](https://github.com/microlinkhq/microlink/compare/microlink.io%400.5.0...microlink.io%400.5.1) (2026-08-25)

### Bug Fixes

* **cli:** accept urls without a protocol ([#28](https://github.com/microlinkhq/microlink/issues/28)) ([6a4bba3](https://github.com/microlinkhq/microlink/commit/6a4bba3dfd41dda8d9861067ef447cede43f0cf3))

## [0.5.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.4.0...microlink.io%400.5.0) (2026-08-25)

### Features

* **search:** expose page to match the API ([#24](https://github.com/microlinkhq/microlink/issues/24)) ([a6da33a](https://github.com/microlinkhq/microlink/commit/a6da33a9538dbeaf7eb168126a34818c7e5ed782))

### Bug Fixes

* **cli:** fail cleanly on invalid extract --data ([#25](https://github.com/microlinkhq/microlink/issues/25)) ([c8ac889](https://github.com/microlinkhq/microlink/commit/c8ac889534815ab3ea7b0bc2cc966e6e05ed1469))

## [0.4.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.3.0...microlink.io%400.4.0) (2026-08-25)

### Features

* **cli:** add login and logout ([#23](https://github.com/microlinkhq/microlink/issues/23)) ([352fe0e](https://github.com/microlinkhq/microlink/commit/352fe0e5d7f54f5858212dc64e9afc91d89b76af))

## [0.3.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.2.3...microlink.io%400.3.0) (2026-08-25)

### Features

* **cli:** add search --html and --markdown ([#22](https://github.com/microlinkhq/microlink/issues/22)) ([9f6070a](https://github.com/microlinkhq/microlink/commit/9f6070a1a5d786cbc2aab1b8b99a8ccd196a2e8d))

## [0.2.3](https://github.com/microlinkhq/microlink/compare/microlink.io%400.2.2...microlink.io%400.2.3) (2026-08-24)

### Bug Fixes

* report the real reason behind a failed request ([#21](https://github.com/microlinkhq/microlink/issues/21)) ([5c7e618](https://github.com/microlinkhq/microlink/commit/5c7e61885425321e11a9c089ac879a4a69f74a63))

## [0.2.2](https://github.com/microlinkhq/microlink/compare/microlink.io%400.2.1...microlink.io%400.2.2) (2026-08-23)

### Bug Fixes

* **core:** make npx microlink.io run the cli ([#20](https://github.com/microlinkhq/microlink/issues/20)) ([0cff8ec](https://github.com/microlinkhq/microlink/commit/0cff8ecb1639452930f5817fdc13fd2f05f153a3))

## [0.2.1](https://github.com/microlinkhq/microlink/compare/microlink.io%400.2.0...microlink.io%400.2.1) (2026-08-23)

**Note:** Version bump only for package microlink.io

## [0.2.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.1.1...microlink.io%400.2.0) (2026-08-23)

### Features

* **cli:** add --endpoint and HTTP headers ([#16](https://github.com/microlinkhq/microlink/issues/16)) ([8a28bea](https://github.com/microlinkhq/microlink/commit/8a28bea3b92ffb06d5f97d2bf0100ba1e1844de3))

## [0.1.1](https://github.com/microlinkhq/microlink/compare/microlink.io%400.1.0...microlink.io%400.1.1) (2026-08-20)

**Note:** Version bump only for package microlink.io

## [0.1.0](https://github.com/microlinkhq/microlink/compare/microlink.io%400.0.5...microlink.io%400.1.0) (2026-08-19)

### Features

* **cli:** treat bare url as metadata ([#10](https://github.com/microlinkhq/microlink/issues/10)) ([d179741](https://github.com/microlinkhq/microlink/commit/d1797419694d88df2f90c6f41eca17128b915674))

## [0.0.5](https://github.com/microlinkhq/microlink/compare/microlink.io%400.0.4...microlink.io%400.0.5) (2026-08-05)

### Bug Fixes

* **mcp:** expose shared API query params on all URL tools ([#8](https://github.com/microlinkhq/microlink/issues/8)) ([7a7ccb0](https://github.com/microlinkhq/microlink/commit/7a7ccb064b63fcf6c6f7745544d90f4c5295d3bf))

## [0.0.4](https://github.com/microlinkhq/microlink/compare/microlink.io%400.0.3...microlink.io%400.0.4) (2026-08-05)

**Note:** Version bump only for package microlink.io

## [0.0.3](https://github.com/microlinkhq/microlink/compare/microlink.io%400.0.2...microlink.io%400.0.3) (2026-07-29)

**Note:** Version bump only for package microlink.io

## [0.0.2](https://github.com/microlinkhq/microlink/compare/microlink.io%400.0.1...microlink.io%400.0.2) (2026-07-23)

**Note:** Version bump only for package microlink.io

## 0.0.1 (2026-07-07)

**Note:** Version bump only for package microlink.io
