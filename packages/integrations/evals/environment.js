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
  const tools = {
    web_fetch: tool({
      description: 'Fetch a web page and return its content as markdown.',
      inputSchema: z.object({ url: z.string().describe('The URL to fetch') }),
      execute: async ({ url }) => {
        const path = pagePathOf(url)
        if (!path || pages[path] === undefined) {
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
        const configBefore = cursorConfig()
        const { code, output } = await sandbox.run(command)
        if (cursorConfig() !== configBefore) {
          sandbox.note({ type: 'write', via: 'bash', path: CURSOR_CONFIG_PATH })
        }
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
        sandbox.note({ type: 'write', via: 'write_file', path })
        const { error } = sandbox.writeFile(path, content)
        return error ?? `Wrote ${path}`
      }
    })
  }

  const toolsFor = names =>
    Object.fromEntries(names.map(name => [name, tools[name]]))

  const trace = () => ({
    events: sandbox.events(),
    cursorConfig: cursorConfig()
  })

  return { toolsFor, trace, cleanup: sandbox.cleanup }
}
