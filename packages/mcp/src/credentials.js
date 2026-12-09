import { configPathDisplay, readApiKey, writeConfig } from 'microlink.io/config'

const VISIBLE_PREFIX_LENGTH = 5
const MIN_MASKABLE_LENGTH = VISIBLE_PREFIX_LENGTH * 3

export const storedApiKey = () => readApiKey()

export const isApiKey = value => typeof value === 'string' && value !== ''

export function saveApiKey (apiKey, { retry }) {
  try {
    writeConfig({ apiKey })
    return { saved: true, configPath: configPathDisplay() }
  } catch (error) {
    return {
      saved: false,
      configPath: configPathDisplay(),
      reason: 'config_write_failed',
      message: `Could not save the API key: ${error.message}`,
      hint: `Make ${configPathDisplay()} writable for this server, or run \`microlink login\` in a terminal on this machine. ${retry}`
    }
  }
}

export const maskApiKey = apiKey =>
  apiKey.length < MIN_MASKABLE_LENGTH
    ? '…'
    : `${apiKey.slice(0, VISIBLE_PREFIX_LENGTH)}…`
