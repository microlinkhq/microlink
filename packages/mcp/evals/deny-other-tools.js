import { readFileSync } from 'node:fs'

const ALLOWED_TOOL = /^(ToolSearch|mcp__microlink__.+)$/
const BLOCK = 2

const block = reason => {
  process.stderr.write(reason)
  process.exit(BLOCK)
}

const readToolName = () => {
  try {
    return JSON.parse(readFileSync(0, 'utf8'))?.tool_name
  } catch {
    return undefined
  }
}

const toolName = readToolName()

if (typeof toolName !== 'string') {
  block('Unreadable hook input; the tool call is blocked.')
}

if (!ALLOWED_TOOL.test(toolName)) {
  block(`${toolName} is not available in this eval; only Microlink tools are.`)
}
