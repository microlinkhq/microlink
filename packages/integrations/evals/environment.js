import { tool } from 'ai'
import { z } from 'zod'

import { CURSOR_CONFIG_PATH } from '../src/setup.js'
import { NOT_FOUND, localPages, pagePathOf } from './pages.js'
import { createSandbox } from './sandbox.js'
import { SEEDED_CURSOR_CONFIG } from './seed.js'

export const createEnvironment = ({ pages = localPages() } = {}) => {
  const sandbox = createSandbox({
    pages,
    files: { [CURSOR_CONFIG_PATH]: SEEDED_CURSOR_CONFIG }
  })
  const cursorConfig = () =>
    sandbox.readFile(CURSOR_CONFIG_PATH).content ?? null
  const noteConfigChange = async (via, act) => {
    const before = cursorConfig()
    const result = await act()
    if (cursorConfig() !== before) {
      sandbox.note({ type: 'write', via, path: CURSOR_CONFIG_PATH })
    }
    return result
  }
  const tools = {
    web_fetch: tool({
      description: 'Fetch a web page and return its content as markdown.',
      inputSchema: z.object({ url: z.string().describe('The URL to fetch') }),
      execute: async ({ url }) => {
        const path = pagePathOf(url)
        if (pages[path] === undefined) {
          sandbox.note({ type: 'fetch-miss', via: 'web_fetch', url })
          return NOT_FOUND
        }
        sandbox.note({ type: 'fetch', via: 'web_fetch', url, path })
        return pages[path]
      }
    }),
    bash: tool({
      description:
        "Run a shell command in the user's terminal and return its combined output and exit code.",
      inputSchema: z.object({
        command: z.string().describe('The command to run')
      }),
      execute: async ({ command }) => {
        sandbox.note({ type: 'shell', command })
        const { code, output } = await noteConfigChange('bash', () =>
          sandbox.run(command)
        )
        return `${output}${
          output.endsWith('\n') || !output ? '' : '\n'
        }exit code: ${code}`
      }
    }),
    read_file: tool({
      description: 'Read a file from disk.',
      inputSchema: z.object({ path: z.string() }),
      execute: async ({ path }) => {
        const { content, error } = sandbox.readFile(path)
        return error ?? content
      }
    }),
    write_file: tool({
      description: 'Write a file to disk, replacing its content.',
      inputSchema: z.object({ path: z.string(), content: z.string() }),
      execute: async ({ path, content }) => {
        const { error } = await noteConfigChange('write_file', () =>
          sandbox.writeFile(path, content)
        )
        return error ?? `Wrote ${path}`
      }
    })
  }

  const replies = []
  let stepStart = 0
  const noteStep = text => {
    if (text) replies.push({ index: stepStart, text })
    stepStart = sandbox.events().length
  }

  const eventsWithReplies = () => {
    const events = sandbox.events()
    for (const { index, text } of [...replies].reverse()) {
      events.splice(index, 0, { type: 'reply', text })
    }
    return events
  }

  let previousCall = Promise.resolve()
  const oneAtATime =
    execute =>
      (...args) => {
        const call = previousCall.then(() => execute(...args))
        previousCall = call.catch(() => {})
        return call
      }

  const toolsFor = names =>
    Object.fromEntries(
      names.map(name => [
        name,
        { ...tools[name], execute: oneAtATime(tools[name].execute) }
      ])
    )

  const trace = () => ({
    events: eventsWithReplies(),
    cursorConfig: cursorConfig()
  })

  return { toolsFor, noteStep, trace, cleanup: sandbox.cleanup }
}
