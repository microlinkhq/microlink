import { sep } from 'node:path'

const placeholder = key =>
  new RegExp(`\\$\\{${key.replace(/[.$/]/g, '\\$&')}\\}`, 'g')

const substitute = (value, variables) => {
  if (typeof value === 'string') {
    return Object.entries(variables).reduce(
      (text, [key, replacement]) => text.replace(placeholder(key), replacement),
      value
    )
  }
  if (Array.isArray(value)) {
    return value.map(item => substitute(item, variables))
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        substitute(item, variables)
      ])
    )
  }
  return value
}

const userConfigValues = (manifest, userConfig) => {
  const defaults = Object.fromEntries(
    Object.entries(manifest.user_config ?? {})
      .filter(([, field]) => field.default !== undefined)
      .map(([key, field]) => [key, field.default])
  )
  return { ...defaults, ...userConfig }
}

export function resolveDesktopLaunch ({
  manifest,
  extensionPath,
  userConfig = {}
}) {
  const variables = { __dirname: extensionPath, '/': sep }
  for (const [key, value] of Object.entries(
    userConfigValues(manifest, userConfig)
  )) {
    variables[`user_config.${key}`] = String(value)
  }
  const { command, args = [], env = {} } = manifest.server.mcp_config
  return substitute({ command, args, env }, variables)
}
