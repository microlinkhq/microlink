import { createElement, useLayoutEffect } from 'react'
import { renderToString } from 'react-dom/server'
import { expect, test, vi } from 'vitest'

import { parse } from '../src/index.js'
import { PromptInput } from '../src/react.js'

vi.mock('react', async importOriginal => {
  const react = await importOriginal()
  return { ...react, useLayoutEffect: vi.fn(react.useLayoutEffect) }
})

test('renders on a server, without a warning or a lookup', () => {
  const error = vi.spyOn(console, 'error')
  const iconUrl = vi.fn(hostname => `/icon/${hostname}`)
  const value = 'get html of a.com'
  const html = renderToString(
    createElement(PromptInput, {
      value,
      prompt: parse(value),
      onChange: () => {},
      iconUrl
    })
  )
  expect(html).toContain('data-prompt-url')
  expect(html).not.toContain('--prompt-url-icon')
  expect(error).not.toHaveBeenCalled()
  expect(useLayoutEffect).not.toHaveBeenCalled()
  error.mockRestore()
})
