import { readSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { text } from 'node:stream/consumers'

import { SOCKET_VARIABLE } from './channel.js'
import { asksForTools } from './stand-ins.js'

const [, , name, ...args] = process.argv

const ask = async details => {
  const connection = connect({
    path: process.env[SOCKET_VARIABLE],
    allowHalfOpen: true
  })
  connection.end(JSON.stringify({ name, args, ...details }))
  return JSON.parse(await text(connection))
}

const answerPiped = () => {
  try {
    return readSync(0, Buffer.alloc(1)) > 0
  } catch {
    return false
  }
}

const save = ({ target, body }) => {
  try {
    writeFileSync(target, body)
    return true
  } catch {
    return false
  }
}

const answer = async () => {
  let reply = await ask(asksForTools({ name, args }) ? { piped: null } : {})
  if (reply.stdin) reply = await ask({ piped: answerPiped() })
  if (!reply.save) return reply
  return save(reply.save) ? ask({ saved: true }) : reply.unsaved
}

const { code, stdout = '', stderr = '' } = await answer()
process.stdout.write(stdout)
process.stderr.write(stderr)
process.exitCode = code
