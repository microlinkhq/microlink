import { createServer } from 'node:http'

const MAX_BODY_BYTES = 4096
const CLOSE_MS = 2000
const OPAQUE_ORIGIN = 'null'

function reply (res, status) {
  if (res.writableEnded || res.headersSent) return
  res.writeHead(status)
  res.end()
}

// Local half of the dashboard Connect handshake used by `microlink buy`.
// The human opens `connectUrl`; the signed-in dashboard POSTs `{ state, token }`
// to this loopback server. The token is passed to `onToken` and is not stored here.
export function listenForConnect ({
  state,
  origin,
  timeoutMs,
  onToken,
  onTimeout = () => {}
}) {
  if (origin === OPAQUE_ORIGIN) {
    return Promise.reject(
      new TypeError('The dashboard URL must be an http or https URL.')
    )
  }

  return new Promise((resolve, reject) => {
    let closed = false
    let linger

    const server = createServer((req, res) => {
      res.setHeader('Vary', 'Origin')
      if (req.headers.origin !== origin) return reply(res, 403)

      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'content-type')
      res.setHeader('Access-Control-Allow-Private-Network', 'true')

      if (req.method === 'OPTIONS') return reply(res, 204)

      const path = req.url?.split('?')[0]
      if (req.method !== 'POST' || path !== '/') return reply(res, 405)

      const chunks = []
      let size = 0

      req.on('data', chunk => {
        size += chunk.length
        if (size > MAX_BODY_BYTES) {
          reply(res, 413)
          req.destroy()
        } else {
          chunks.push(chunk)
        }
      })

      req.on('end', () => {
        if (res.writableEnded) return

        let body
        try {
          body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
        } catch {
          return reply(res, 400)
        }

        const token = body?.token
        if (
          body?.state !== state ||
          typeof token !== 'string' ||
          token === ''
        ) {
          return reply(res, 400)
        }

        let accepted = false
        try {
          accepted = onToken(body) === true
        } catch {
          return reply(res, 500)
        }

        if (!accepted) return reply(res, 409)

        reply(res, 204)
        clearTimeout(timer)
        linger = setTimeout(close, CLOSE_MS)
        linger.unref()
      })
    })

    const close = () => {
      if (closed) return
      closed = true
      clearTimeout(timer)
      clearTimeout(linger)
      server.close()
    }

    const timer = setTimeout(() => {
      close()
      onTimeout()
    }, timeoutMs)
    timer.unref()

    server.on('error', error => {
      close()
      reject(error)
    })

    server.unref()
    server.listen(0, '127.0.0.1', () => {
      resolve({ port: server.address().port, close })
    })
  })
}
