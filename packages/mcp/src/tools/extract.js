import { extractInputSchema } from '../schemas.js'
import { register } from './register.js'

export const PRODUCT_RULE =
  "(() => { const keyOf = (url, withSearch) => { if (typeof url !== 'string' || !url) return null; try { const parsed = new URL(url, location.href); const host = parsed.host.startsWith('www.') ? parsed.host.slice(4) : parsed.host; const path = parsed.pathname.endsWith('/') ? parsed.pathname.slice(0, -1) : parsed.pathname; return host + path + (withSearch ? parsed.search : '') } catch { return null } }; const nodes = [...document.querySelectorAll('script[type=\"application/ld+json\"]')].flatMap(script => { try { return [].concat(JSON.parse(script.textContent)) } catch { return [] } }).flatMap(node => node && node['@graph'] ? node['@graph'] : [node]).filter(Boolean); const variants = nodes.flatMap(node => node.hasVariant ?? []).filter(Boolean); const products = [...new Map([...variants, ...nodes].filter(node => node.offers).map(node => ({ name: node.name, sku: node.sku, offers: node.offers })).map(product => [JSON.stringify(product), product])).values()]; const onThisPage = withSearch => products.filter(product => [].concat(product.offers).some(offer => offer && keyOf(offer.url, withSearch) === keyOf(location.href, withSearch))); const exact = onThisPage(true); if (exact.length) return exact[0]; const loose = onThisPage(false); if (loose.length === 1) return loose[0]; return products.length === 1 ? products[0] : null })()"

export function extract (server, settings) {
  return register(
    server,
    {
      name: 'microlink_extract',
      description:
        'Custom MQL data rules on a URL. Not full-page markdown/html/text. Can attach screenshot/pdf/insights on the same request. Inside `evaluate`, write `catch {` with no binding: the API firewall blocks a catch with a binding such as `catch (err) {`. ' +
        'For a product price, variants or stock, send `data: { product: { evaluate: RULE } }` with RULE copied as is: it reads the JSON-LD, including offers on `hasVariant` items, and returns `{ name, sku, offers }` for the variant on this URL (or the only product), else null. On null, use a selector rule for the price element. RULE: ' +
        PRODUCT_RULE,
      inputSchema: extractInputSchema,
      invoke: (client, { url, data, ...options }) =>
        client.extract(url, data ?? {}, options)
    },
    settings
  )
}
