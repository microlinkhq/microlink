# @microlink/integrations

The setup instructions an AI agent follows to connect to Microlink's remote MCP server (`https://mcp.microlink.io`), one page per client, and the evals that prove agents follow them.

This package is the source of truth. microlink.io renders it on [microlink.io/integrations](https://microlink.io/integrations): its build fetches `integrations.json` from this repository's `master` branch, the same way it fetches the skills.

## What is here

| Path | Holds |
|---|---|
| `src/setup.js` | The server URL, the setup prompt a person pastes and every install command or link |
| `src/clients.js` | Each client's agent steps (`agent`) and notes |
| `src/listing.js` | What Microlink does, what it can access and what the person needs |
| `src/agent-copy.md` | The text an agent reads, as one template. Every page shares it; a client fills only `{{PAGE_URL}}` and `{{SETUP}}` |
| `src/copy.js` | Fills the template for a client page (`copyFor(id)`) and the hub (`hubCopy()`) |
| `integrations.json` | The built manifest microlink.io fetches: the listing, plus every client's ready-to-render copy |
| `evals/` | The agent evals ([evals/README.md](evals/README.md)) |

## Change the instructions

1. Edit `src/agent-copy.md` for text every page shares, or a client's `agent` steps in `src/clients.js` for its setup step.
2. Run `pnpm build` to regenerate `integrations.json`. `pnpm test` fails until the committed file matches the source.
3. Run `pnpm eval` before merging a change an agent reads.

After the change merges, the next microlink.io build picks it up.
