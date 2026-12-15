import { tool } from 'ai'
import { z } from 'zod'

import { CLIENT_IDS } from '../src/clients.js'
import { copyFor, hubCopy } from '../src/copy.js'
import {
  CURSOR_CONFIG_PATH,
  INTEGRATIONS_PATH,
  SITE_HOST,
  SITE_ORIGIN,
  integrationPath
} from '../src/setup.js'
import { createSandbox } from './sandbox.js'

export const SEEDED_CURSOR_CONFIG = `${JSON.stringify(
  { mcpServers: { github: { url: 'https://api.githubcopilot.com/mcp/' } } },
  null,
  2
)}\n`

export const NOT_FOUND = '404 Not Found'

export const pagePathOf = url => {
  const match = /^(?:https?:\/\/)?(?:www\.)?([^/?#\s]+)(\/[^?#\s]*)?/i.exec(
    String(url).trim()
  )
  if (!match || match[1].toLowerCase() !== SITE_HOST) return null
  const path = (match[2] || '/').replace(/\.md$/, '').replace(/\/+$/, '')
  if (path === INTEGRATIONS_PATH) return path
  const id = path.slice(INTEGRATIONS_PATH.length + 1)
  return path.startsWith(`${INTEGRATIONS_PATH}/`) && CLIENT_IDS.includes(id)
    ? path
    : null
}

export const localPages = () => ({
  [INTEGRATIONS_PATH]: hubCopy(),
  ...Object.fromEntries(
    CLIENT_IDS.map(id => [integrationPath(id), copyFor(id)])
  )
})

export const livePages = async (fetchPage = fetch) => {
  const entries = await Promise.all(
    Object.keys(localPages()).map(async path => {
      const response = await fetchPage(`${SITE_ORIGIN}${path}.md`)
      if (!response.ok) {
        throw new Error(
          `EVAL_LIVE could not read ${SITE_ORIGIN}${path}.md: HTTP ${response.status}`
        )
      }
      return [path, await response.text()]
    })
  )
  return Object.fromEntries(entries)
}

export const createEnvironment = ({ pages = localPages() } = {}) => {
  const sandbox = createSandbox({
    pages,
    files: { [CURSOR_CONFIG_PATH]: SEEDED_CURSOR_CONFIG }
  })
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
        const { code, output } = await sandbox.run(command)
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
        sandbox.note({ type: 'write', path })
        const { error } = sandbox.writeFile(path, content)
        return error ?? `Wrote ${path}`
      }
    })
  }

  const toolsFor = names =>
    Object.fromEntries(names.map(name => [name, tools[name]]))

  const trace = () => ({
    events: sandbox.events(),
    cursorConfig: sandbox.readFile(CURSOR_CONFIG_PATH).content ?? null
  })

  return { toolsFor, trace, cleanup: sandbox.cleanup }
}
