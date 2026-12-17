import { APP_MODELS, MODELS } from '../../integrations/evals/models.js'

export const GATEWAY_MODELS = [
  MODELS.anthropic,
  'anthropic/claude-haiku-5.5',
  MODELS.openai,
  'openai/gpt-6-luna',
  MODELS.google,
  'google/gemini-3.5-flash-lite',
  APP_MODELS.mistral,
  'mistral/mistral-5-nano',
  APP_MODELS.muse,
  'meta/muse-ember-1.1',
  APP_MODELS.grok
]
