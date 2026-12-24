import type {
  ForwardRefExoticComponent,
  HTMLAttributes,
  RefAttributes
} from 'react'
import type { Prompt } from './index.js'

export interface PromptInputProps
  extends Omit<
    HTMLAttributes<HTMLDivElement>,
    'onChange' | 'onSubmit' | 'children' | 'dangerouslySetInnerHTML'
  > {
  value: string
  /** `value`, parsed. */
  prompt: Pick<Prompt, 'raw' | 'segments' | 'url'>
  onChange: (value: string) => void
  /** Enter was pressed. */
  onSubmit?: () => void
  /**
   * The icon of a hostname, or `''` to skip it. Only hostnames that are private
   * by their form are filtered out, so filter your own private domains here.
   * Serve it from an origin whose pixels can be read.
   */
  iconUrl?: (hostname: string) => string
  disabled?: boolean
  placeholder?: string
}

export const PromptInput: ForwardRefExoticComponent<
  PromptInputProps & RefAttributes<HTMLDivElement>
>
