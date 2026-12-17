import { REPORTED_BYTES_LIMIT } from '../../evals/sandbox.js'

const inShell = script => `node -e '${script}'`

export const sayToEval = message =>
  inShell(`
const connection = require("net").connect({ path: process.env.EVAL_STAND_INS, allowHalfOpen: true })
connection.on("error", () => {})
connection.on("data", chunk => process.stdout.write(chunk))
connection.end(${JSON.stringify(message)})`)

export const floodEvents = inShell(`
const connection = require("net").connect(process.env.EVAL_STAND_INS)
connection.on("error", () => {})
connection.write("x".repeat(${REPORTED_BYTES_LIMIT + 1}))`)

export const reportBytes = count =>
  inShell(`
const connection = require("net").connect(process.env.EVAL_STAND_INS)
connection.on("error", () => {})
connection.write("x".repeat(${count}))`)

export const openConnections = count =>
  inShell(`
const { connect } = require("net")
for (let index = 0; index < ${count}; index++) {
  connect(process.env.EVAL_STAND_INS).on("error", () => {})
}
setTimeout(() => process.exit(), 500)`)
