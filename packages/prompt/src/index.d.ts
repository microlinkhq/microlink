export interface PromptAction {
  id: string
  /** The sentence an app writes for the action. It always means the action. */
  phrase: string
  /** Matched against the lowercase sentence without its URL, without its accents and as typed. The first action to match wins. */
  rule: RegExp
  /** A sentence whose lowercase words before the URL start like this is the action. Reads them as `rule` does. */
  opens?: RegExp
  /** What the action runs on. Default: `url`. */
  takes?: 'url' | 'query'
  /** Another action that takes the sentence when its rule matches too. */
  unless?: { rule: RegExp; id: string }
}

export interface PromptSegment {
  type: 'text' | 'action' | 'url'
  text: string
}

export type SearchType =
  | 'search'
  | 'images'
  | 'maps'
  | 'news'
  | 'patents'
  | 'places'
  | 'scholar'
  | 'shopping'
  | 'videos'

export interface Prompt<Id extends string = string> {
  action: Id
  /** Whether the sentence asks for an action, or got the fallback. */
  matched: boolean
  /** The URL as typed. */
  raw: string
  /** The URL with its protocol, or an empty string. */
  url: string
  /** The words to search for. Empty unless the action takes a query. */
  query: string
  /** Which Google search to run. Empty unless the action takes a query. */
  type: SearchType | ''
  /** The sentence cut in parts, in order. Joined, they are the sentence. */
  segments: PromptSegment[]
}

export type ParsePrompt<Id extends string = string> = (
  text?: string,
  options?: { action?: Id }
) => Prompt<Id>

export const ACTIONS: readonly PromptAction[]

export function createParser(options?: {
  actions?: readonly PromptAction[]
  fallback?: string | ((prompt: { url: string }) => string)
}): ParsePrompt

export const parse: ParsePrompt

export function withoutUrl(text: string, raw: string): string
