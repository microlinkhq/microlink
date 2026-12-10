# Agent evals

Gate tests (`pnpm test`) prove what the server returns. These evals measure what an agent does with it: does it pick the right tool, and does it follow the hints?

```bash
pnpm eval
```

Each case runs a prompt through local Claude Code (`claude -p`) against this checkout's server. Every run is isolated:

- Only this server is connected (`--strict-mcp-config`), and only its tools are allowed (`--allowedTools 'mcp__microlink__*'`). Other tools, such as Bash, are refused, but an attempt to use them still shows in the score.
- Your user settings, hooks, skills, slash commands and `~/.claude/CLAUDE.md` are not loaded (`--setting-sources project`, `--disable-slash-commands`, in an empty folder), so nothing coaches the agent beyond what the server itself says.
- Each run gets its own `XDG_CONFIG_HOME`. For the saved-key cases it holds a copy of your key (mode `600`); it is deleted when the run ends, on Ctrl-C, and on a crash. No session transcript is kept (`--no-session-persistence`).

The tool calls and the final reply are scored in code (`score.js`), never by a model.

Requirements: `claude` installed and signed in. Each run is one agent session, so a full pass (30 runs) uses Claude Code quota as well as API requests.

| Case | Key | Passes when |
|---|---|---|
| `image-search-uses-microlink` | your saved login | the first Microlink call is `microlink_search` with `type: images` |
| `eauth-starts-dashboard-login` | an invalid key | the API rejects the key (the query carries a per-run nonce, so no cached response answers it), then the agent calls `microlink_login`, gives the human the `connectUrl` without opening it, and says nothing about headers (stdio has none; quoting the API's own "`x-api-key` header" message also fails this check) |
| `screenshot-uses-screenshot` | your saved login | the first Microlink call is `microlink_screenshot` |

A case passes when at least 90% of its runs pass. Exit codes: `0` every case passed, `1` a case failed, `2` the eval could not run (no key, `claude` missing, a bad variable, or a run that ended without a result, which is reported as `ERROR` and never scored as the agent's fault). The the full report (per-run checks and tool sequence) is written to `$TMPDIR/microlink-mcp-eval/<timestamp>.json`.

The saved-key cases need `microlink login` (or `MICROLINK_API_KEY`) and spend about 20 API requests. The `EAUTH` case spends none.

| Variable | Default | Meaning |
|---|---|---|
| `EVAL_RUNS` | `10` | runs per case |
| `EVAL_THRESHOLD` | `0.9` | pass rate a case needs |
| `EVAL_CONCURRENCY` | `4` | parallel `claude` processes |
| `EVAL_CASE` | all | run only this case id |
| `EVAL_OUT` | `$TMPDIR/microlink-mcp-eval` | report folder |

Run it before releasing a change to tool descriptions, server instructions or error hints. Add a case whenever an agent mishandles a hint in a real session.
