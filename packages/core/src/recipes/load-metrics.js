'use strict'

const LOAD_METRICS_FUNCTION_CODE = `({ page }) => page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0]
  const paint = performance.getEntriesByType('paint')
  const fcp = paint.find(entry => entry.name === 'first-contentful-paint')
  const resources = performance.getEntriesByType('resource')

  let transferSize = 0
  let resourcesSize = 0
  for (const resource of resources) {
    transferSize += resource.transferSize || 0
    resourcesSize += resource.decodedBodySize || 0
  }

  // Navigation Timing uses 0 for milestones that haven't been recorded.
  const timing = ms => (ms > 0 ? ms : null)

  return {
    requests: resources.length,
    transferSize,
    resourcesSize,
    ttfb: timing(nav?.responseStart),
    fcp: timing(fcp?.startTime),
    domContentLoaded: timing(nav?.domContentLoadedEventEnd),
    loadEventEnd: timing(nav?.loadEventEnd)
  }
})`

module.exports = { LOAD_METRICS_FUNCTION_CODE }
