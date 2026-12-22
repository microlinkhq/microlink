import { defineConfig } from 'vitest/config'

const AUDIT_SUITES = [
  'seo-audit',
  'seo-audit-rows',
  'seo-local-server',
  'seo-shared-code'
]

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'recipes', include: ['test/recipes/*.test.js'] } },
      {
        test: {
          name: 'minified audit',
          include: AUDIT_SUITES.map(suite => `test/recipes/${suite}.test.js`),
          env: { AUDIT_CODE: 'minified' }
        }
      }
    ]
  }
})
