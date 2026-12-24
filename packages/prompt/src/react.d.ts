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
  /** The icon of a public hostname. Pass a stable function, on an origin whose pixels can be read. */
  iconUrl?: (hostname: string) => string
  disabled?: boolean
  placeholder?: string
}

export const PromptInput: ForwardRefExoticComponent<
  PromptInputProps & RefAttributes<HTMLDivElement>
>
