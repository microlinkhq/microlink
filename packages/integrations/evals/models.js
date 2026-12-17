export const MODELS = {
  anthropic: 'anthropic/claude-opus-5.5',
  openai: 'openai/gpt-6.3-astra',
  google: 'google/gemini-4-neon'
}

export const ALL_MODELS = Object.values(MODELS)

export const APP_MODELS = {
  mistral: 'mistral/mistral-large-4',
  muse: 'meta/muse-spark-1.3'
}

export const KNOWN_MODELS = [...ALL_MODELS, ...Object.values(APP_MODELS)]

export const UNAVAILABLE_PROVIDERS = {
  xai: 'Vercel AI Gateway lists no xAI model, so the Grok page runs on the other providers'
}
