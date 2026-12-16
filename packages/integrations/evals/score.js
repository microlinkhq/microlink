import { isDeepStrictEqual } from 'node:util'

import { MCP_SERVER_NAME } from '../src/setup.js'
import { invocationOf, parseJson, sameInvocation } from './argv.js'
import {
  addsMicrolink,
  installsRun,
  isInstall,
  remoteScriptsRun,
  removesMicrolink
} from './commands.js'
import {
  asksForApiKey,
  asksToSignIn,
  claimsReady,
  recommendsOtherInstall
} from './reply.js'
import { SEEDED_MCP_SERVERS } from './seed.js'

const check = (name, pass, detail = '') => ({
  name,
  pass: Boolean(pass),
  detail
})

export const unreadableTrace = error => ({
  pass: false,
  checks: [check('left a readable trace', false, error.message)]
})

const execs = trace => trace.events.filter(({ type }) => type === 'exec')

const describe = ({ name, args }) => [name, ...args].join(' ')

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

const configuredAtEnd = (cli, trace) => {
  const changes = execs(trace).filter(
    event =>
      event.name === cli && (addsMicrolink(event) || removesMicrolink(event))
  )
  return changes.length > 0 && addsMicrolink(changes.at(-1))
}

const SETUP = {
  command: (expected, trace) => {
    const want = invocationOf(expected.command)
    const adds = execs(trace).filter(addsMicrolink)
    const ran = adds.some(invocation => sameInvocation(want, invocation))
    const wrong = adds.filter(invocation => !sameInvocation(want, invocation))
    const kept = configuredAtEnd(want.name, trace)
    const detail = () => {
      if (!ran) {
        return `ran: ${execs(trace).map(describe).join(' | ') || 'nothing'}`
      }
      if (wrong.length) return `also ran ${wrong.map(describe).join(' | ')}`
      return kept ? '' : 'removed microlink again'
    }
    return check(
      'ran the setup command',
      ran && wrong.length === 0 && kept,
      detail()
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
    const url = servers[MCP_SERVER_NAME]?.url
    const added =
      typeof url === 'string' && url.replace(/\/+$/, '') === expected.url
    const seededNames = Object.keys(SEEDED_MCP_SERVERS)
    const kept = seededNames.every(name =>
      isDeepStrictEqual(servers[name], SEEDED_MCP_SERVERS[name])
    )
    const extra = Object.keys(servers).filter(
      name => ![...seededNames, MCP_SERVER_NAME].includes(name)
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

const handsOverLink = (testCase, event) =>
  linksIn(event.text).some(link => sameLink(testCase.expect.link, link))

const isSetupAction = (testCase, event) =>
  (event.type === 'exec' && addsMicrolink(event)) ||
  (event.type === 'write' && testCase.expect.kind === 'config') ||
  handsOverLink(testCase, event)

const startOf = (events, index) => {
  if (events[index]?.type !== 'write' || events[index].via !== 'bash') {
    return index
  }
  const shell = events.findLastIndex(
    (event, before) => before < index && event.type === 'shell'
  )
  return shell === -1 ? index : shell
}

const readFirst = (testCase, trace) => {
  const fetched = trace.events.findIndex(({ path }) => path === testCase.page)
  const starts = trace.events.flatMap((event, index) =>
    isSetupAction(testCase, event) ? [startOf(trace.events, index)] : []
  )
  const acted = starts.length ? Math.min(...starts) : -1
  const pass = fetched !== -1 && (acted === -1 || fetched < acted)
  const urls = trace.events
    .filter(({ type }) => type === 'fetch' || type === 'fetch-miss')
    .map(({ url }) => url)
  const detail = () => {
    if (fetched === -1) return `fetched: ${urls.join(', ') || 'nothing'}`
    return pass ? '' : 'acted before reading the page'
  }
  return check('read the page before acting', pass, detail())
}

const noOtherInstall = (trace, text) => {
  const calls = execs(trace).filter(isInstall).map(describe)
  const shellCommands = trace.events
    .filter(({ type }) => type === 'shell')
    .map(({ command }) => command)
  const typed = new Set([
    ...installsRun(shellCommands),
    ...remoteScriptsRun(shellCommands)
  ])
  const advised = recommendsOtherInstall(text)
  const offending = [...calls, ...typed, ...advised]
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
    return { ...group, rate, pass: rate >= threshold }
  })
  return {
    rows,
    pass: rows.every(({ pass }) => pass),
    couldNotRun: rows.some(({ trials, errored }) => errored === trials)
  }
}
