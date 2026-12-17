import { tool } from 'ai'
import { z } from 'zod'

import { NOT_FOUND, localPages, pagePathOf } from './pages.js'
import { createSandbox } from './sandbox.js'

export const createEnvironment = ({ pages = localPages() } = {}) => {
  const sandbox = createSandbox({ pages })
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
        const { code, output } = await sandbox.run(command)
        return `${output}${
          output.endsWith('\n') || !output ? '' : '\n'
        }exit code: ${code}`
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

  const trace = () => ({ events: eventsWithReplies(), recordsAnswers: true })

  return { toolsFor, noteStep, trace, cleanup: sandbox.cleanup }
}
