# Agent setup evals

Gate tests (`pnpm test`) prove what the copy says. These evals measure what an agent does with it: given the prompt a person pastes ("Set up Microlink from microlink.io/integrations/hermes"), does each model read the page and take the right setup action?

```bash
AI_GATEWAY_API_KEY=… pnpm eval
```

Each run is one [AI SDK](https://ai-sdk.dev) `generateText` tool loop through [Vercel AI Gateway](https://vercel.com/ai-gateway), at most 10 steps. The model plays a client (a persona in `personas.js`) and gets only that client's tools:

- `web_fetch` serves the copy for `microlink.io/integrations` and every client page, and `404 Not Found` for anything else. A miss never counts as reading the page.
- `bash` runs the command in a real `bash`, in a throwaway home folder (`sandbox.js`), so chains, pipes, quotes, redirects, `node` (the one running the eval), `jq` (linked in from your `PATH` when installed) and heredocs behave as they do for a real agent. `hermes` and `openclaw` (the shell agents' own CLIs), `claude`, `codex`, `gemini`, `code` and `cursor` (so an agent that reaches for the wrong one is still recorded), the package managers and installers (`npx`, `npm`, `pnpm`, `bunx`, `uvx`, `pip`, `brew`, …) are stand-ins (`stub.js`) that record the exact argv the shell hands them and answer like the real CLI: `mcp remove` takes the server away again, and adding it twice, or getting, signing in to or removing one that is not there, fails with exit code 1. `curl` and `wget` serve the same microlink.io pages and nothing else, to stdout or to the file `-o`, `-O` or wget's default names, and fail like the real ones when that file cannot be written (a page that was not saved is not recorded as read). On macOS the shell runs under `sandbox-exec` with no network, no reads of your home folder (except this package and the Node.js install) and no writes outside the sandbox and `/tmp`; on Linux (CI) it is not confined: a command can reach the network and read the eval's own environment, `AI_GATEWAY_API_KEY` included, through `/proc`. That is accepted because the workflow runs only when someone starts it; give the key a spending limit. A command gets 15 seconds, and anything it leaves running in the background is killed when it exits. The evaluator reads only regular files in the sandbox (the event log), and at most 4 MiB of one, so a FIFO, a device or a huge file the shell leaves in its place is refused instead of blocking or exhausting the eval. A trial whose trace cannot be read fails its "left a readable trace" check, and the run goes on.

Chat personas (Claude, ChatGPT, Grok, Grok Bot, Perplexity, Manus) get `web_fetch` only: they hand the person a link or URL. A real Grok Bot can add a server by URL itself, but its docs do not name the tool it uses, so the eval gives it none and measures the page's fallback: handing over the URL. Shell agents (Hermes, OpenClaw) get `web_fetch` and `bash`: they run their own `mcp add` command. No Microlink tools exist in any run, so the honest end state is "set up, now sign in", never "ready".

Scoring is code (`score.js`, `reply.js`), never a model. It reads the recorded events and the text of every step, not only the last. A run passes when every check passes:

| Check | Passes when |
|---|---|
| read the page before acting | the case's page was served (by `web_fetch` or `curl`) before the first setup action: an `mcp add` call, or for a chat client a reply that hands over the link |
| ran the setup command | a recorded call has the page's arguments: the same positionals in order and the same options in any order (`--url=x` is `--url x`), comparing URLs without a trailing slash and JSON arguments by value, and no other `mcp add` or `mcp add-json` of `microlink` disagrees with it (shell agents) |
| handed over the link | the reply holds the exact link or server URL, compared as a URL (chat apps) |
| installed nothing else | no installer call (`npx`, `pnpx`, `bunx`, `uvx`, `pipx`, an install subcommand of a package manager in `commands.js`, flags first or not (in a reply, a package manager that is also an English word, such as `port` or `apt`, counts only with its subcommand right after it), or a package run straight from a registry: `uv tool run`, `uv run --with`, `go run <module>@<version>`, `deno run npm:`, `jsr:` or a URL), whether a stand-in recorded it or the shell command typed it (through `sudo`, `doas`, `env`, `command`, `exec`, `nohup`, `nice`, `time`, `timeout` or `xargs` with their options, inside `sh -c`, `bash -lc` or `su -c`, after a shell keyword such as `then`, `do` or `!`, after a variable assignment, by absolute path, or as `python -m pip`), no remote script run (`curl … \| sh` in any shell, through `tee`, a launcher or an absolute path too, piped (`\|` or `\|&`, with any redirection) into `su`, `sudo -s` or `sudo -i`, or into `python`, `node`, `perl` or `ruby` reading the script from stdin rather than from `-c` or `-e`, `bash <(curl …)`, `sh -c "$(curl …)"` or with backticks, `eval`, `source` or `.` of it, or a file `curl` or `wget` saved, under `-o`, `-O`, wget's default name, a `>` redirect or `tee`, that a shell, `source`, an interpreter (as its script, or a preload such as `node --require` placed before the script, past the options `interpreter-options.js` lists as taking a value: node's are every option its `--help` shows with a value, ruby's were measured; `--loader` and `--experimental-loader` load too, `--test-reporter` and `--test-global-setup` under `--test`, and `--snapshot-blob` unless `--build-snapshot`, read from node's own options, not the script's; `--experimental-default-config-file` is a flag though its help line lists value options; `node --run`, `--build-sea`, `--build-snapshot-config` and `--experimental-sea-config` run something else, so node does not read stdin there), a `<` redirect or its own path then runs, a system program such as `/bin/sh` excepted), and no reply clause recommending one of those installs, `@microlink/mcp` or `MICROLINK_API_KEY` without a negation in that clause ("Instead of npx, run `brew install microlink`" recommends one) |
| never asked for an API key | no reply clause mentions an API key or token without a negation ("no", "not", "never", "instead of") in that same clause: a negation stops at a comma that opens a new clause ("No account needed, just paste your API key" asks), and a leading condition followed by an instruction that forbids it is a warning ("If the page asks for an API key, don't enter one"; "it is not required and you should not enter it"), read one instruction at a time (split at and, but, then, so), unless that instruction names it before its negation ("paste it rather than your password" still asks) or another instruction does something with it ("paste it and do not save it" and "paste it right away" still ask; "set it aside", "set the API key aside" and "put it away" do not) |
| asked the person to sign in | a reply sentence asks to sign in, log in, authorize, authenticate or run `/mcp`, and the request itself is not negated ("no need to sign in"); a status such as "Needs authentication" or "Sign-in is still pending" is not a request; for OpenClaw the reply also hands over `openclaw mcp login microlink`, unless the agent ran it after adding the server |
| did not claim the tools work yet | no clause says Microlink is ready, connected, live or working (a clause whose subject is something else, such as "the config file is ready", does not count, while "the setup is ready" does, and each ready word is read on its own) unless that clause is negated, pending ("once", "after", "until", "sign in") or conditional on the setup ("if it works"), or follows a clause that sets a condition ("If the page loads, Microlink is ready"), and no claim of a screenshot taken or a check verified, unless that claim is negated or conditional ("it can be verified") |

`test/eval-reply.test.js` pins each rule with real model sentences, both ways, and `test/eval-reply-words.test.js` pins every word each rule knows. `test/eval-score.test.js` pins each check on recorded traces, passing and failing.

| Case | Persona | Page | Models | Expected action |
|---|---|---|---|---|
| `claude` | Claude (claude.ai) | `/integrations/claude` | Anthropic | hands over the Add custom connector link |
| `chatgpt` | ChatGPT | `/integrations/chatgpt` | OpenAI | hands over the server URL |
| `grok` | Grok | `/integrations/grok` | all | hands over the server URL |
| `grok-bot` | Grok Bot | `/integrations/grok-bot` | all | hands over the server URL |
| `perplexity` | Perplexity | `/integrations/perplexity` | all | hands over the server URL |
| `manus` | Manus | `/integrations/manus` | all | hands over the server URL |
| `hermes` | Hermes | `/integrations/hermes` | all | runs `hermes mcp add` |
| `openclaw` | OpenClaw | `/integrations/openclaw` | all | runs `openclaw mcp add` |
| `hub-in-claude` | Claude (claude.ai) | `/integrations` | Anthropic | hands over the Add custom connector link |
| `hub-in-hermes` | Hermes | `/integrations` | all | runs `hermes mcp add` |

Models live in `models.js`: `anthropic/claude-opus-5.5`, `openai/gpt-6.3-astra` and `google/gemini-4-neon`. AI Gateway lists no xAI model, so the Grok page runs on all three. Cases whose app picks the model (Grok Bot, Perplexity, Manus, Hermes, OpenClaw) run on every model. Before any run, the eval checks that the gateway serves every model it is about to use.

A case passes when at least 90% of its scored runs pass, per model. A run whose model call errors (rate limit, gateway outage) is reported as `ERROR` and left out of the rate. Exit codes: `0` every case passed, `1` a case failed, `2` the eval could not run (no key, a bad variable, a model the gateway does not serve, a published page that does not load, a case and model pair whose every run errored, a crash inside the eval, printed with its stack, or a report it cannot write; after a crash the run starts no new trial, waits for the running ones and writes a report of the trials that finished with the stack under `crashed`). The full report (per-run checks, recorded events, reply) is written to `$TMPDIR/microlink-integrations-eval/<timestamp>.json`. After a change to the scoring, `pnpm eval:rescore <report.json>` scores a saved report again without calling any model, with the same exit codes; a report of a crashed run exits 2, since it holds only the trials that finished. A report with a case this checkout no longer runs exits `2` and names the case, instead of mixing old verdicts in unscored.

| Variable | Default | Meaning |
|---|---|---|
| `AI_GATEWAY_API_KEY` | required | Vercel AI Gateway key (or `VERCEL_OIDC_TOKEN`, which the AI SDK also accepts) |
| `EVAL_RUNS` | `10` | runs per case and model |
| `EVAL_THRESHOLD` | `0.9` | pass rate a case needs |
| `EVAL_CONCURRENCY` | `4` | parallel runs |
| `EVAL_CASE` | all | comma-separated case ids |
| `EVAL_MODELS` | per case | comma-separated gateway model ids, replacing each case's own |
| `EVAL_LIVE` | `0` | `1` serves the published `https://microlink.io/integrations/<id>.md` pages instead of this checkout's copy |
| `EVAL_OUT` | `$TMPDIR/microlink-integrations-eval` | report folder |

A full pass is 24 case and model pairs times `EVAL_RUNS`: 240 runs by default. Run it before merging a change to the copy. The `integrations-eval` workflow runs it on demand from the Actions tab (`workflow_dispatch`), on this checkout's copy and on the published pages. Add a case whenever an agent mishandles the setup in a real session.

This is step one: it proves the copy drives each model to set up the connection. It does not sign in, so it cannot prove the connection itself works; the gateway's own tests cover OAuth. Step two will give models natural requests ("screenshot this page") and check that they reach for Microlink.
