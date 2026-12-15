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

`packages/integrations` is the source of truth for the setup instructions agents follow on [microlink.io/integrations](https://microlink.io/integrations). microlink.io fetches its `integrations.json` from `master` at build time, so never edit that copy in microlinkhq/www.

- After any change under `packages/integrations/src`, run `pnpm build` there and commit `integrations.json`; `pnpm test` fails while they differ.
- Run `pnpm eval` (needs `AI_GATEWAY_API_KEY`) before merging a change an agent reads.
- The manifest's shape (`version`, `listing`, `hub`, `clients[].{id,label,path,copy}`) is a contract with microlinkhq/www: change it only together with that repo's `scripts/fetch-data/providers/fetch-integrations.js`, and bump `version`.
