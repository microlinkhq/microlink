import { performance } from 'node:perf_hooks'

import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'

import { createMicrolinkServer } from '../src/index.js'

const WARMUP_ITERATIONS = 100
const ITERATIONS = Number(process.env.ITERATIONS ?? 2000)
const BUDGET_P95_MS = 5

const REMOTE_OPTIONS = {
  fetch: globalThis.fetch,
  exclude: [
    'microlink_function',
    'microlink_login',
    'microlink_create_checkout_session',
    'microlink_get_checkout_session'
  ],
  apiKeyArgument: false,
  headerApiKey: false,
  agent: 'claude-ai',
  hints: 'remote'
}

const TOOLS_LIST_REQUEST = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/list'
})

async function statelessToolsList (options) {
  const server = createMicrolinkServer(options)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true
  })
  await server.connect(transport)
  const response = await transport.handleRequest(
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream'
      },
      body: TOOLS_LIST_REQUEST
    })
  )
  await response.text()
  await server.close()
}

const CONSTRUCTION_CASES = {
  'construct (stdio)': () => createMicrolinkServer(),
  'construct (remote)': () => createMicrolinkServer(REMOTE_OPTIONS)
}

const REQUEST_CASES = {
  'construct + stateless tools/list (remote)': () =>
    statelessToolsList(REMOTE_OPTIONS)
}

const percentile = (sorted, rank) =>
  sorted[Math.min(sorted.length - 1, Math.ceil(rank * sorted.length) - 1)]

async function measure (run) {
  for (let i = 0; i < WARMUP_ITERATIONS; i++) await run()
  const samples = new Float64Array(ITERATIONS)
  for (let i = 0; i < ITERATIONS; i++) {
    const start = performance.now()
    await run()
    samples[i] = performance.now() - start
  }
  const sorted = samples.sort()
  return {
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99)
  }
}

const timeOnce = async run => {
  const start = performance.now()
  await run()
  return performance.now() - start
}

const coldConstruct = await timeOnce(() =>
  createMicrolinkServer(REMOTE_OPTIONS)
)
const coldToolsList = await timeOnce(() => statelessToolsList(REMOTE_OPTIONS))
console.log(
  `first run after import (remote): construct ${coldConstruct.toFixed(
    3
  )} ms, construct + tools/list ${coldToolsList.toFixed(3)} ms`
)

const format = ms => `${ms.toFixed(3)} ms`
let withinBudget = true

async function report (cases, budgeted) {
  for (const [name, run] of Object.entries(cases)) {
    const { p50, p95, p99 } = await measure(run)
    if (budgeted) withinBudget &&= p95 <= BUDGET_P95_MS
    console.log(
      `${name}: p50 ${format(p50)}, p95 ${format(p95)}, p99 ${format(
        p99
      )} over ${ITERATIONS} runs`
    )
  }
}

await report(CONSTRUCTION_CASES, true)
console.log(
  `construction is ${
    withinBudget ? 'within' : 'OVER'
  } the ${BUDGET_P95_MS} ms p95 budget`
)
await report(REQUEST_CASES, false)
process.exitCode = withinBudget ? 0 : 1
