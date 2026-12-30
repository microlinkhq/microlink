# Agents

Product docs for agents live in [microlinkhq/skills](https://github.com/microlinkhq/skills). **`microlink/SKILL.md` is the only entry point** — users add `microlinkhq/skills/microlink`. That skill opens companions when needed; do not ship them as separate products.

When a change here would change how an agent calls Microlink, update the matching skill in the same effort (sibling checkout `../skills`, or a PR to that repo). Do not ship a removed or renamed API while the skill still documents the old one.

| Change in | Update |
| --- | --- |
| `packages/core`, `packages/function`, `packages/search`, root `README.md` | `microlink/SKILL.md` (keep the companion routing table current) |
| `packages/mcp` | `microlink-mcp/SKILL.md` and the "In the assistant" section of `microlink/SKILL.md` |
| HTTP query params, embed URLs, extract/function grammar | `microlink-api/SKILL.md`, `microlink-api/api-reference.md`, and the companion row in `microlink/SKILL.md` |

That includes product methods, options, return types (including nullability), CLI commands/flags, MCP tools/config/errors, auth, and plan limits.

## Integrations

`packages/integrations` is the source of truth for the setup instructions agents follow on [microlink.io/integrations](https://microlink.io/integrations). Its `integrations.json` is built for microlink.io to fetch from `master` at build time, so a change reaches the site on its next build after the merge, and `EVAL_LIVE=1 pnpm eval` measures the published copy.

- After any change under `packages/integrations/src`, run `pnpm build` there and commit `integrations.json`; `pnpm test` fails while they differ.
- Run `pnpm eval` (needs `AI_GATEWAY_API_KEY`) before merging a change an agent reads.
- The manifest's shape (`version`, `mcpServerUrl`, `listing`, `hub`, `clients[].{id,label,path,copy}`, `useCases[].{text,href}`) is the contract microlinkhq/www reads (`scripts/fetch-data/providers/fetch-integrations.js`, which refuses any `version` but the one it knows). A new field keeps `version`; renaming, removing or retyping one changes the shape only together with that repo, and bumps `version`.
- `src/use-cases.js` is the use cases list (`useCases`). Until microlinkhq/www reads it from the manifest, `src/components/pages/integrations/use-cases-data.js` there holds a copy: change both together.

## Temp folders in tests

A test makes temp folders only with `tempDir(prefix)` from `test/temp-dir.mjs`, never `mkdtemp` or `tmpdir`: the folder is removed when its process or worker thread ends, and one left by a killed or timed out run is removed by the next. `test/temp-dir.test.mjs` fails when a test names either.
