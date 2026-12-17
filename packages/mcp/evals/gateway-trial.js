import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { dynamicTool, generateText, isStepCount, jsonSchema, tool } from 'ai'
import { mkdtempSync, rmSync } from 'node:fs'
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
const FETCH_USER_AGENT = 'Mozilla/5.0 (compatible; assistant-web-fetch/1.0)'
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

export const fetchPage = async (url, fetchUrl = fetch, signal) => {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  const response = await fetchUrl(url, {
    headers: { 'user-agent': FETCH_USER_AGENT },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  })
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

const webFetchTool = record =>
  tool({
    description: 'Fetch a web page and return its text.',
    inputSchema: z.object({ url: z.string().describe('The URL to fetch') }),
    execute: (input, { abortSignal } = {}) =>
      record('WebFetch', input, async () => ({
        result: await fetchPage(input.url, fetch, abortSignal)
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
  connect = connectServer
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
        WebFetch: webFetchTool(record)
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
