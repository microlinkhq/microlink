import { getMcpConfigForManifest } from '@anthropic-ai/mcpb'

export async function resolveDesktopLaunch ({
  manifest,
  extensionPath,
  userConfig
}) {
  const { command, args, env } = await getMcpConfigForManifest({
    manifest,
    extensionPath,
    userConfig
  })
  return { command, args, env }
}
