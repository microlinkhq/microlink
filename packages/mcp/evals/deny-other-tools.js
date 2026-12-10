import { readFileSync } from 'node:fs'

const ALLOWED_TOOL = /^(ToolSearch|mcp__microlink__.+)$/
const BLOCK = 2

const { tool_name: toolName } = JSON.parse(readFileSync(0, 'utf8'))

if (!ALLOWED_TOOL.test(toolName)) {
  process.stderr.write(
    `${toolName} is not available in this eval; only Microlink tools are.`
  )
  process.exit(BLOCK)
}
