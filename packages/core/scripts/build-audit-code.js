'use strict'

const { writeFileSync } = require('node:fs')
const path = require('node:path')
const { minify } = require('terser')

const { SEO_AUDIT_FUNCTION_CODE } = require('../src/recipes/seo/audit-code')

const AUDIT_CODE_PATH = path.join(
  __dirname,
  '../src/recipes/seo/audit-code.min.json'
)

const buildAuditCode = async () => {
  const { code } = await minify(SEO_AUDIT_FUNCTION_CODE, {
    ecma: 2022,
    compress: { expression: true, passes: 3 },
    format: { semicolons: true }
  })
  return JSON.stringify({ code: code.replace(/;$/, '') }) + '\n'
}

module.exports = { AUDIT_CODE_PATH, buildAuditCode }

if (require.main === module) {
  buildAuditCode().then(content => writeFileSync(AUDIT_CODE_PATH, content))
}
