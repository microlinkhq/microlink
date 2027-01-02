import type { ParsePrompt, ParserOptions } from './core.js'

export type {
  ParsePrompt,
  ParserOptions,
  Prompt,
  PromptAction,
  PromptModel,
  PromptSegment,
  SearchType
} from './core.js'
export { ACTIONS, withoutUrl } from './core.js'

export function createParser(options?: ParserOptions): ParsePrompt

export const parse: ParsePrompt
