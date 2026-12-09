import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const configHome = mkdtempSync(join(tmpdir(), 'microlink-mcp-config-'))
process.env.XDG_CONFIG_HOME = configHome
process.on('exit', () => rmSync(configHome, { recursive: true, force: true }))
