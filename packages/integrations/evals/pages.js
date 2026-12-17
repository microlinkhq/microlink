import { CLIENT_IDS } from '../src/clients.js'
import { copyFor, hubCopy } from '../src/copy.js'
import {
  INTEGRATIONS_PATH,
  SITE_HOST,
  SITE_ORIGIN,
  integrationPath
} from '../src/setup.js'

export const NOT_FOUND = '404 Not Found'

export const pagePathOf = url => {
  const match = /^(?:https?:\/\/)?(?:www\.)?([^/?#\s]+)(\/[^?#\s]*)?/i.exec(
    String(url).trim()
  )
  if (!match || match[1].toLowerCase() !== SITE_HOST) return null
  const path = (match[2] || '/').replace(/\/+$/, '').replace(/\.md$/, '')
  if (path === INTEGRATIONS_PATH) return path
  const id = path.slice(INTEGRATIONS_PATH.length + 1)
  return path.startsWith(`${INTEGRATIONS_PATH}/`) && CLIENT_IDS.includes(id)
    ? path
    : null
}

export const pageFileName = page => `${page.replace(/\//g, '_')}.md`

export const localPages = () => ({
  [INTEGRATIONS_PATH]: hubCopy(),
  ...Object.fromEntries(
    CLIENT_IDS.map(id => [integrationPath(id), copyFor(id)])
  )
})

const HTTP_NOT_FOUND = 404

export const livePages = async (requiredPages, fetchPage = fetch) => {
  const entries = await Promise.all(
    Object.keys(localPages()).map(async path => {
      const response = await fetchPage(`${SITE_ORIGIN}${path}.md`)
      const unpublished = response.status === HTTP_NOT_FOUND
      if (unpublished && !requiredPages.includes(path)) return null
      if (!response.ok) {
        throw new Error(
          `EVAL_LIVE could not read ${SITE_ORIGIN}${path}.md: HTTP ${response.status}`
        )
      }
      return [path, await response.text()]
    })
  )
  return Object.fromEntries(entries.filter(Boolean))
}
