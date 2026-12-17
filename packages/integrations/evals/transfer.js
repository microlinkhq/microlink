import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'

const LINUX_VARIABLE_LIMIT = 128 * 1024
export const PACKED_LIMIT = LINUX_VARIABLE_LIMIT - 1024
export const REPORT_LIMIT = 32 * 1024 * 1024

const isObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isResult = result =>
  isObject(result) &&
  typeof result.case === 'string' &&
  typeof result.model === 'string'

const isReport = report =>
  isObject(report) &&
  isObject(report.options) &&
  Array.isArray(report.results) &&
  report.results.every(isResult)

const compress = text => brotliCompressSync(text).toString('base64')

const carry = text => {
  const packed = compress(text)
  return packed.length <= PACKED_LIMIT &&
    Buffer.byteLength(text) <= REPORT_LIMIT
    ? packed
    : null
}

const withoutTraces = report => ({
  ...report,
  tracesOmitted: true,
  results: report.results.map(({ trace, ...result }) => result)
})

export const pack = report => {
  const full = carry(JSON.stringify(report))
  if (full !== null) return full
  const reducedText = JSON.stringify(withoutTraces(report))
  const reduced = carry(reducedText)
  if (reduced !== null) return reduced
  const packedLength = compress(reducedText).length
  throw new Error(
    packedLength > PACKED_LIMIT
      ? `the report takes ${packedLength} bytes without its traces, over the ${PACKED_LIMIT} a job output can carry`
      : `the report takes ${Buffer.byteLength(
        reducedText
      )} bytes without its traces, over the ${REPORT_LIMIT} the decoder accepts`
  )
}

export const unpack = packed => {
  if (packed.length > PACKED_LIMIT) {
    throw new Error(`the packed report is over ${PACKED_LIMIT} bytes`)
  }
  const report = JSON.parse(
    brotliDecompressSync(Buffer.from(packed, 'base64'), {
      maxOutputLength: REPORT_LIMIT
    })
  )
  if (!isReport(report)) throw new Error('the data is not an eval report')
  return report
}

const onlyReportIn = dir => {
  const files = readdirSync(dir).filter(file => file.endsWith('.json'))
  if (files.length !== 1) {
    throw new Error(`expected one report in ${dir}, found ${files.length}`)
  }
  return JSON.parse(readFileSync(path.join(dir, files[0]), 'utf8'))
}

const COMMANDS = {
  pack: dir => process.stdout.write(pack(onlyReportIn(dir))),
  unpack: file => {
    const report = unpack(process.env.REPORT ?? '')
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, target] = process.argv.slice(2)
  if (!Object.hasOwn(COMMANDS, command) || !target) {
    throw new Error('Usage: transfer.js pack <folder> | unpack <file>')
  }
  COMMANDS[command](target)
}
