/* eslint-disable no-new-func */

import { createServer } from 'node:http'

import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  SEO_CRAWLERS_FUNCTION_CODE,
  HTMLPARSER_VERSION,
  ROBOTS_PARSER_VERSION,
  SEO_LINKS_FUNCTION_CODE,
  SEO_PAGE_FUNCTION_CODE,
  SEO_SITEMAP_FUNCTION_CODE
} from '../../src/recipes/index.js'
import { AUDIT_CODE } from './test-site.js'

const nodeRequire = createRequire(import.meta.url)
const PACKAGES = {
  [`htmlparser2@${HTMLPARSER_VERSION}`]: 'htmlparser2',
  [`@trybyte/robotstxt-parser@${ROBOTS_PARSER_VERSION}`]:
    '@trybyte/robotstxt-parser',
  'node:crypto': 'node:crypto'
}

let server
let origin = ''
let pdfClosedEarly = false

const html = (title, body = '') =>
  `<!doctype html><title>${title}</title><meta name="description" content="About ${title}"><h1>${title}</h1>${body}`

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? '/'
    const send = (status, type, body, headers = {}) => {
      response.writeHead(status, { 'content-type': type, ...headers })
      response.end(body)
    }
    if (path === '/robots.txt') {
      return send(
        200,
        'text/plain',
        `User-agent: *\nDisallow: /private\nSitemap: ${origin}/sitemap.xml.gz`
      )
    }
    if (path === '/sitemap.xml.gz') {
      return send(
        200,
        'application/octet-stream',
        gzipSync(
          `<urlset>${['/a', '/b', '/file.pdf', '/gone']
            .map(p => `<url><loc>${origin}${p}</loc></url>`)
            .join('')}</urlset>`
        )
      )
    }
    if (path === '/gone') return send(404, 'text/html', 'Not found')
    if (path === '/file.pdf') {
      response.on('close', () => {
        pdfClosedEarly = !response.writableFinished
      })
      return send(200, 'application/pdf', Buffer.alloc(20_000_000))
    }
    if (path === '/a') {
      return send(
        200,
        'text/html',
        gzipSync(html('A', '<a href="/b">b</a><a href="/gone">x</a>')),
        { 'content-encoding': 'gzip' }
      )
    }
    send(
      200,
      'text/html',
      html(path === '/' ? 'Home' : 'B', '<a href="/a">a</a>')
    )
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${server.address().port}`
})

afterAll(async () => {
  await new Promise(resolve => server.close(resolve))
})

async function run (code, args = {}) {
  const load = name =>
    PACKAGES[name] ??
    (() => {
      throw new Error(`Unexpected package: ${name}`)
    })()
  const body = `return (${code.replaceAll(
    'await import(',
    'await loadModule('
  )})`
  const fn = new Function('require', 'loadModule', body)(
    name => nodeRequire(load(name)),
    async name => await import(/* @vite-ignore */ load(name))
  )
  return JSON.parse(JSON.stringify(await fn({ url: `${origin}/`, ...args })))
}

describe('every tool against a local HTTP server, with the real fetch', () => {
  it.each([
    ['seopage', SEO_PAGE_FUNCTION_CODE],
    ['seositemap', SEO_SITEMAP_FUNCTION_CODE],
    ['seocrawlers', SEO_CRAWLERS_FUNCTION_CODE],
    ['seolinks', SEO_LINKS_FUNCTION_CODE]
  ])('%s returns a valid report', async (tool, code) => {
    const report = await run(code)
    expect(report?.tool).toBe(tool)
  })

  it('seoaudit reads a gzip sitemap with a plain name, checks every page, and closes what it does not read', async () => {
    const value = await run(AUDIT_CODE)
    expect(
      value.pages.map(({ requested }) => requested.slice(origin.length)).sort()
    ).toEqual(['/', '/a', '/b', '/file.pdf', '/gone'])
    expect(
      value.pages.find(({ requested }) => requested.endsWith('.pdf'))?.problem
    ).toBe('not HTML')
    await new Promise(resolve => setTimeout(resolve, 300))
    expect(pdfClosedEarly).toBe(true)
  })
})
