import { extractInputSchema } from '../schemas.js'
import { register } from './register.js'

export const PRODUCT_RULE =
  "(() => { const key = u => { try { const x = new URL(u, location.href); const host = x.host.startsWith('www.') ? x.host.slice(4) : x.host; const path = x.pathname.endsWith('/') ? x.pathname.slice(0, -1) : x.pathname; return host + path } catch { return null } }; const page = key(location.href); const items = [...document.querySelectorAll('script[type=\"application/ld+json\"]')].flatMap(s => { try { return [].concat(JSON.parse(s.textContent)).filter(Boolean) } catch { return [] } }).flatMap(j => j['@graph'] ?? [j]).flatMap(j => [j, ...[].concat(j.hasVariant ?? [])]).filter(j => j && j.offers).map(j => ({ name: j.name, offers: j.offers })); return items.find(j => [].concat(j.offers).some(o => key(o.url) === page)) ?? (items.length === 1 ? items[0] : null) })()"

export function extract (server, settings) {
  return register(
    server,
    {
      name: 'microlink_extract',
      description:
        'Custom MQL data rules on a URL. Not full-page markdown/html/text. Can attach screenshot/pdf/insights on the same request. Inside `evaluate`, write `catch {` with no binding: the API firewall blocks a catch with a binding such as `catch (err) {`. ' +
        'For a product price, variants or stock, send `data: { product: { evaluate: RULE } }` with RULE copied as is: it reads the JSON-LD, including offers on `hasVariant` items, and returns the variant on this URL (or the only product), else null. On null, use a selector rule for the price element. RULE: ' +
        PRODUCT_RULE,
      inputSchema: extractInputSchema,
      invoke: (client, { url, data, ...options }) =>
        client.extract(url, data ?? {}, options)
    },
    settings
  )
}
