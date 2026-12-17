import { createServer } from 'node:net'

export const SOCKET_VARIABLE = 'EVAL_STAND_INS'
export const CONNECTION_LIMIT = 64

const parseInvocation = (text, names) => {
  try {
    const { name, args, piped, saved } = JSON.parse(text)
    const valid =
      names.includes(name) &&
      Array.isArray(args) &&
      args.every(arg => typeof arg === 'string')
    return valid
      ? {
          name,
          args,
          piped: piped === null ? null : piped === true,
          saved: saved === true
        }
      : null
  } catch {
    return null
  }
}

export const openChannel = ({ socketPath, names, spend, answer, onLost }) =>
  new Promise((resolve, reject) => {
    const connections = new Set()
    const server = createServer({ allowHalfOpen: true }, connection => {
      connections.add(connection)
      const chunks = []
      connection.on('close', () => connections.delete(connection))
      connection.on('error', () => connection.destroy())
      connection.on('data', chunk => {
        if (spend(chunk.length)) chunks.push(chunk)
        else connection.destroy()
      })
      connection.on('end', () => {
        const invocation = parseInvocation(Buffer.concat(chunks), names)
        if (invocation === null) return connection.destroy()
        try {
          connection.end(JSON.stringify(answer(invocation)))
        } catch (error) {
          onLost(error.message)
          connection.destroy()
        }
      })
    })
    const close = () => {
      server.close()
      connections.forEach(connection => connection.destroy())
    }
    server.maxConnections = CONNECTION_LIMIT
    server.on('drop', () =>
      onLost(`more than ${CONNECTION_LIMIT} stand-ins ran at once`)
    )
    server.on('error', reject)
    server.listen(socketPath, () => resolve(close))
  })
