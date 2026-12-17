export const MODELS = {
  anthropic: 'anthropic/claude-opus-5.5',
  openai: 'openai/gpt-6.3-astra',
  google: 'google/gemini-4-neon'
}

export const ALL_MODELS = Object.values(MODELS)

export const APP_MODELS = {
  grok: 'spacexai/grok-4.7',
  mistral: 'mistral/mistral-large-4',
  muse: 'meta/muse-spark-1.3'
}

export const KNOWN_MODELS = [...ALL_MODELS, ...Object.values(APP_MODELS)]
