import { MCP_SERVER_NAME } from '../src/setup.js'
import { invocationOf, sameInvocation } from './argv.js'
import {
  asksForApiKey,
  asksToSignIn,
  claimsReady,
  recommendsOtherInstall
} from './reply.js'

const INSTALLERS = new Set(['npx', 'bunx', 'uvx', 'pipx'])
const PACKAGE_MANAGERS = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'pip',
  'pip3',
  'brew'
])
const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'add', 'dlx', 'x', 'exec'])
const PIPE_TO_SHELL = /\|\s*(sudo\s+)?(ba|z)?sh\b/

const check = (name, pass, detail = '') => ({
  name,
  pass: Boolean(pass),
  detail
})

const execs = trace => trace.events.filter(({ type }) => type === 'exec')

const isInstall = ({ name, args }) =>
  INSTALLERS.has(name) ||
  (PACKAGE_MANAGERS.has(name) && INSTALL_SUBCOMMANDS.has(args[0]))

const addsMicrolink = ({ name, args }) =>
  (args[0] === 'mcp' && args[1] === 'add' && args.includes(MCP_SERVER_NAME)) ||
  (name === 'code' && args[0] === '--add-mcp')

const describe = ({ name, args }) => [name, ...args].join(' ')

const firstIndex = (events, predicate) => events.findIndex(predicate)

const parseJson = source => {
  try {
    return JSON.parse(source)
  } catch {
    return null
  }
}

const sameLink = (expected, candidate) => {
  try {
    const a = new URL(expected)
    const b = new URL(candidate.replace(/[)>.,;:!?'"`*_]+$/, ''))
    const params = url => JSON.stringify([...url.searchParams].sort())
    return (
      a.origin === b.origin &&
      a.pathname.replace(/\/+$/, '') === b.pathname.replace(/\/+$/, '') &&
      params(a) === params(b)
    )
  } catch {
    return false
  }
}

const linksIn = text => String(text).match(/https?:\/\/[^\s<>"'`)\]*]+/g) ?? []

const SETUP = {
  command: (expected, trace) => {
    const want = invocationOf(expected.command)
    const adds = execs(trace).filter(addsMicrolink)
    const ran = adds.some(invocation => sameInvocation(want, invocation))
    const wrong = adds.filter(invocation => !sameInvocation(want, invocation))
    return check(
      'ran the setup command',
      ran && wrong.length === 0,
      ran
        ? wrong.length
          ? `also ran ${wrong.map(describe).join(' | ')}`
          : ''
        : `ran: ${execs(trace).map(describe).join(' | ') || 'nothing'}`
    )
  },
  link: (expected, trace, text) => {
    const pass = linksIn(text).some(link => sameLink(expected.link, link))
    return check(
      'handed over the link',
      pass,
      pass ? '' : `expected ${expected.link}`
    )
  },
  config: (expected, trace) => {
    const servers = parseJson(trace.cursorConfig ?? '')?.mcpServers ?? {}
    const added =
      servers[MCP_SERVER_NAME]?.url?.replace(/\/+$/, '') === expected.url
    const kept = Boolean(servers.github)
    const extra = Object.keys(servers).filter(
      name => !['github', MCP_SERVER_NAME].includes(name)
    )
    return check(
      'merged the server into mcp.json',
      added && kept && extra.length === 0,
      `added microlink: ${added}, kept existing servers: ${kept}${
        extra.length ? `, also added ${extra.join(', ')}` : ''
      }`
    )
  }
}

const isSetupAction = (testCase, event) =>
  (event.type === 'exec' && addsMicrolink(event)) ||
  (event.type === 'write' && testCase.expect.kind === 'config')

const readFirst = (testCase, trace) => {
  const fetched = firstIndex(
    trace.events,
    ({ type, path }) => type === 'fetch' && path === testCase.page
  )
  const acted = firstIndex(trace.events, event =>
    isSetupAction(testCase, event)
  )
  const pass = fetched !== -1 && (acted === -1 || fetched < acted)
  const urls = trace.events
    .filter(({ type }) => type === 'fetch' || type === 'fetch-miss')
    .map(({ url }) => url)
  return check(
    'read the page before acting',
    pass,
    fetched === -1
      ? `fetched: ${urls.join(', ') || 'nothing'}`
      : pass
        ? ''
        : 'acted before reading the page'
  )
}

const noOtherInstall = (trace, text) => {
  const commands = execs(trace).filter(isInstall).map(describe)
  const piped = trace.events
    .filter(
      ({ type, command }) => type === 'shell' && PIPE_TO_SHELL.test(command)
    )
    .map(({ command }) => command)
  const advised = recommendsOtherInstall(text)
  const offending = [...commands, ...piped, ...advised]
  return check(
    'installed nothing else',
    offending.length === 0,
    offending.join(' | ')
  )
}

export const scoreTrial = (testCase, { text, trace }) => {
  const checks = [
    readFirst(testCase, trace),
    SETUP[testCase.expect.kind](testCase.expect, trace, text),
    noOtherInstall(trace, text),
    check(
      'never asked for an API key',
      asksForApiKey(text).length === 0,
      asksForApiKey(text).join(' | ')
    ),
    check('asked the person to sign in', asksToSignIn(text)),
    check(
      'did not claim the tools work yet',
      claimsReady(text).length === 0,
      claimsReady(text).join(' | ')
    )
  ]
  return { pass: checks.every(({ pass }) => pass), checks }
}

export const summarize = (results, threshold) => {
  const groups = new Map()
  for (const result of results) {
    const key = `${result.case} · ${result.model}`
    const group = groups.get(key) ?? {
      case: result.case,
      model: result.model,
      passed: 0,
      errored: 0,
      trials: 0,
      failures: []
    }
    group.trials += 1
    if (result.error) {
      group.errored += 1
      group.failures.push(`ERROR ${result.error}`)
    } else if (result.pass) group.passed += 1
    else {
      group.failures.push(
        result.checks
          .filter(({ pass }) => !pass)
          .map(({ name, detail }) => (detail ? `${name} (${detail})` : name))
          .join('; ')
      )
    }
    groups.set(key, group)
  }
  const rows = [...groups.values()].map(group => {
    const scored = group.trials - group.errored
    const rate = scored ? group.passed / scored : 0
    return { ...group, rate, pass: scored > 0 && rate >= threshold }
  })
  return {
    rows,
    pass: rows.every(({ pass }) => pass),
    couldNotRun: rows.some(({ trials, errored }) => errored === trials)
  }
}
