import { readFileSync } from 'node:fs'

const ALLOWED_TOOL = /^(ToolSearch|mcp__microlink__.+)$/
const BLOCK = 2

const block = reason => {
  process.stderr.write(reason)
  process.exit(BLOCK)
}

const readToolName = () => {
  try {
    const text = readFileSync(0, 'utf8')
    const json = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
    return JSON.parse(json)?.tool_name
  } catch {
    return undefined
  }
}

const toolName = readToolName()

if (typeof toolName !== 'string') {
  block('Unreadable hook input; the tool call is blocked.')
}

const alsoAllowed = new Set(process.argv.slice(2))

if (!ALLOWED_TOOL.test(toolName) && !alsoAllowed.has(toolName)) {
  block(`${toolName} is not available in this eval; only Microlink tools are.`)
}
