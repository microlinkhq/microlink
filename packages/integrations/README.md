# @microlink/integrations

The setup instructions an AI agent follows to connect to Microlink's remote MCP server (`https://mcp.microlink.io`), one page per client, and the evals that prove agents follow them.

This package is the source of truth for the copy on [microlink.io/integrations](https://microlink.io/integrations). `integrations.json` is built for microlink.io to fetch from this repository's `master` branch, the same way it fetches the skills. Until microlinkhq/www reads it, its `src/helpers/agent-copy.js` holds a copy of this text: change both together, and `EVAL_LIVE=1 pnpm eval` measures the published one.

## What is here

| Path | Holds |
|---|---|
| `src/setup.js` | The server URL, the setup prompt a person pastes and every install command or link |
| `src/clients.js` | Each client's agent steps (`agent`) and notes |
| `src/listing.js` | What Microlink does, what it can access and what the person needs |
| `src/agent-copy.md` | The text an agent reads, as one template. Every page shares it; a client fills only `{{PAGE_URL}}` and `{{SETUP}}` |
| `src/copy.js` | Fills the template for a client page (`copyFor(id)`) and the hub (`hubCopy()`) |
| `src/manifest.js` | The manifest's shape (`version`, `mcpServerUrl`, `listing`, `hub`, `clients`), the contract microlink.io reads |
| `src/index.js` | The package entry: everything in `setup.js`, `listing.js`, `clients.js` and `copy.js` |
| `scripts/build.js` | Writes `integrations.json` from `src/manifest.js` (`pnpm build`) |
| `integrations.json` | The built manifest microlink.io fetches: the listing, plus every client's ready-to-render copy |
| `test/` | The gate tests (`pnpm test`), including the check that `integrations.json` matches the source |
| `evals/` | The agent evals ([evals/README.md](evals/README.md)) |

## Change the instructions

1. Edit `src/agent-copy.md` for text every page shares, or a client's `agent` steps in `src/clients.js` for its setup step.
2. Run `pnpm build` to regenerate `integrations.json`. `pnpm test` fails until the committed file matches the source.
3. Run `pnpm eval` before merging a change an agent reads.

Once microlink.io fetches `integrations.json`, its next build picks the change up after it merges.
