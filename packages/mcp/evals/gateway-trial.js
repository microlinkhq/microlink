import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { dynamicTool, generateText, isStepCount, jsonSchema, tool } from 'ai'
import { lookup } from 'node:dns/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { isIP } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ipaddr from 'ipaddr.js'
import { Agent, fetch as request } from 'undici'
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
const REFUSE_HTTP = 'Refusing to fetch a non-http address.'
const REFUSE_ADDRESS = 'Refusing to fetch a non-public address.'

const resolveHost = hostname => lookup(hostname, { all: true, verbatim: true })

const hostAddress = hostname =>
  hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname

const routableAddress = address => {
  const parsed = ipaddr.process(address)
  if (parsed.kind() === 'ipv6' && parsed.range() === 'rfc6052') {
    const [high, low] = parsed.parts.slice(-2)
    return ipaddr.fromByteArray([high >> 8, high & 0xff, low >> 8, low & 0xff])
  }
  return parsed
}

const isPublicUnicast = address => {
  try {
    return routableAddress(address).range() === 'unicast'
  } catch {
    return false
  }
}

const addressFamily = address =>
  ipaddr.parse(address).kind() === 'ipv6' ? 6 : 4

const recordsOf = value => {
  const list = Array.isArray(value) ? value : value ? [value] : []
  return list.map(record => {
    const address = typeof record === 'string' ? record : record.address
    return { address, family: addressFamily(address) }
  })
}

const createLookup = resolve => {
  const pins = new Map()
  return (hostname, options, callback) => {
    let pending = pins.get(hostname)
    if (!pending) {
      pending = Promise.resolve()
        .then(() => resolve(hostname))
        .then(value => {
          const records = recordsOf(value)
          if (
            records.length === 0 ||
            records.some(record => !isPublicUnicast(record.address))
          ) {
            throw new Error(REFUSE_ADDRESS)
          }
          return records
        })
      pins.set(hostname, pending)
    }
    pending.then(
      records => {
        if (options?.all) callback(null, records)
        else callback(null, records[0].address, records[0].family)
      },
      error => callback(error)
    )
  }
}

const acceptHost = (lookup, host) =>
  new Promise((resolve, reject) => {
    lookup(host, { all: true }, (error, records) =>
      error ? reject(error) : resolve(records)
    )
  })
const FETCH_TEXT_LIMIT = 20_000
const FETCH_BYTE_LIMIT = 256 * 1024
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

const release = response => response.body?.cancel()

const blankRanges = (text, ranges) => {
  if (ranges.length === 0) return text
  let out = ''
  let cursor = 0
  for (const [from, to] of ranges) {
    out += text.slice(cursor, from) + ' '.repeat(to - from)
    cursor = to
  }
  return out + text.slice(cursor)
}

const isSpace = character =>
  character === ' ' ||
  character === '\n' ||
  character === '\t' ||
  character === '\r' ||
  character === '\f'

const tagAt = (html, index) => {
  const head = /^(<\/?)([a-zA-Z][\w:-]*)/i.exec(html.slice(index))
  if (!head) return null
  const tag = {
    closing: head[1] === '</',
    name: head[2].toLowerCase(),
    end: -1
  }
  let cursor = index + head[0].length
  while (cursor < html.length) {
    while (cursor < html.length && isSpace(html[cursor])) cursor++
    if (cursor >= html.length) return tag
    if (html[cursor] === '>') return { ...tag, end: cursor + 1 }
    if (html[cursor] === '/') {
      cursor++
      continue
    }
    while (
      cursor < html.length &&
      !isSpace(html[cursor]) &&
      html[cursor] !== '=' &&
      html[cursor] !== '>' &&
      html[cursor] !== '/'
    ) {
      cursor++
    }
    if (html[cursor] !== '=') continue
    cursor++
    while (cursor < html.length && isSpace(html[cursor])) cursor++
    const opener = html[cursor]
    if (opener === '"' || opener === "'") {
      cursor++
      while (cursor < html.length && html[cursor] !== opener) cursor++
      if (cursor >= html.length) return tag
      cursor++
      continue
    }
    while (
      cursor < html.length &&
      !isSpace(html[cursor]) &&
      html[cursor] !== '>'
    ) {
      cursor++
    }
  }
  return tag
}

const closingTag = (html, name, from) => {
  const closer = new RegExp(`</${name}\\s*>`, 'ig')
  closer.lastIndex = from
  const found = closer.exec(html)
  if (!found) return null
  return { start: found.index, end: found.index + found[0].length }
}

const maskMarkup = html => {
  let openAt = -1
  let cursor = 0
  const blanks = []
  while (cursor < html.length) {
    const start = html.indexOf('<', cursor)
    if (start < 0) break
    if (html.startsWith('<!--', start)) {
      const close = html.indexOf('-->', start + 4)
      const end = close < 0 ? html.length : close + 3
      blanks.push([start, end])
      cursor = end
      continue
    }
    const tag = tagAt(html, start)
    if (!tag) {
      cursor = start + 1
      continue
    }
    const hidesText = tag.name === 'script' || tag.name === 'style'
    if (hidesText && !tag.closing) {
      openAt = start
      if (tag.end < 0) return { text: blankRanges(html, blanks), openAt }
      const close = closingTag(html, tag.name, tag.end)
      if (!close) return { text: blankRanges(html, blanks), openAt }
      blanks.push([start, close.end])
      openAt = -1
      cursor = close.end
      continue
    }
    const literal = tag.name === 'textarea' || tag.name === 'title'
    if (literal && !tag.closing) {
      if (tag.end < 0) break
      blanks.push([start, tag.end])
      const close = closingTag(html, tag.name, tag.end)
      if (!close) {
        cursor = html.length
        continue
      }
      blanks.push([close.start, close.end])
      cursor = close.end
      continue
    }
    if (tag.end < 0) break
    blanks.push([start, tag.end])
    cursor = tag.end
  }
  return { text: blankRanges(html, blanks), openAt }
}

const pageText = html => {
  const { text, openAt } = maskMarkup(html)
  const kept = openAt < 0 ? text : text.slice(0, openAt)
  return kept.replace(/\s+/g, ' ').slice(0, FETCH_TEXT_LIMIT)
}

const finishReader = reader =>
  Promise.resolve()
    .then(() => reader.cancel?.())
    .then(
      () => undefined,
      () => undefined
    )

const readPage = async response => {
  const reader = response.body?.getReader?.()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let raw = ''
  let bytes = 0
  try {
    while (bytes < FETCH_BYTE_LIMIT) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value?.byteLength) continue
      const room = FETCH_BYTE_LIMIT - bytes
      const piece = value.byteLength > room ? value.subarray(0, room) : value
      bytes += piece.byteLength
      raw += decoder.decode(piece, { stream: true })
      if (maskMarkup(raw).openAt >= 0) continue
      if (pageText(raw).length >= FETCH_TEXT_LIMIT) break
    }
    raw += decoder.decode()
  } finally {
    await finishReader(reader)
  }
  return pageText(raw)
}

export const fetchPage = async (
  url,
  fetchUrl = request,
  signal,
  resolve = resolveHost
) => {
  const lookup = createLookup(resolve)
  const dispatcher = new Agent({ connect: { lookup } })
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  try {
    let current = url
    for (let hop = 0; hop <= FETCH_REDIRECTS; hop++) {
      const parsed = new URL(current)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(REFUSE_HTTP)
      }
      const host = hostAddress(parsed.hostname)
      if (isIP(host)) {
        if (!isPublicUnicast(host)) throw new Error(REFUSE_ADDRESS)
      } else {
        await acceptHost(lookup, host)
      }
      const response = await fetchUrl(current, {
        dispatcher,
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
        await release(response)
        current = next
        continue
      }
      if (!response.ok) {
        await release(response)
        const status = [response.status, response.statusText]
        return `The server returned HTTP ${status.filter(Boolean).join(' ')}.`
      }
      return await readPage(response)
    }
  } finally {
    await dispatcher.close()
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
    let failure
    try {
      await client.close()
    } catch (error) {
      failure = error
    }
    try {
      rmSync(configHome, { recursive: true, force: true })
    } catch (error) {
      failure = failure ?? error
    }
    if (failure) throw failure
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
  return { client, close, configHome }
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

const webFetchTool = (record, resolve, fetchUrl) =>
  tool({
    description: 'Fetch a web page and return its text.',
    inputSchema: z.object({ url: z.string().describe('The URL to fetch') }),
    execute: (input, { abortSignal } = {}) =>
      record('WebFetch', input, async () => ({
        result: await fetchPage(input.url, fetchUrl, abortSignal, resolve)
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
  resolve,
  fetchUrl,
  onCharge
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
  let result
  try {
    server = await connect(apiKey)
    const { client } = server
    const generated = await generate({
      model,
      system: systemPrompt(client.getInstructions()),
      prompt: testCase.prompt,
      tools: {
        ...(await microlinkTools(client, record)),
        WebFetch: webFetchTool(record, resolve, fetchUrl)
      },
      stopWhen: isStepCount(MAX_STEPS),
      abortSignal: AbortSignal.timeout(TRIAL_TIMEOUT_MS),
      providerOptions: { gateway: { caching: 'auto' } },
      onStepFinish: step => {
        const spent = Number(step.providerMetadata?.gateway?.cost ?? 0)
        spentOnFailure += spent
        onCharge?.(spent)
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
      result = outcome({ ...spent, pass: false, checks: [], error: invalid })
    } else {
      const { passed, checks } = scoreRun(testCase.checks, run)
      result = outcome({
        ...spent,
        pass: passed,
        checks: Object.entries(checks).map(([name, pass]) => ({ name, pass }))
      })
    }
  } catch (error) {
    result = outcome({
      pass: false,
      checks: [],
      error: error.message,
      cost: spentOnFailure
    })
  }
  try {
    await server?.close()
  } catch (error) {
    if (!result) throw error
    result = { ...result, cleanupError: error.message }
  }
  return result
}
