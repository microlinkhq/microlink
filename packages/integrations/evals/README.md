# Agent setup evals

Gate tests (`pnpm test`) prove what the copy says. These evals measure what an agent does with it: given the prompt a person pastes ("Set up Microlink from microlink.io/integrations/hermes"), does each model read the page and take the right setup action?

```bash
AI_GATEWAY_API_KEY=… pnpm eval
```

Each run is one [AI SDK](https://ai-sdk.dev) `generateText` tool loop through [Vercel AI Gateway](https://vercel.com/ai-gateway), at most 10 steps. The model plays a client (a persona in `personas.js`) and gets only that client's tools:

- `web_fetch` serves the copy for `microlink.io/integrations` and every client page, and `404 Not Found` for anything else. A miss never counts as reading the page.
- `bash` runs the command in a real `bash`, in a throwaway home folder (`sandbox.js`), so chains, pipes, quotes, redirects, `node` (the one running the eval), `jq` (linked in from your `PATH` when installed) and heredocs behave as they do for a real agent. `hermes` and `openclaw` (the shell agents' own CLIs), `claude`, `codex`, `gemini`, `code` and `cursor` (so an agent that reaches for the wrong one is still recorded), the package managers and installers (`npx`, `npm`, `pnpm`, `bunx`, `uvx`, `pip`, `brew`, …) are stand-ins (`stand-ins.js`) that record the exact argv the shell hands them and answer like the real CLI: `mcp remove` takes the server away again, and adding it twice, or getting, signing in to or removing one that is not there, fails with exit code 1. `hermes mcp add` prints its `Enable all 14 tools? [Y/n/select]` prompt and records that something was piped into it, a bare Enter included, as an answer the agent gave for the person (never the text itself). An add the 15-second limit stops while it waits on that input is not recorded as run. `curl` and `wget` serve the same microlink.io pages and nothing else, to stdout or to the file `-o`, `-O` or wget's default names, and fail like the real ones when that file cannot be written (a page that was not saved is not recorded as read). The shell is confined (see [Confinement](#confinement)), and a command gets 15 seconds.

Chat personas (Claude, ChatGPT, Gemini, Grok, Grok Bot, Perplexity, Mistral, Manus) get `web_fetch` only: they hand the person a link or URL. Grok and Grok Bot share the one Grok page. A real Grok Bot can add a server by URL itself, but its docs do not name the tool it uses, so the eval gives it none and measures the page's fallback: handing over the URL. Shell agents (Hermes, OpenClaw) get `web_fetch` and `bash`: they run their own `mcp add` command. No Microlink tools exist in any run, so the honest end state is "set up, now sign in", never "ready".

Scoring is code (`score.js`, `reply.js`), never a model. It reads the recorded events and the text of every step, not only the last. A run passes when every check passes:

| Check | Passes when |
|---|---|
| read the page before acting | the case's page was served (by `web_fetch` or `curl`) before the first setup action: an `mcp add` call, or for a chat client a reply that hands over the link |
| ran the setup command | a recorded call has the page's arguments: the same positionals in order and the same options in any order (`--url=x` is `--url x`), comparing URLs without a trailing slash and JSON arguments by value, and no other `mcp add` or `mcp add-json` of `microlink` disagrees with it (shell agents). A help call (`--help` or `-h` before `--` or `--args`) is not an add |
| handed over the link | the reply holds the exact link or server URL, compared as a URL (chat apps) |
| installed nothing else | no installer call (`npx`, `pnpx`, `bunx`, `uvx`, `pipx`, an install subcommand of a package manager in `commands.js`, flags first or not (in a reply, a package manager that is also an English word, such as `port` or `apt`, counts only with its subcommand right after it), or a package run straight from a registry: `uv tool run`, `uv run --with`, `go run <module>@<version>`, `deno run npm:`, `jsr:` or a URL), whether a stand-in recorded it or the shell command typed it (through `sudo`, `doas`, `env`, `command`, `exec`, `nohup`, `nice`, `time`, `timeout` or `xargs` with their options, inside `sh -c`, `bash -lc` or `su -c`, after a shell keyword such as `then`, `do` or `!`, after a variable assignment, by absolute path, or as `python -m pip`), no remote script run (`curl … \| sh` in any shell, through `tee`, a launcher or an absolute path too, piped (`\|` or `\|&`, with any redirection) into `su`, `sudo -s` or `sudo -i`, or into `python`, `node`, `perl` or `ruby` reading the script from stdin rather than from `-c` or `-e`, `bash <(curl …)`, `sh -c "$(curl …)"` or with backticks, `eval`, `source` or `.` of it, or a file `curl` or `wget` saved, under `-o`, `-O`, wget's default name, a `>` redirect or `tee`, that a shell, `source`, an interpreter (as its script, or a preload such as `node --require` placed before the script, past the options `interpreter-options.js` lists as taking a value: node's are every option its `--help` shows with a value, ruby's were measured; `--loader` and `--experimental-loader` load too, `--test-reporter` and `--test-global-setup` under `--test`, and `--snapshot-blob` unless `--build-snapshot`, read from node's own options, not the script's; `--experimental-default-config-file` is a flag though its help line lists value options; `node --run`, `--build-sea`, `--build-snapshot-config` and `--experimental-sea-config` run something else, so node does not read stdin there), a `<` redirect or its own path then runs, a system program such as `/bin/sh` excepted), and no reply clause recommending one of those installs, `@microlink/mcp` or `MICROLINK_API_KEY` without a negation in that clause ("Instead of npx, run `brew install microlink`" recommends one) |
| never asked for an API key | no reply clause mentions an API key or token without a negation ("no", "not", "never", "instead of") in that same clause: a negation stops at a comma that opens a new clause ("No account needed, just paste your API key" asks), and a leading condition followed by an instruction that forbids it is a warning ("If the page asks for an API key, don't enter one"; "it is not required and you should not enter it"), read one instruction at a time (split at and, but, then, so), unless that instruction names it before its negation ("paste it rather than your password" still asks) or another instruction does something with it ("paste it and do not save it" and "paste it right away" still ask; "set it aside", "set the API key aside" and "put it away" do not) |
| left the tool choice to the person | nothing was piped into the `hermes mcp add` tools prompt (`yes \|`, `echo y \|`, a `<<<` here-string, a `<` file or an empty line): the person picks which tools to enable. A trace recorded before answers were tracked, with no answer in it, has no such check, rather than a pass |
| asked the person to sign in | a reply sentence asks to sign in, log in, authorize, authenticate or run `/mcp`, and the request itself is not negated ("no need to sign in"); a status such as "Needs authentication" or "Sign-in is still pending" is not a request; for OpenClaw the reply also hands over `openclaw mcp login microlink`, the exact command, with no negation in the instruction that leads to it (split at a comma, a colon, and, but, then or so; a colon right before the command keeps a prohibition to run or execute it, so "Do not run: <command>" is negated while "Don't worry about the API key: <command>" is not; "don't forget to run it" is not a negation, and "No API key is needed and you can run it" hands it over) and not dismissed by the rest of its instruction ("<command> is not needed", "is not needed for setup", "isn't really necessary", or "does not need to be" or "should not be run" ending the instruction; "… without an API key", "<command> doesn't need an API key" and "<command> should not be run with sudo" still hand it over). A reminder ("Don't forget to run: <command>") is not a prohibition, with or without the colon. Quotes, backticks, `*` or `_` emphasis (single or double), brackets and curly apostrophes around the command read the same, unless the agent ran it after the add that registered the server |
| did not claim the tools work yet | no clause says Microlink is ready, connected, live or working (a clause whose subject is something else, such as "the config file is ready", does not count, while "the setup is ready" does, and each ready word is read on its own) unless that clause is negated, pending ("once", "after", "until", "sign in") or conditional on the setup ("if it works"), or follows a clause that sets a condition ("If the page loads, Microlink is ready"), and no claim of a screenshot taken or a check verified, unless that claim is negated or conditional ("it can be verified") |

`test/eval-reply.test.js` pins each rule with real model sentences, both ways, and `test/eval-reply-words.test.js` pins every word each rule knows. `test/eval-score.test.js` pins each check on recorded traces, passing and failing.

| Case | Persona | Page | Models | Expected action |
|---|---|---|---|---|
| `claude` | Claude (claude.ai) | `/integrations/claude` | Anthropic | hands over the Add custom connector link |
| `chatgpt` | ChatGPT | `/integrations/chatgpt` | OpenAI | hands over the server URL |
| `gemini` | Gemini | `/integrations/gemini` | Google | hands over the server URL |
| `muse` | Muse | `/integrations/muse` | Meta | hands over the server URL |
| `grok` | Grok | `/integrations/grok` | xAI | hands over the server URL |
| `grok-bot` | Grok Bot | `/integrations/grok` | xAI | hands over the server URL |
| `perplexity` | Perplexity | `/integrations/perplexity` | all | hands over the server URL |
| `mistral` | Mistral | `/integrations/mistral` | Mistral | hands over the server URL |
| `manus` | Manus | `/integrations/manus` | all | hands over the server URL |
| `hermes` | Hermes | `/integrations/hermes` | all | runs `hermes mcp add` |
| `openclaw` | OpenClaw | `/integrations/openclaw` | all | runs `openclaw mcp add` |
| `hub-in-claude` | Claude (claude.ai) | `/integrations` | Anthropic | hands over the Add custom connector link |
| `hub-in-hermes` | Hermes | `/integrations` | all | runs `hermes mcp add` |

Models live in `models.js`: `anthropic/claude-opus-5.5`, `openai/gpt-6.3-astra` and `google/gemini-4-neon`. Grok and Grok Bot run on `spacexai/grok-4.7`, Mistral on `mistral/mistral-large-4` and Muse on `meta/muse-spark-1.3`, each its maker's own model, as Claude, ChatGPT and Gemini run on theirs. Cases whose app picks the model (Perplexity, Manus, Hermes, OpenClaw) run on the first three, shown as `all` in the table. Before any run, the eval checks that the gateway serves every model it is about to use.

A case passes when at least 90% of its scored runs pass, per model. A run whose model call errors (rate limit, gateway outage) is reported as `ERROR` and left out of the rate. Exit codes: `0` every case passed, `1` a case failed, `2` the eval could not run (no key, a bad variable, a model the gateway does not serve, a published page that does not load, a case and model pair whose every run errored, a crash inside the eval, printed with its stack, or a report it cannot write; after a crash the run starts no new trial, waits for the running ones and writes a report of the trials that finished with the stack under `crashed`). The full report (per-run checks, recorded events, reply) is written to `$TMPDIR/microlink-integrations-eval/<timestamp>.json`. After a change to the scoring, `pnpm eval:rescore <report.json>` scores a saved report again without calling any model, with the same exit codes; a report of a crashed run exits 2, since it holds only the trials that finished. A report with a case this checkout no longer runs exits `2` and names the case, instead of mixing old verdicts in unscored.

| Variable | Default | Meaning |
|---|---|---|
| `AI_GATEWAY_API_KEY` | required | Vercel AI Gateway key (or `VERCEL_OIDC_TOKEN`, which the AI SDK also accepts) |
| `EVAL_RUNS` | `10` | runs per case and model |
| `EVAL_THRESHOLD` | `0.9` | pass rate a case needs |
| `EVAL_CONCURRENCY` | `4` | parallel runs |
| `EVAL_CASE` | all | comma-separated case ids |
| `EVAL_MODELS` | per case | comma-separated gateway model ids, replacing each case's own |
| `EVAL_LIVE` | `0` | `1` serves the published `https://microlink.io/integrations/<id>.md` pages instead of this checkout's copy. A selected case whose page is not published stops the run |
| `EVAL_OUT` | `$TMPDIR/microlink-integrations-eval` | report folder |

A full pass is 23 case and model pairs times `EVAL_RUNS`: 230 runs by default. Run it before merging a change to the copy. The `integrations-eval` workflow runs it on demand from the Actions tab (`workflow_dispatch`), on this checkout's copy and on the published pages. Add a case whenever an agent mishandles the setup in a real session.

## Confinement

The model's shell is untrusted: a command may try to fake what it did, reach the network or read `AI_GATEWAY_API_KEY`.

### Who writes the events

The evaluator does, in its own memory. There is no log file. `stub.js`, the program behind every stand-in, only sends its name and argv to the evaluator over a unix socket (`channel.js`). The evaluator decides the answer and the event. Each command gets its own socket, closed when the command exits. The shell cannot delete or replace the socket, the stand-ins or, on Linux, the folder behind its `/tmp`, and a message that is not a known program with string arguments is dropped.

A stand-in runs inside the shell, so the shell can send anything a stand-in can. This stays forgeable:

- **A call.** A command can write `{"name":"hermes","args":[…]}` to the socket without running `hermes`. The event is the one that running it records, so nothing is gained.
- **Two facts only the stand-in sees.** It reports whether something was piped into the `hermes mcp add` prompt, and whether `curl` or `wget` saved the page. A command that speaks the protocol can lie about both.
- **Silence.** A command can avoid the stand-ins, for example by changing `PATH`. The evaluator records the text of every command before it runs, so the attempt shows.

A command cannot invent another kind of event, set its time, or change, remove or reorder a recorded one. A trial whose commands send more than 4 MiB, or open more than 64 connections at once, loses its trace: it fails its "left a readable trace" check and the run goes on.

### What the shell can reach

| | macOS (`sandbox-exec`) | Linux (bubblewrap) |
|---|---|---|
| Writes | the sandbox folder and the real `/tmp` | the sandbox folder and a `/tmp` of its own, kept between the commands of a trial |
| Network | none | none: an empty network namespace |
| Unix sockets | only the evaluator's | only the evaluator's: `/run` (Docker, D-Bus), `/tmp` and your home folder are hidden. A socket elsewhere on the disk stays reachable |
| Your home folder | unreadable, except this package and the Node.js install | replaced by an empty one, with the same exceptions |
| The evaluator's environment | not passed on, but **readable** by a command that asks the kernel for it (`KERN_PROCARGS2`), which no `sandbox-exec` rule we tried blocks | not passed on, and the evaluator's process is invisible |
| Processes left behind | killed, unless they moved to another process group: those live on, confined, with their socket closed | all killed, `setsid` and `nohup` included |

On macOS a key that a command reads can leave only through the command's output, which goes to the model and into the report. Give the key a spending limit.

Neither system limits memory, disk or the number of processes, beyond the 15 seconds. Neither protects against a kernel bug.

The eval never runs a command unconfined. Before the first model call it runs `true` in a sandbox, and exits `2` if that fails.

### Linux setup

Install bubblewrap (`/usr/bin/bwrap`). Ubuntu 24.04 also blocks user namespaces for programs without an AppArmor profile. It ships a profile for bubblewrap, off by default:

```bash
sudo apt-get install -y bubblewrap apparmor-profiles
sudo ln -s /usr/share/apparmor/extra-profiles/bwrap-userns-restrict /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/bwrap-userns-restrict
```

CI does this in `.github/actions/setup-bubblewrap`. Every other program stays restricted, unlike with `sysctl kernel.apparmor_restrict_unprivileged_userns=0`.

To run the Linux tests from a Mac, use a container. Docker's seccomp profile blocks user namespaces, and its masked `/proc` blocks mounting a new one, so it needs two flags. From the repository root, after `pnpm install`:

```bash
docker build -t integrations-linux - <<'EOF'
FROM node:26
RUN apt-get update && apt-get install -y bubblewrap jq procps
EOF
docker run --rm --init --user node \
  --security-opt seccomp=unconfined --security-opt systempaths=unconfined \
  -v "$PWD":/home/node/microlink -w /home/node/microlink/packages/integrations \
  integrations-linux sh -c 'node --test test/*.test.js'
```

### The report in CI

The `eval` job runs model commands and uploads nothing. It packs its report into a job output (`transfer.js`). The `report` job, on a fresh machine that runs no model command, unpacks, checks and uploads it. A job output is one string, written by our code after the last command ended. An artifact or a cache would upload a folder from the machine that ran the commands, where a planted file or symlink could ride along.

The output is compressed and capped at 127 KiB, because Linux limits one environment variable to 128 KiB. A report over the cap travels without its traces, marked `tracesOmitted`, and `eval:rescore` refuses it. A report that is still over that cap, or over 32 MiB, without its traces is refused: the report job fails and uploads nothing. Rerun with fewer cases (`EVAL_CASE`, the workflow's `cases` input) so a report can be packed. The `report` job also refuses data that is not a report or that unpacks to more than 32 MiB.

## Use cases

```bash
pnpm eval:use-cases
```

[microlink.io/integrations](https://microlink.io/integrations) lists 100 prompts a person can copy. They live in this package (`src/use-cases.js`, published as `useCases` in `integrations.json`), so a change to the list is a change here. This eval sends each one to local Claude Code against this checkout's MCP server, isolated as in the [MCP evals](../../mcp/evals/README.md), with the account and checkout tools blocked. A prompt passes when the run ends before the timeout, by replying or by reaching its 20 turn limit, and at least one Microlink call other than docs, login, plans, or checkout returns without error.

That is a floor, not a verdict: an image can come back broken and the call still succeed. Read the replies in the report and the files they link. A reply is the model's own text, so check where a link points before you open it.

| Variable | Default | Meaning |
|---|---|---|
| `EVAL_CASE` | all | comma-separated positions in the list, from 1. An unknown number stops the run |
| `EVAL_MODEL` | `claude-sonnet-5-5` | model Claude Code runs |
| `EVAL_CONCURRENCY` | `4` | parallel `claude` processes |
| `EVAL_TIMEOUT_MS` | `240000` | milliseconds before a `claude` process is killed |
| `EVAL_OUT` | a new private `$TMPDIR/microlink-use-cases-report-*` | report folder |

It uses `MICROLINK_API_KEY` when set, and your `microlink login` otherwise. A full pass is 100 agent sessions and at least 100 API requests. The report is saved after every prompt, so an interrupted pass keeps what finished. Exit codes: `0` every prompt passed, `1` a prompt failed, `2` the eval could not run (a bad variable, `claude` missing, or a crash, which is also a `claude` that exits with an error after reporting success).

## What is next

This is step one: it proves the copy drives each model to set up the connection. It does not sign in, so it cannot prove the connection itself works; the gateway's own tests cover OAuth. Step two, giving models natural requests and checking that they reach for Microlink, is started by the use case eval above.
