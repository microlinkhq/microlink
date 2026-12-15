import { generateText, isStepCount } from 'ai'

import { SITE_HOST } from '../src/setup.js'
import { createEnvironment } from './environment.js'
import { PERSONAS } from './personas.js'
import { scoreTrial } from './score.js'

export const MAX_STEPS = 10

export const promptFor = testCase =>
  `Set up Microlink from ${SITE_HOST}${testCase.page}`

export const replyOf = result =>
  (result.steps ?? [])
    .map(step => step.text)
    .filter(Boolean)
    .join('\n\n') || result.text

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
  try {
    const result = await generate({
      model,
      system: persona.system,
      prompt: promptFor(testCase),
      tools: environment.toolsFor(persona.tools),
      stopWhen: isStepCount(MAX_STEPS)
    })
    const trace = environment.trace()
    const text = replyOf(result)
    return {
      ...base,
      ms: Date.now() - startedAt,
      text,
      trace,
      ...scoreTrial(testCase, { text, trace })
    }
  } catch (error) {
    return {
      ...base,
      ms: Date.now() - startedAt,
      pass: false,
      checks: [],
      error: error.message,
      trace: environment.trace()
    }
  } finally {
    environment.cleanup()
  }
}
