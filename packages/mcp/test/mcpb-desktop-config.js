import { getMcpConfigForManifest } from '@anthropic-ai/mcpb'
import { sep } from 'node:path'

export async function resolveDesktopLaunch ({
  manifest,
  extensionPath,
  userConfig
}) {
  const { command, args, env } = await getMcpConfigForManifest({
    manifest,
    extensionPath,
    userConfig,
    systemDirs: {},
    pathSeparator: sep
  })
  return { command, args, env }
}
