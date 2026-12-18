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
if [ "$(basename "$0")" = pnpm ]; then
  printf 'pnpm GH_TOKEN=%s\\n' "\${GH_TOKEN:-unset}" >> commands.log
fi
if [ "$(basename "$0")" = git ] && [[ "$*" == *ls-remote* ]]; then
  printf '%s' "$LS_REMOTE_STDOUT"
  exit "\${LS_REMOTE_STATUS:-0}"
fi
if [ "$(basename "$0")" = gh ] && [ "$1" = pr ] && [ "$2" = list ]; then
  printf '%s' "$GH_LIST_STDOUT"
  exit "\${GH_LIST_STATUS:-0}"
fi
if [ "$(basename "$0")" = gh ] && [ "$1" = pr ] && [ "$2" = create ]; then
  exit "\${GH_CREATE_STATUS:-0}"
fi
exit 0
`

const BRANCH = `chore/microlink-mcp-${VERSION}`
const ref = `abc\trefs/heads/${BRANCH}\n`

const runBump = async (
  t,
  {
    env = {},
    lsRemote = '',
    lsRemoteStatus,
    list = '',
    listStatus,
    createStatus,
    failCommands = [],
    gateway = { dependencies: { '@microlink/mcp': '~0.0.1' } }
  } = {}
) => {
  const cwd = await mkdtemp(join(tmpdir(), 'hosted-mcp-workflow-'))
  t.after(() => rm(cwd, { recursive: true }))
  await writeFile(join(cwd, 'commands.log'), '')
  await mkdir(join(cwd, 'dashboard'))
  await writeFile(join(cwd, 'dashboard/package.json'), JSON.stringify(gateway))
  for (const command of ['git', 'gh', 'pnpm']) {
    await writeFile(join(cwd, command), STUB, { mode: 0o755 })
  }
  for (const command of failCommands) {
    await writeFile(join(cwd, command), '#!/bin/bash\nexit 1\n', {
      mode: 0o755
    })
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
      LS_REMOTE_STATUS: lsRemoteStatus ?? '0',
      GH_LIST_STDOUT: list,
      GH_LIST_STATUS: listStatus ?? '0',
      GH_CREATE_STATUS: createStatus ?? '0',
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
const count = (commands, pattern) =>
  commands.filter(command => pattern.test(command)).length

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

test('a release with no bump branch commits the bump and opens one pull request', async t => {
  const { status, stdout, commands } = await runBump(t)

  assert.equal(status, 0)
  assert.equal(stdout, '')
  assert.deepEqual(commandNames(commands), [
    'gh',
    'git',
    'git',
    'git',
    'git',
    'pnpm',
    'pnpm',
    'git',
    'git',
    'git',
    'gh'
  ])
  assert.equal(
    commands[0],
    `gh pr list --head ${BRANCH} --base master --state all --json number --jq .[].number`
  )
  const basic = Buffer.from(`x-access-token:${TOKEN}`).toString('base64')
  assert.ok(
    commands[1].includes(
      `http.extraheader=AUTHORIZATION: basic ${basic} ls-remote --heads origin refs/heads/${BRANCH}`
    )
  )
  assert.doesNotMatch(commands.join('\n'), /bearer|x-access-token:|set-url/)
  assert.match(commands[2], new RegExp(`user.email ${EMAIL}`))
  assert.match(commands[3], new RegExp(`user.name ${NAME}`))
  assert.equal(commands[4], `git switch -c ${BRANCH}`)
  assert.equal(
    commands[5],
    'pnpm --filter ./dashboard add @microlink/mcp@~2.0.0 --config.save=true --lockfile-only --ignore-scripts'
  )
  assert.equal(commands[6], 'pnpm GH_TOKEN=unset')
  assert.equal(commands[7], 'git add dashboard/package.json pnpm-lock.yaml')
  assert.equal(
    commands[8],
    'git commit -m chore(deps): bump @microlink/mcp to 2.0.0'
  )
  assert.ok(
    commands[9].includes(
      `http.extraheader=AUTHORIZATION: basic ${basic} push -u origin ${BRANCH}`
    )
  )
  assert.match(
    commands[10],
    /^gh pr create --base master --head chore\/microlink-mcp-2\.0\.0 --title chore\(deps\): bump @microlink\/mcp to 2\.0\.0/
  )
  assert.match(commands[10], /REMOTE_EXCLUDED_TOOLS/)
  assert.match(commands[10], /route\.test\.ts/)
  assert.match(commands[10], /close it when this one merges/)
})

test('a bump branch with a pull request onto master does nothing', async t => {
  const { status, stdout, commands } = await runBump(t, {
    lsRemote: ref,
    list: '12\n'
  })

  assert.equal(status, 0)
  assert.match(
    stdout,
    /chore\/microlink-mcp-2\.0\.0 already has a pull request/
  )
  assert.deepEqual(commands, [
    `gh pr list --head ${BRANCH} --base master --state all --json number --jq .[].number`
  ])
})

test('a closed bump pull request whose branch was deleted is not opened again', async t => {
  const { status, stdout, commands } = await runBump(t, { list: '12\n' })

  assert.equal(status, 0)
  assert.match(
    stdout,
    /chore\/microlink-mcp-2\.0\.0 already has a pull request/
  )
  assert.equal(count(commands, /^pnpm|push|pr create/), 0)
})

test('a bump branch without a pull request gets one and no new commit', async t => {
  const { status, commands } = await runBump(t, { lsRemote: ref })

  assert.equal(status, 0)
  assert.deepEqual(commandNames(commands), ['gh', 'git', 'gh'])
  assert.match(
    commands[2],
    /^gh pr create --base master --head chore\/microlink-mcp-2\.0\.0/
  )
})

test('never closes a pull request', async t => {
  for (const options of [
    {},
    { lsRemote: ref },
    { lsRemote: ref, list: '7\n' }
  ]) {
    const { commands } = await runBump(t, options)
    assert.equal(count(commands, /pr close|pr edit|pr merge/), 0)
  }
  assert.doesNotMatch(script, /pr close|pr edit|pr merge/)
})

for (const [name, options] of [
  ['ls-remote cannot reach the gateway', { lsRemoteStatus: '128' }],
  ['the pull request lookup fails', { lsRemote: ref, listStatus: '1' }]
]) {
  test(`opens nothing when ${name}`, async t => {
    const { status, commands } = await runBump(t, options)

    assert.notEqual(status, 0)
    assert.equal(count(commands, /^pnpm/), 0)
    assert.equal(count(commands, /pr create/), 0)
  })
}

test('fails when the pull request cannot be opened', async t => {
  const { status, commands } = await runBump(t, { createStatus: '1' })

  assert.notEqual(status, 0)
  assert.match(commands.at(-1), /pr create/)
})

test('opens nothing when the token pipeline fails', async t => {
  const { status, commands } = await runBump(t, { failCommands: ['base64'] })

  assert.notEqual(status, 0)
  assert.equal(count(commands, /^pnpm/), 0)
  assert.equal(count(commands, /pr create/), 0)
})

test('opens nothing when GH_TOKEN is unset', async t => {
  const { status, commands } = await runBump(t, {
    env: { GH_TOKEN: undefined }
  })

  assert.notEqual(status, 0)
  assert.deepEqual(commands, [])
})

for (const [name, env] of [
  ['missing', { VERSION: '' }],
  ['unset', { VERSION: undefined }]
]) {
  test(`opens nothing when VERSION is ${name}`, async t => {
    const { status, stderr, commands } = await runBump(t, { env })

    assert.equal(status, 1)
    assert.match(stderr, /missing VERSION/)
    assert.deepEqual(commands, [])
  })
}

for (const range of ['~2.0.0', '~2.0.1', '~3.0.0']) {
  test(`opens nothing when the gateway already pins ${range}`, async t => {
    const { status, stdout, commands } = await runBump(t, {
      gateway: { dependencies: { '@microlink/mcp': range } }
    })

    assert.equal(status, 0)
    assert.match(stdout, /not older than 2\.0\.0/)
    assert.deepEqual(commands, [])
  })
}

for (const [name, gateway] of [
  ['a caret range', { dependencies: { '@microlink/mcp': '^1.0.0' } }],
  ['no @microlink/mcp dependency', { dependencies: {} }],
  ['no dependencies', {}]
]) {
  test(`opens nothing when the gateway pin is ${name}`, async t => {
    const { status, stderr, commands } = await runBump(t, { gateway })

    assert.notEqual(status, 0)
    assert.match(stderr, /expected ~X\.Y\.Z/)
    assert.deepEqual(commands, [])
  })
}
