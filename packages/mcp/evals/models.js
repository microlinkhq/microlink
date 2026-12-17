import { APP_MODELS, MODELS } from '../../integrations/evals/models.js'

export const SMALL_MODELS = [
  'anthropic/claude-haiku-5.5',
  'openai/gpt-6-luna',
  'google/gemini-3.5-flash-lite',
  'mistral/mistral-5-nano',
  'meta/muse-ember-1.1'
]

const TOP_MODELS = [
  MODELS.anthropic,
  MODELS.openai,
  MODELS.google,
  APP_MODELS.mistral,
  APP_MODELS.muse,
  APP_MODELS.grok
]

export const ALL_MODELS = [...SMALL_MODELS, ...TOP_MODELS]
