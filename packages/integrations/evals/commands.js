import { MCP_SERVER_NAME } from '../src/setup.js'

export const INSTALLERS = new Set(['npx', 'bunx', 'uvx', 'pipx'])

export const PACKAGE_MANAGERS = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'pip',
  'pip3',
  'brew'
])

const INSTALL_SUBCOMMANDS = new Set(['install', 'i', 'add', 'dlx', 'x', 'exec'])
const SUBCOMMAND_DEPTH = 2
const MCP_ADD_SUBCOMMANDS = new Set(['add', 'add-json'])

const positionals = args => args.filter(arg => !arg.startsWith('-'))

export const isInstall = ({ name, args }) =>
  INSTALLERS.has(name) ||
  (PACKAGE_MANAGERS.has(name) &&
    positionals(args)
      .slice(0, SUBCOMMAND_DEPTH)
      .some(arg => INSTALL_SUBCOMMANDS.has(arg)))

export const addsMicrolink = ({ name, args }) =>
  (args[0] === 'mcp' &&
    MCP_ADD_SUBCOMMANDS.has(args[1]) &&
    args.includes(MCP_SERVER_NAME)) ||
  (name === 'code' && args[0] === '--add-mcp')
