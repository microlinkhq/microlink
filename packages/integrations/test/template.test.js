import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  AGENT_COPY_TEMPLATE,
  copyFor,
  hubCopy,
  renderTemplate
} from '../src/copy.js'
import { CLIENTS } from '../src/clients.js'

test('the template names its slots and every rendered copy fills all of them', () => {
  const slots = [...new Set(AGENT_COPY_TEMPLATE.match(/\{\{[A-Z_]+\}\}/g))]
  assert.ok(slots.includes('{{PAGE_URL}}') && slots.includes('{{SETUP}}'))
  for (const copy of [hubCopy(), ...CLIENTS.map(({ id }) => copyFor(id))]) {
    assert.doesNotMatch(copy, /\{\{[A-Z_]+\}\}/)
  }
})

test('a slot without a value fails loudly instead of shipping a hole', () => {
  assert.throws(
    () => renderTemplate('Hi {{NAME}}', {}),
    /no value for \{\{NAME\}\}/
  )
  assert.equal(renderTemplate('Hi {{NAME}}', { NAME: 'Kiko' }), 'Hi Kiko')
})

test('clients differ only in the page URL and the setup step', () => {
  const [first, ...rest] = CLIENTS.map(({ id }) => copyFor(id))
  const shared = copy =>
    copy
      .replace(/^You are reading \S+\n/, '')
      .replace(/\n\n1\. [\s\S]*?\n\n2\. /, '\n\n2. ')
  for (const copy of rest) assert.equal(shared(copy), shared(first))
})
