export interface PromptAction {
  id: string
  /** The sentence an app writes for the action. It always means the action. */
  phrase: string
  /** Matched against the lowercase sentence without its URL. The first action to match wins. */
  rule: RegExp
  /** A lowercase sentence that starts like this is the action, whatever it says next. */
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

export function createParser<Id extends string = string>(options?: {
  actions?: readonly PromptAction[]
  fallback?: Id | ((prompt: { url: string }) => Id)
}): ParsePrompt<Id>

export const parse: ParsePrompt

export function withoutUrl(text: string, raw: string): string
