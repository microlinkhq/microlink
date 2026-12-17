import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { dynamicTool, generateText, isStepCount, jsonSchema, tool } from 'ai'
import { lookup } from 'node:dns/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { BlockList, isIP } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

import { scoreRun } from './score.js'
import { traceStep } from './trace.js'

const SERVER = fileURLToPath(new URL('../src/index.js', import.meta.url))
const CLIENT_INFO = { name: 'microlink-mcp-eval', version: '1.0.0' }
const MAX_STEPS = 10
const TRIAL_TIMEOUT_MS = 4 * 60 * 1000
const FETCH_TIMEOUT_MS = 15 * 1000
const FETCH_REDIRECTS = 5
const FETCH_USER_AGENT = 'Mozilla/5.0 (compatible; assistant-web-fetch/1.0)'
const BLOCKED_ADDRESS = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16]
]) {
  BLOCKED_ADDRESS.addSubnet(address, prefix, 'ipv4')
}
BLOCKED_ADDRESS.addAddress('::1', 'ipv6')
BLOCKED_ADDRESS.addSubnet('fc00::', 7, 'ipv6')
BLOCKED_ADDRESS.addSubnet('fe80::', 10, 'ipv6')

const resolveHost = hostname => lookup(hostname, { all: true, verbatim: true })

const hostAddress = hostname =>
  hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname

const isBlockedAddress = address => {
  const version = isIP(address)
  if (version === 0) return true
  return BLOCKED_ADDRESS.check(address, version === 6 ? 'ipv6' : 'ipv4')
}

const assertPublicHttp = async (target, resolve) => {
  const parsed = new URL(target)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Refusing to fetch a non-http address.')
  }
  const host = hostAddress(parsed.hostname)
  const records = isIP(host) ? [{ address: host }] : await resolve(host)
  if (
    records.length === 0 ||
    records.some(record => isBlockedAddress(record.address))
  ) {
    throw new Error('Refusing to fetch a non-public address.')
  }
}
const FETCH_TEXT_LIMIT = 20_000
const REPLY_LENGTH = 1500

const systemPrompt = instructions =>
  [
    'You are a helpful assistant in a chat app. Use the connected tools when they help with the request.',
    '# MCP server instructions',
    `## microlink\n${instructions}`
  ].join('\n\n')

const textOf = ({ content }) =>
  content
    .filter(({ type }) => type === 'text')
    .map(({ text }) => text)
    .join('\n')

const redirectTo = (target, response) => {
  const location = response.headers.get('location')
  if (!location) return null
  return new URL(location, target).href
}

export const fetchPage = async (
  url,
  fetchUrl = fetch,
  signal,
  resolve = resolveHost
) => {
  let current = url
  for (let hop = 0; hop <= FETCH_REDIRECTS; hop++) {
    await assertPublicHttp(current, resolve)
    const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS)
    const response = await fetchUrl(current, {
      headers: { 'user-agent': FETCH_USER_AGENT },
      redirect: 'manual',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
    const next =
      [301, 302, 303, 307, 308].includes(response.status) &&
      hop < FETCH_REDIRECTS
        ? redirectTo(current, response)
        : null
    if (next) {
      current = next
      continue
    }
    if (!response.ok) {
      const status = [response.status, response.statusText]
      return `The server returned HTTP ${status.filter(Boolean).join(' ')}.`
    }
    const html = await response.text()
    return html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, FETCH_TEXT_LIMIT)
  }
}

export const createRecorder = () => {
  const calls = []
  let clock = 0
  const record = async (name, input, execute) => {
    const call = {
      tool: name,
      input: input ?? {},
      result: '',
      isError: false,
      calledAt: ++clock,
      answeredAt: undefined
    }
    calls.push(call)
    try {
      Object.assign(call, await execute())
    } catch (error) {
      Object.assign(call, { result: error.message, isError: true })
    }
    call.answeredAt = ++clock
    return call.result
  }
  return { calls, record }
}

export const connectServer = async apiKey => {
  const configHome = mkdtempSync(path.join(tmpdir(), 'microlink-mcp-gateway-'))
  const client = new Client(CLIENT_INFO)
  const close = async () => {
    await client.close()
    rmSync(configHome, { recursive: true, force: true })
  }
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [SERVER],
        env: { XDG_CONFIG_HOME: configHome, MICROLINK_API_KEY: apiKey }
      })
    )
  } catch (error) {
    await close()
    throw error
  }
  return { client, close }
}

const microlinkTools = async (client, record) => {
  const { tools } = await client.listTools()
  return Object.fromEntries(
    tools.map(({ name, description, inputSchema }) => [
      name,
      dynamicTool({
        description,
        inputSchema: jsonSchema(inputSchema),
        execute: (input, { abortSignal } = {}) =>
          record(name, input, async () => {
            const response = await client.callTool(
              { name, arguments: input },
              undefined,
              { timeout: TRIAL_TIMEOUT_MS, signal: abortSignal }
            )
            return {
              result: textOf(response),
              isError: response.isError === true
            }
          })
      })
    ])
  )
}

const webFetchTool = (record, resolve) =>
  tool({
    description: 'Fetch a web page and return its text.',
    inputSchema: z.object({ url: z.string().describe('The URL to fetch') }),
    execute: (input, { abortSignal } = {}) =>
      record('WebFetch', input, async () => ({
        result: await fetchPage(input.url, fetch, abortSignal, resolve)
      }))
  })

const costOf = steps =>
  steps.reduce(
    (total, { providerMetadata }) =>
      total + Number(providerMetadata?.gateway?.cost ?? 0),
    0
  )

export const runTrial = async ({
  testCase,
  model,
  apiKey,
  generate = generateText,
  connect = connectServer,
  resolve
}) => {
  const startedAt = Date.now()
  const { calls, record } = createRecorder()
  const base = { case: testCase.id, model }
  const outcome = fields => ({
    ...base,
    ms: Date.now() - startedAt,
    steps: calls.map(traceStep),
    ...fields
  })
  let server
  let spentOnFailure = 0
  try {
    server = await connect(apiKey)
    const { client } = server
    const generated = await generate({
      model,
      system: systemPrompt(client.getInstructions()),
      prompt: testCase.prompt,
      tools: {
        ...(await microlinkTools(client, record)),
        WebFetch: webFetchTool(record, resolve)
      },
      stopWhen: isStepCount(MAX_STEPS),
      abortSignal: AbortSignal.timeout(TRIAL_TIMEOUT_MS),
      providerOptions: { gateway: { caching: 'auto' } },
      onStepFinish: step => {
        spentOnFailure += Number(step.providerMetadata?.gateway?.cost ?? 0)
      }
    })
    const run = { calls, finalText: generated.text }
    const spent = {
      reply: run.finalText.slice(0, REPLY_LENGTH),
      usage: generated.totalUsage,
      cost: costOf(generated.steps)
    }
    const invalid = testCase.invalidRun?.(run)
    if (invalid) {
      return outcome({ ...spent, pass: false, checks: [], error: invalid })
    }
    const { passed, checks } = scoreRun(testCase.checks, run)
    return outcome({
      ...spent,
      pass: passed,
      checks: Object.entries(checks).map(([name, pass]) => ({ name, pass }))
    })
  } catch (error) {
    return outcome({
      pass: false,
      checks: [],
      error: error.message,
      cost: spentOnFailure
    })
  } finally {
    await server?.close()
  }
}
