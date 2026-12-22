import { expect, it, vi } from 'vitest'

import { LOAD_METRICS_FUNCTION_CODE } from '../../src/recipes/index.js'

const run = async entries => {
  vi.stubGlobal('performance', {
    getEntriesByType: type => entries[type] ?? []
  })
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(`return (${LOAD_METRICS_FUNCTION_CODE})`)()
    return await fn({ page: { evaluate: async callback => callback() } })
  } finally {
    vi.unstubAllGlobals()
  }
}

it('counts the document with the resources', async () => {
  const metrics = await run({
    navigation: [
      {
        transferSize: 100,
        decodedBodySize: 300,
        responseStart: 12,
        domContentLoadedEventEnd: 40,
        loadEventEnd: 0
      }
    ],
    paint: [
      { name: 'first-paint', startTime: 20 },
      { name: 'first-contentful-paint', startTime: 25 }
    ],
    resource: [{ transferSize: 10, decodedBodySize: 30 }, {}]
  })
  expect(metrics).toEqual({
    requests: 3,
    transferSize: 110,
    resourcesSize: 330,
    ttfb: 12,
    fcp: 25,
    domContentLoaded: 40,
    loadEventEnd: null
  })
})

it('answers null for milestones the browser does not report', async () => {
  expect(await run({})).toEqual({
    requests: 0,
    transferSize: 0,
    resourcesSize: 0,
    ttfb: null,
    fcp: null,
    domContentLoaded: null,
    loadEventEnd: null
  })
})
