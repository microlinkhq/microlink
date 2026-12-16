import { generateText, isStepCount } from 'ai'

import { setupPrompt } from '../src/setup.js'
import { createEnvironment } from './environment.js'
import { PERSONAS } from './personas.js'
import { scoreTrial, unreadableTrace } from './score.js'

export const MAX_STEPS = 10

export const promptFor = testCase => setupPrompt(testCase.page)

export const replyOf = result =>
  (result.steps ?? [])
    .map(step => step.text)
    .filter(Boolean)
    .join('\n\n') || result.text

const attempt = async run => {
  try {
    return { value: await run() }
  } catch (error) {
    return { error }
  }
}

const modelName = model => (typeof model === 'string' ? model : model.modelId)

export const runTrial = async ({
  testCase,
  model,
  pages,
  generate = generateText
}) => {
  const persona = PERSONAS[testCase.persona]
  const environment = createEnvironment(pages ? { pages } : {})
  const startedAt = Date.now()
  const base = { case: testCase.id, model: modelName(model) }
  let generated
  let traced
  try {
    generated = await attempt(() =>
      generate({
        model,
        system: persona.system,
        prompt: promptFor(testCase),
        tools: environment.toolsFor(persona.tools),
        stopWhen: isStepCount(MAX_STEPS),
        onStepEnd: step => environment.noteStep(step.text)
      })
    )
    traced = await attempt(() => environment.trace())
  } finally {
    environment.cleanup()
  }
  const trace = traced.value ?? null
  const outcome = { ...base, ms: Date.now() - startedAt, trace }
  if (generated.error) {
    return {
      ...outcome,
      pass: false,
      checks: [],
      error: generated.error.message
    }
  }
  const text = replyOf(generated.value)
  if (traced.error) {
    return {
      ...outcome,
      text,
      traceError: traced.error.message,
      ...unreadableTrace(traced.error)
    }
  }
  return { ...outcome, text, ...scoreTrial(testCase, { text, trace }) }
}
