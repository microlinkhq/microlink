import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

const workflow = await readFile(
  new URL('../../../.github/workflows/hosted-mcp.yml', import.meta.url),
  'utf8'
)
const checkSource = await readFile(
  new URL('../../../.github/workflows/hosted-mcp-check.mjs', import.meta.url),
  'utf8'
)

const [, script] = workflow.match(/ {8}run: \|\n((?:(?: {10}.*)?\n)+)/)
const TOKEN = 'test-token'
const EMAIL = 'release@microlink.io'
const NAME = 'Microlink'
const VERSION = '2.0.0'

const STUB = `#!/bin/bash
line=$(printf '%s' "$*" | tr '\\n' ' ')
printf '%s %s\\n' "$(basename "$0")" "$line" >> commands.log
if [ "$(basename "$0")" = git ] && [[ "$*" == *ls-remote* ]]; then
  printf '%s' "$LS_REMOTE_STDOUT"
  exit "\${LS_REMOTE_STATUS:-0}"
fi
if [ "$(basename "$0")" = gh ] && [ "$1" = pr ] && [ "$2" = list ]; then
  head_branch=
  base_branch=
  list_state=open
  prev=
  for arg in "$@"; do
    case "$prev" in
      --head) head_branch=$arg ;;
      --base) base_branch=$arg ;;
      --state) list_state=$arg ;;
    esac
    prev=$arg
  done
  if [ -n "\${GH_VIEW_STDERR:-}" ] && [[ "\${GH_VIEW_STDERR}" != "no pull requests found for branch"* ]]; then
    printf '%s\\n' "$GH_VIEW_STDERR" >&2
    exit "\${GH_VIEW_STATUS:-1}"
  fi
  if [ -n "\${GH_VIEW_STATUS:-}" ] && [ "$GH_VIEW_STATUS" != 1 ]; then
    exit "$GH_VIEW_STATUS"
  fi
  json=
  if [ -n "$head_branch" ] && [ -n "\${GH_VIEW_LISTS:-}" ]; then
    json=$(printf '%s\\n' "$GH_VIEW_LISTS" | awk -F= -v branch="$head_branch" '$1 == branch { print substr($0, index($0, "=") + 1) }')
  fi
  if [ -z "$json" ]; then
    state=
    if [ -n "$head_branch" ] && [ -n "\${GH_VIEW_STATES:-}" ]; then
      state=$(printf '%s\\n' "$GH_VIEW_STATES" | awk -F= -v branch="$head_branch" '$1 == branch { print substr($0, index($0, "=") + 1) }')
    fi
    if [ -z "$state" ] && [ -n "\${GH_VIEW_STATE:-}" ]; then
      state=$GH_VIEW_STATE
    fi
    base=
    if [ -n "$head_branch" ] && [ -n "\${GH_VIEW_BASES:-}" ]; then
      base=$(printf '%s\\n' "$GH_VIEW_BASES" | awk -F= -v branch="$head_branch" '$1 == branch { print substr($0, index($0, "=") + 1) }')
    fi
    if [ -z "$base" ]; then
      base=\${GH_VIEW_BASE:-master}
    fi
    if [ -n "$state" ]; then
      json=$(printf '[{"state":"%s","baseRefName":"%s"}]' "$state" "$base")
    else
      json='[]'
    fi
  fi
  json=$(printf '%s\\n' "$json" | jq -c --arg branch "$head_branch" '( ($branch | gsub("[^0-9]";"")) | if . == "" then "0" else . end | tonumber) as $seed | [to_entries[] | .value.number = (.value.number // ($seed + .key)) | .value]')
  if [[ "$*" != *number* ]]; then
    json=$(printf '%s\\n' "$json" | jq -c 'map(del(.number))')
  fi
  if [[ "$*" != *baseRefName* ]]; then
    json=$(printf '%s\\n' "$json" | jq -c 'map(del(.baseRefName))')
  fi
  printf '%s\\n' "$json" | jq -c --arg base "$base_branch" --arg list_state "$list_state" 'if $base == "master" then . else [.[] | select(.baseRefName != "master")] end | if $list_state == "all" then . else [.[] | select((.state | ascii_downcase) == $list_state)] end'
  exit 0
fi
if [ "$(basename "$0")" = gh ] && [ "$1" = pr ] && [ "$2" = view ]; then
  number=$3
  if [ -n "\${GH_CLOSE_VIEW_STATUS:-}" ]; then
    printf '%s\\n' "\${GH_CLOSE_VIEW_STDERR:-}" >&2
    exit "$GH_CLOSE_VIEW_STATUS"
  fi
  found=
  if [ -n "\${GH_CLOSE_VIEWS:-}" ]; then
    found=$(printf '%s\\n' "$GH_CLOSE_VIEWS" | awk -F= -v n="$number" '$1 == n { print substr($0, index($0, "=") + 1); exit }')
  fi
  if [ -n "$found" ]; then
    view_state=\${found%%,*}
    view_base=\${found#*,}
  else
    view_state=OPEN
    view_base=master
  fi
  json=$(printf '{"state":"%s","baseRefName":"%s"}' "$view_state" "$view_base")
  if [[ "$*" != *state* ]]; then
    json=$(printf '%s\\n' "$json" | jq -c 'del(.state)')
  fi
  if [[ "$*" != *baseRefName* ]]; then
    json=$(printf '%s\\n' "$json" | jq -c 'del(.baseRefName)')
  fi
  printf '%s\\n' "$json"
  exit 0
fi
if [ "$(basename "$0")" = gh ] && [ "$1" = pr ] && [ "$2" = create ]; then
  exit "\${GH_CREATE_STATUS:-0}"
fi
if [ "$(basename "$0")" = gh ] && [ "$1" = pr ] && [ "$2" = close ]; then
  exit "\${GH_CLOSE_STATUS:-0}"
fi
exit 0
`

const ref = version => `abc\trefs/heads/chore/microlink-mcp-${version}\n`

const runBump = async (
  t,
  { env = {}, lsRemote = '', range = '~1.0.0', ...status } = {}
) => {
  const cwd = await mkdtemp(join(tmpdir(), 'hosted-mcp-workflow-'))
  t.after(() => rm(cwd, { recursive: true }))
  await mkdir(join(cwd, 'dashboard'))
  await writeFile(
    join(cwd, 'dashboard/package.json'),
    JSON.stringify({ dependencies: { '@microlink/mcp': range } })
  )
  await writeFile(join(cwd, 'commands.log'), '')
  for (const command of ['git', 'gh', 'pnpm']) {
    await writeFile(join(cwd, command), STUB, { mode: 0o755 })
  }
  const {
    status: exitStatus,
    stdout,
    stderr
  } = spawnSync('bash', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: {
      PATH: [cwd, process.env.PATH].join(delimiter),
      GH_TOKEN: TOKEN,
      GIT_EMAIL: EMAIL,
      GIT_USERNAME: NAME,
      VERSION,
      LS_REMOTE_STDOUT: lsRemote,
      LS_REMOTE_STATUS: status.lsRemoteStatus ?? '0',
      GH_VIEW_STATE: status.viewState ?? '',
      GH_VIEW_STATES: Object.entries(status.viewStates ?? {})
        .map(([version, state]) => `chore/microlink-mcp-${version}=${state}`)
        .join('\n'),
      GH_VIEW_BASE: status.viewBase ?? '',
      GH_VIEW_BASES: Object.entries(status.viewBases ?? {})
        .map(([version, base]) => `chore/microlink-mcp-${version}=${base}`)
        .join('\n'),
      GH_VIEW_LISTS: Object.entries(status.viewLists ?? {})
        .map(
          ([version, pulls]) =>
            `chore/microlink-mcp-${version}=${JSON.stringify(pulls)}`
        )
        .join('\n'),
      GH_VIEW_STATUS: status.viewStatus ?? '',
      GH_VIEW_STDERR: status.viewStderr ?? '',
      GH_CLOSE_STATUS: status.closeStatus ?? '',
      GH_CLOSE_VIEW_STATUS: status.closeViewStatus ?? '',
      GH_CLOSE_VIEW_STDERR: status.closeViewStderr ?? '',
      GH_CLOSE_VIEWS: Object.entries(status.closeViews ?? {})
        .map(([number, view]) => `${number}=${view}`)
        .join('\n'),
      ...env
    }
  })
  const log = await readFile(join(cwd, 'commands.log'), 'utf8')
  return {
    status: exitStatus,
    stdout,
    stderr,
    commands: log.split('\n').filter(Boolean)
  }
}

const commandNames = commands => commands.map(command => command.split(' ')[0])

test('the hosted workflow runs when server.json changes on master, or by hand', () => {
  assert.match(
    workflow,
    /^on:\n {2}push:\n {4}branches:\n {6}- master\n {4}paths:\n {6}- packages\/mcp\/server\.json\n {2}workflow_dispatch:\n\n/m
  )
  assert.match(workflow, /^ {4}if: github\.ref == 'refs\/heads\/master'$/m)
  assert.match(workflow, /^ {10}ref: master$/m)
  assert.equal([...workflow.matchAll(/\bif:/g)].length, 2)
})

test('releases bump one at a time, and every queued release waits its turn instead of being cancelled', () => {
  assert.match(
    workflow,
    /^concurrency:\n {2}group: hosted-mcp\n {2}cancel-in-progress: false\n {2}queue: max\n\n/m
  )
  assert.equal([...workflow.matchAll(/concurrency:/g)].length, 1)
})

test('the hosted workflow can only read this repository', () => {
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/m)
  assert.equal([...workflow.matchAll(/permissions:/g)].length, 1)
})

test('only opens a pull request when the check asks for a bump', () => {
  const [, check] = workflow.match(/( {2}check:\n(?: {4}.*\n)+)/)
  const [, bump] = workflow.match(/( {2}bump:\n(?: {4}.*\n)+)/)

  assert.doesNotMatch(check, /GIT_EMAIL|GIT_USERNAME|persist-credentials/)
  assert.match(workflow, /^ {8}id: check$/m)
  assert.equal(
    [...workflow.matchAll(/^ {8}working-directory: packages\/mcp$/gm)].length,
    1
  )
  assert.match(check, /^ {6}bump: \$\{\{ steps\.check\.outputs\.bump \}\}$/m)
  assert.match(
    check,
    /^ {6}version: \$\{\{ steps\.check\.outputs\.version \}\}$/m
  )
  assert.match(bump, /^ {4}needs: check$/m)
  assert.match(bump, /^ {4}if: needs\.check\.outputs\.bump == 'true'$/m)
  assert.doesNotMatch(workflow, /continue-on-error|\|\| true|2>\/dev\/null/)
})

test('the gateway token is not stored for the setup actions', () => {
  const setupNode = workflow.match(/- name: Setup Node\.js\n(?: {8}.*\n)+/)[0]
  const setupPnpm = workflow.match(/- name: Setup PNPM\n(?: {8}.*\n)+/)[0]
  const checkout = workflow.match(
    /- name: Checkout the gateway\n(?: {8}.*\n)+/
  )[0]
  const open = workflow.match(
    /- name: Open the bump pull request\n(?: {8}.*\n)+/
  )[0]

  assert.match(checkout, /persist-credentials: false/)
  assert.match(checkout, /token: \$\{\{ secrets\.GH_TOKEN \}\}/)
  assert.match(checkout, /repository: microlinkhq\/gateway/)
  assert.doesNotMatch(setupNode, /GH_TOKEN|secrets/)
  assert.doesNotMatch(setupPnpm, /GH_TOKEN|secrets/)
  assert.match(open, /GH_TOKEN: \$\{\{ secrets\.GH_TOKEN \}\}/)
  assert.match(open, /GIT_EMAIL: \$\{\{ secrets\.GIT_EMAIL \}\}/)
  assert.match(open, /GIT_USERNAME: \$\{\{ secrets\.GIT_USERNAME \}\}/)
  assert.equal([...workflow.matchAll(/secrets\.GH_TOKEN/g)].length, 3)
  assert.equal([...workflow.matchAll(/persist-credentials:/g)].length, 1)
})

test('the hosted workflow pins its actions and uses the gateway toolchain', () => {
  assert.deepEqual(
    [...workflow.matchAll(/uses: (.+)/g)].map(([, use]) => use),
    [
      'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
      'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
      'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
      'pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115'
    ]
  )
  assert.match(workflow, /node-version: lts\/\*/)
  assert.match(workflow, /version: latest/)
})

test('the npm poll finishes inside the job timeout', () => {
  const interval = Number(
    checkSource
      .match(/NPM_POLL_INTERVAL_MS = Number\(.+?\?\? ([\d_]+)\)/)[1]
      .replaceAll('_', '')
  )
  const attempts = Number(
    checkSource.match(/NPM_POLL_ATTEMPTS = Number\(.+?\?\? (\d+)\)/)[1]
  )
  const timeouts = [...workflow.matchAll(/timeout-minutes: (\d+)/g)].map(
    ([, minutes]) => Number(minutes)
  )

  assert.deepEqual(timeouts, [20, 20])
  assert.ok((attempts - 1) * interval < timeouts[0] * 60 * 1000)
})

test('a release with no open bump opens one pull request', async t => {
  const { status, stdout, commands } = await runBump(t)

  assert.equal(status, 0)
  assert.equal(stdout, '')
  assert.deepEqual(commandNames(commands), [
    'git',
    'git',
    'git',
    'git',
    'pnpm',
    'git',
    'git',
    'git',
    'gh'
  ])
  const basic = Buffer.from(`x-access-token:${TOKEN}`).toString('base64')
  assert.ok(
    commands[0].includes(`http.extraheader=AUTHORIZATION: basic ${basic}`)
  )
  assert.match(
    commands[0],
    /ls-remote --heads origin refs\/heads\/chore\/microlink-mcp-\*/
  )
  assert.doesNotMatch(commands[0], /bearer|x-access-token:|--exit-code|set-url/)
  assert.match(commands[1], new RegExp(`user.email ${EMAIL}`))
  assert.match(commands[2], new RegExp(`user.name ${NAME}`))
  assert.match(commands[3], /switch -c chore\/microlink-mcp-2\.0\.0/)
  assert.equal(
    commands[4],
    'pnpm --filter ./dashboard add @microlink/mcp@~2.0.0 --config.save=true --lockfile-only --ignore-scripts'
  )
  assert.equal(commands[5], 'git add dashboard/package.json pnpm-lock.yaml')
  assert.equal(
    commands[6],
    'git commit -m chore(deps): bump @microlink/mcp to 2.0.0'
  )
  assert.ok(
    commands[7].includes(
      `http.extraheader=AUTHORIZATION: basic ${basic} push -u origin chore/microlink-mcp-2.0.0`
    )
  )
  assert.match(
    commands[8],
    /pr create --base master --head chore\/microlink-mcp-2\.0\.0/
  )
  assert.match(commands[8], /REMOTE_EXCLUDED_TOOLS/)
  assert.match(commands[8], /route\.test\.ts/)
})

test('an existing open pull request for this version does nothing', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewState: 'OPEN'
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-2\.0\.0 already exists/)
  assert.deepEqual(commandNames(commands), ['git', 'gh'])
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('an existing branch with no pull request opens one', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewStatus: '1'
  })

  assert.equal(status, 0)
  assert.deepEqual(commandNames(commands), ['git', 'gh', 'gh'])
  assert.match(
    commands[1],
    /pr list --head chore\/microlink-mcp-2\.0\.0 --base master --state all/
  )
  assert.match(
    commands[2],
    /pr create --base master --head chore\/microlink-mcp-2\.0\.0/
  )
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
  assert.equal(commands.filter(command => command.includes(' push ')).length, 0)
})

test('a closed pull request for this version stays closed', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewState: 'CLOSED'
  })

  assert.equal(status, 0)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('a merged pull request for this version is left merged', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('1.9.9') + ref(VERSION),
    viewStates: { '1.9.9': 'OPEN', [VERSION]: 'MERGED' }
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-2\.0\.0 already exists/)
  assert.doesNotMatch(stdout, /older bumps stay open/)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
  assert.match(
    commands.find(command => command.includes('pr close')),
    /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
})

test('a gateway that already pins this release or a newer one is not rewritten', async t => {
  const { status, stdout, commands } = await runBump(t, { range: '~3.0.0' })

  assert.equal(status, 0)
  assert.match(stdout, /The gateway already pins ~3\.0\.0/)
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('a gateway that already pins this exact version is not rewritten', async t => {
  const { status, stdout, commands } = await runBump(t, { range: '~2.0.0' })

  assert.equal(status, 0)
  assert.match(stdout, /The gateway already pins ~2\.0\.0/)
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

test('a branch with no pull request does not open one when the pin moved ahead', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewStatus: '1',
    range: '~3.0.0'
  })

  assert.equal(status, 0)
  assert.match(stdout, /The gateway already pins ~3\.0\.0/)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

test('an open pull request is closed when the gateway pin moved ahead', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewState: 'OPEN',
    range: '~3.0.0'
  })

  assert.equal(status, 0)
  assert.match(stdout, /The gateway already pins ~3\.0\.0/)
  assert.match(
    commands.find(command => command.includes('pr close')),
    /pr close 200 --comment The gateway already pins ~3\.0\.0\./
  )
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

for (const state of ['MERGED', 'CLOSED']) {
  test(`a ${state.toLowerCase()} pull request is not closed when the gateway pin moved ahead`, async t => {
    const { status, stdout, commands } = await runBump(t, {
      lsRemote: ref(VERSION),
      viewState: state,
      range: '~3.0.0'
    })

    assert.equal(status, 0)
    assert.match(stdout, /The gateway already pins ~3\.0\.0/)
    assert.equal(
      commands.filter(command => command.includes('pr close')).length,
      0
    )
    assert.equal(
      commands.filter(command => command.includes('pr create')).length,
      0
    )
  })
}

test('opens nothing when this version pull request cannot be read', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewStatus: '2'
  })

  assert.notEqual(status, 0)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

test('a gateway pin of 2.0.10 is not replaced by 2.0.9', async t => {
  const { status, commands } = await runBump(t, {
    env: { VERSION: '2.0.9' },
    range: '~2.0.10'
  })

  assert.equal(status, 0)
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

test('a gateway range that is not a tilde fails before any commit', async t => {
  const { status, stderr, commands } = await runBump(t, { range: '^1.0.0' })

  assert.notEqual(status, 0)
  assert.match(stderr, /gateway range is \^1\.0\.0, expected ~X\.Y\.Z/)
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

test('a newer open bump branch does nothing', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('3.0.0'),
    viewState: 'OPEN'
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-3\.0\.0 already covers 2\.0\.0/)
  assert.deepEqual(commandNames(commands), ['git', 'gh'])
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('a newer merged bump branch does nothing', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('3.0.0'),
    viewState: 'MERGED'
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-3\.0\.0 already covers 2\.0\.0/)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
  assert.equal(commands.filter(command => command.startsWith('pnpm')).length, 0)
})

for (const state of ['OPEN', 'MERGED']) {
  test(`a newer ${state.toLowerCase()} pull request aimed at another branch does not cover this release`, async t => {
    const { status, stdout, commands } = await runBump(t, {
      lsRemote: ref('1.9.9') + ref('3.0.0'),
      viewStates: { '1.9.9': 'OPEN', '3.0.0': state },
      viewBases: { '3.0.0': 'some-other' }
    })

    assert.equal(status, 0)
    assert.doesNotMatch(stdout, /already covers/)
    assert.match(
      commands.find(command => command.includes('pr list')),
      /--head chore\/microlink-mcp-3\.0\.0 --base master --state all --json state,baseRefName,number/
    )
    assert.match(
      commands.find(command => command.includes('pr create')),
      /pr create --base master --head chore\/microlink-mcp-2\.0\.0/
    )
    assert.match(
      commands.find(command => command.includes('pr close')),
      /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
    )
    assert.equal(
      commands.filter(command => command.includes('pr close 300')).length,
      0
    )
  })
}

test('an open master pull request still covers when the branch also targets another base', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('3.0.0'),
    viewLists: {
      '3.0.0': [
        { state: 'OPEN', baseRefName: 'some-other' },
        { state: 'OPEN', baseRefName: 'master' }
      ]
    }
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-3\.0\.0 already covers 2\.0\.0/)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('an older master pull request retargeted before close stays open', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewStates: { '1.0.0': 'OPEN' },
    closeViews: { 100: 'OPEN,some-other' }
  })

  assert.equal(status, 0)
  assert.match(
    commands.find(command => command.includes('pr view 100')),
    /pr view 100 --json state,baseRefName/
  )
  assert.match(
    commands.find(command => command.includes('pr create')),
    /pr create/
  )
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
})

test('an older master pull request closed before cleanup is not closed again', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewStates: { '1.0.0': 'OPEN' },
    closeViews: { 100: 'CLOSED,master' }
  })

  assert.equal(status, 0)
  assert.match(
    commands.find(command => command.includes('pr create')),
    /pr create/
  )
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
})

test('a retargeted bump stays open while another master bump is still closed', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0') + ref('1.9.9'),
    viewStates: { '1.0.0': 'OPEN', '1.9.9': 'OPEN' },
    closeViews: { 100: 'OPEN,some-other' }
  })

  assert.equal(status, 0)
  assert.equal(
    commands.filter(command => command.includes('pr close 100')).length,
    0
  )
  assert.match(
    commands.find(command => command.includes('pr close')),
    /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
})

test('a pull request lookup failure at close stops the job', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewStates: { '1.0.0': 'OPEN' },
    closeViewStatus: '1',
    closeViewStderr: 'HTTP 502'
  })

  assert.notEqual(status, 0)
  assert.match(
    commands.find(command => command.includes('pr create')),
    /pr create/
  )
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
})

test('an older open master pull request is closed when the branch also targets another base', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewLists: {
      '1.0.0': [
        { state: 'OPEN', baseRefName: 'some-other', number: 11 },
        { state: 'OPEN', baseRefName: 'master', number: 22 }
      ]
    }
  })

  assert.equal(status, 0)
  assert.match(
    commands.at(-1),
    /pr close 22 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
  assert.equal(
    commands.filter(command => command.includes('pr close 11')).length,
    0
  )
})

test('a closed master pull request stays closed when the branch also has an open pull request onto another base', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewLists: {
      [VERSION]: [
        { state: 'OPEN', baseRefName: 'some-other' },
        { state: 'CLOSED', baseRefName: 'master' }
      ]
    }
  })

  assert.equal(status, 0)
  assert.match(stdout, /closed pull request, so older bumps stay open/)
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('an open master pull request wins over an earlier closed one', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('1.9.9') + ref(VERSION),
    viewStates: { '1.9.9': 'OPEN' },
    viewLists: {
      [VERSION]: [
        { state: 'CLOSED', baseRefName: 'master' },
        { state: 'OPEN', baseRefName: 'master' }
      ]
    }
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-2\.0\.0 already exists/)
  assert.doesNotMatch(stdout, /older bumps stay open/)
  assert.match(
    commands.find(command => command.includes('pr close')),
    /pr close 199/
  )
})

test('an open master pull request wins over an earlier merged one', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewLists: {
      '1.0.0': [
        { state: 'MERGED', baseRefName: 'master', number: 11 },
        { state: 'OPEN', baseRefName: 'master', number: 22 }
      ]
    }
  })

  assert.equal(status, 0)
  assert.match(
    commands.at(-1),
    /pr close 22 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
})

test('a merged master pull request wins over an earlier closed one', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('1.9.9') + ref(VERSION),
    viewStates: { '1.9.9': 'OPEN' },
    viewLists: {
      [VERSION]: [
        { state: 'CLOSED', baseRefName: 'master' },
        { state: 'MERGED', baseRefName: 'master' }
      ]
    }
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-2\.0\.0 already exists/)
  assert.doesNotMatch(stdout, /older bumps stay open/)
  assert.match(
    commands.find(command => command.includes('pr close')),
    /pr close 199/
  )
})

test('an older open pull request aimed at another branch is left open', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewStates: { '1.0.0': 'OPEN' },
    viewBases: { '1.0.0': 'some-other' }
  })

  assert.equal(status, 0)
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
  assert.match(commands.at(-1), /pr create/)
})

test('a closed newer bump branch does not cover this release', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('3.0.0'),
    viewState: 'CLOSED'
  })

  assert.equal(status, 0)
  assert.doesNotMatch(stdout, /already covers/)
  assert.match(commands.at(-1), /pr create/)
})

test('a newer branch with no pull request does not cover this release', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('3.0.0'),
    viewStatus: '1'
  })

  assert.equal(status, 0)
  assert.doesNotMatch(stdout, /already covers/)
  assert.match(commands.at(-1), /pr create/)
})

test('a numerically newer patch branch covers a smaller decimal', async t => {
  const { status, stdout, commands } = await runBump(t, {
    env: { VERSION: '2.0.9' },
    lsRemote: ref('2.0.10'),
    viewState: 'OPEN'
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-2\.0\.10 already covers 2\.0\.9/)
  assert.deepEqual(commandNames(commands), ['git', 'gh'])
})

test('an older open bump is closed and this version is opened', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.9.9'),
    viewState: 'OPEN'
  })

  assert.equal(status, 0)
  assert.match(commands[1], /pr list --head chore\/microlink-mcp-1\.9\.9/)
  assert.match(commands.at(-3), /pr create/)
  assert.match(commands.at(-2), /pr view 199 --json state,baseRefName/)
  assert.match(
    commands.at(-1),
    /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
})

test('a smaller patch is closed when this patch is numerically newer', async t => {
  const { status, commands } = await runBump(t, {
    env: { VERSION: '2.0.10' },
    lsRemote: ref('2.0.9'),
    viewState: 'OPEN'
  })

  assert.equal(status, 0)
  assert.match(
    commands.at(-1),
    /pr close 209 --comment Superseded by chore\/microlink-mcp-2\.0\.10\./
  )
  assert.match(
    commands.find(command => command.startsWith('pnpm')),
    /add @microlink\/mcp@~2\.0\.10/
  )
})

test('a closed older bump is left closed', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewState: 'CLOSED'
  })

  assert.equal(status, 0)
  assert.equal(
    commands.filter(command => command.startsWith('gh pr close')).length,
    0
  )
  assert.match(commands.at(-1), /pr create/)
})

test('a merged older bump is left merged', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewState: 'MERGED'
  })

  assert.equal(status, 0)
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
  assert.match(commands.at(-1), /pr create/)
})

test('an older branch without a pull request still opens this version', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewStatus: '1'
  })

  assert.equal(status, 0)
  assert.equal(
    commands.filter(command => command.startsWith('gh pr close')).length,
    0
  )
  assert.match(commands.at(-1), /pr create/)
})

test('a newer branch supersedes an older open bump without opening another', async t => {
  const { status, stdout, commands } = await runBump(t, {
    env: { VERSION: '2.0.1' },
    lsRemote: ref('2.0.0') + ref('2.0.2'),
    viewState: 'OPEN'
  })

  assert.equal(status, 0)
  assert.match(stdout, /chore\/microlink-mcp-2\.0\.2 already covers 2\.0\.1/)
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    1
  )
  assert.match(
    commands.find(command => command.includes('pr close')),
    /pr close 200 --comment Superseded by chore\/microlink-mcp-2\.0\.2\./
  )
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
  assert.equal(commandNames(commands).includes('pnpm'), false)
})

for (const [name, env] of [
  ['ls-remote cannot reach the gateway', { lsRemoteStatus: '128' }],
  ['ls-remote finds no ref and exits 2', { lsRemoteStatus: '2' }],
  [
    'the older pull request cannot be read',
    { lsRemote: ref('1.0.0'), viewStatus: '2' }
  ],
  [
    'the older pull request lookup is rejected',
    {
      lsRemote: ref('1.0.0'),
      viewStatus: '1',
      viewStderr: 'HTTP 401: Bad credentials (https://api.github.com/graphql)'
    }
  ],
  [
    'this version lookup is rejected',
    {
      lsRemote: ref(VERSION),
      viewStatus: '1',
      viewStderr: 'HTTP 401: Bad credentials (https://api.github.com/graphql)'
    }
  ]
]) {
  test(`opens nothing when ${name}`, async t => {
    const { status, commands } = await runBump(t, env)

    assert.notEqual(status, 0)
    assert.equal(
      commands.filter(command => command.startsWith('pnpm')).length,
      0
    )
    assert.equal(
      commands.filter(command => command.includes('pr create')).length,
      0
    )
  })
}

test('fails when the older pull request cannot be closed after this one opens', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.0.0'),
    viewState: 'OPEN',
    closeStatus: '1'
  })

  assert.notEqual(status, 0)
  assert.match(commands.at(-3), /pr create/)
  assert.match(commands.at(-2), /pr view 100 --json state,baseRefName/)
  assert.match(commands.at(-1), /pr close 100/)
})

test('an older open bump stays open when this version pull request was closed', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref('1.9.9') + ref(VERSION),
    viewStates: { '1.9.9': 'OPEN', [VERSION]: 'CLOSED' }
  })

  assert.equal(status, 0)
  assert.match(stdout, /closed pull request, so older bumps stay open/)
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
  assert.equal(
    commands.filter(command => command.includes('pr create')).length,
    0
  )
})

test('an older open bump is closed once this version branch opens its pull request', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.9.9') + ref(VERSION),
    viewStates: { '1.9.9': 'OPEN' },
    viewStatus: '1'
  })

  assert.equal(status, 0)
  assert.match(
    commands.at(-3),
    /pr create --base master --head chore\/microlink-mcp-2\.0\.0/
  )
  assert.match(commands.at(-2), /pr view 199 --json state,baseRefName/)
  assert.match(
    commands.at(-1),
    /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
})

test('an older open bump is closed when this version pull request is already open', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.9.9') + ref(VERSION),
    viewStates: { '1.9.9': 'OPEN', [VERSION]: 'OPEN' }
  })

  assert.equal(status, 0)
  assert.match(
    commands.at(-1),
    /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
  )
})

test('an older open bump is closed when the gateway pin covers this release', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.9.9'),
    viewStates: { '1.9.9': 'OPEN' },
    range: '~3.0.0'
  })

  assert.equal(status, 0)
  assert.match(
    commands.at(-1),
    /pr close 199 --comment The gateway already pins ~3\.0\.0\./
  )
})

test('an open pull request aimed at another branch is not closed when the pin moved ahead', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref(VERSION),
    viewState: 'OPEN',
    viewBase: 'some-other',
    range: '~3.0.0'
  })

  assert.equal(status, 0)
  assert.match(stdout, /The gateway already pins ~3\.0\.0/)
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
})

for (const state of ['OPEN', 'MERGED', 'CLOSED']) {
  test(`a ${state.toLowerCase()} pull request for this version aimed at another branch is replaced onto master`, async t => {
    const { status, stdout, commands } = await runBump(t, {
      lsRemote: ref('1.9.9') + ref(VERSION),
      viewStates: { '1.9.9': 'OPEN', [VERSION]: state },
      viewBases: { [VERSION]: 'some-other' },
      env: state === 'OPEN' ? { GH_CREATE_STATUS: '1' } : {}
    })

    if (state === 'OPEN') {
      assert.notEqual(status, 0)
      assert.match(commands.at(-1), /pr create --base master/)
      assert.equal(
        commands.filter(command => command.includes('pr close')).length,
        0
      )
      return
    }

    assert.equal(status, 0)
    assert.doesNotMatch(stdout, /already exists/)
    assert.doesNotMatch(stdout, /older bumps stay open/)
    assert.match(
      commands.at(-3),
      /pr create --base master --head chore\/microlink-mcp-2\.0\.0/
    )
    assert.match(commands.at(-2), /pr view 199 --json state,baseRefName/)
    assert.match(
      commands.at(-1),
      /pr close 199 --comment Superseded by chore\/microlink-mcp-2\.0\.0\./
    )
  })
}

test('opens nothing and closes nothing when pull request creation fails', async t => {
  const { status, commands } = await runBump(t, {
    lsRemote: ref('1.9.9'),
    viewStates: { '1.9.9': 'OPEN' },
    env: { GH_CREATE_STATUS: '1' }
  })

  assert.notEqual(status, 0)
  assert.match(commands.at(-1), /pr create/)
  assert.equal(
    commands.filter(command => command.includes('pr close')).length,
    0
  )
})

test('a bump branch that is not a version fails before any pull request', async t => {
  const { status, stderr, commands } = await runBump(t, {
    lsRemote: 'abc\trefs/heads/chore/microlink-mcp-wip\n'
  })

  assert.equal(status, 1)
  assert.match(
    stderr,
    /unexpected bump branch refs\/heads\/chore\/microlink-mcp-wip/
  )
  assert.deepEqual(commandNames(commands), ['git'])
})

for (const [name, env] of [
  ['missing', { env: { VERSION: '' } }],
  ['unset', { env: { VERSION: undefined } }]
]) {
  test(`opens nothing when VERSION is ${name}`, async t => {
    const { status, stderr, commands } = await runBump(t, env)

    assert.notEqual(status, 0)
    assert.deepEqual(commands, [])
    if (name === 'missing') assert.match(stderr, /missing VERSION/)
  })
}
