const SOURCE = `(() => {
  const product = (() => {
  const list = value => [].concat(value ?? []).filter(item => item && typeof item === 'object')
  const parse = url => {
    if (typeof url !== 'string' || !url) return null
    try {
      const { host, pathname, searchParams } = new URL(url, location.href)
      return { path: host.replace(/^www[.]/, '') + pathname.replace(/[/]$/, ''), searchParams }
    } catch {
      return null
    }
  }
  const nodes = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .flatMap(script => {
      try {
        return list(JSON.parse(script.textContent))
      } catch {
        return []
      }
    })
    .flatMap(node => node['@graph'] ? list(node['@graph']) : [node])
  const byId = new Map()
  for (const node of nodes) {
    const id = node['@id']
    if (id) byId.set(id, { ...byId.get(id), ...node })
  }
  const resolve = node => ({ ...byId.get(node['@id']), ...node })
  const resolveOffers = (offers, nested) => {
    const resolved = list(offers).map(item => {
      const { shippingDetails, hasMerchantReturnPolicy, seller, ...offer } = resolve(item)
      return offer.offers && !nested ? { ...offer, offers: resolveOffers(offer.offers, true) } : offer
    })
    return Array.isArray(offers) ? resolved : resolved[0]
  }
  const toProduct = (node, group) => {
    const offers = resolveOffers(node.offers)
    const links = list(offers).flatMap(offer => [offer, ...list(offer.offers)]).map(offer => parse(offer.url)).filter(Boolean)
    const own = parse(node.url)
    return { name: node.name ?? group?.name, sku: node.sku, offers, group, links: links.length || !own ? links : [own] }
  }
  const variants = nodes.flatMap(node => list(node.hasVariant).map(item => toProduct(resolve(item), resolve(node))))
  const isOffer = node => [].concat(node['@type']).some(type => /Offer$/.test(type))
  const others = nodes.filter(node => !isOffer(node)).map(resolve).map(node => toProduct(node, list(node.isVariantOf).map(resolve)[0]))
  const output = ({ name, sku, offers }) => ({ name, sku, offers })
  const seen = new Set()
  const products = [...variants, ...others].filter(product => {
    const key = JSON.stringify(output(product))
    return list(product.offers).length && !seen.has(key) && seen.add(key)
  })

  const page = parse(location.href)
  const isHere = link => link.path === page.path
  const here = products.filter(({ links }) => links.some(isHere))
  const samePath = here.flatMap(({ links }) => links.filter(isHere))
  const params = [...new Set(samePath.flatMap(link => [...link.searchParams.keys()]))].filter(key => {
    const values = new Set(samePath.map(link => link.searchParams.get(key)))
    if (page.searchParams.has(key)) values.add(page.searchParams.get(key))
    return values.size > 1
  })
  const isChosen = link => isHere(link) && (params.length ? params.some(param => page.searchParams.has(param)) && params.every(param => !page.searchParams.has(param) || link.searchParams.get(param) === page.searchParams.get(param)) : !link.searchParams.size && !page.searchParams.size)
  const pageChooses = params.some(param => page.searchParams.has(param))
  const groupKey = ({ group }) => group && (group['@id'] ?? group.productGroupID ?? group.name ?? JSON.stringify(group))
  const unlinkedSiblings = matches => products.filter(product =>
    product.group && !product.links.length && matches.some(match => groupKey(match) === groupKey(product)))

  const pick = matches => {
    const grouped = matches.filter(({ group }) => group)
    const candidates = grouped.length ? grouped : matches
    if (candidates.length < 2) return candidates[0] ? output(candidates[0]) : null
    const [{ group }] = candidates
    return {
      name: group?.name,
      sku: group?.sku,
      offers: candidates.flatMap(({ name, sku, offers }) => list(offers).map(offer => ({ ...offer, itemOffered: { name, sku } })))
    }
  }

  const chosen = here.filter(({ links }) => links.some(isChosen)).map(product => {
    const pool = product.offers
    const rows = Array.isArray(pool) ? pool : list(pool && pool.offers)
    if (!rows.length) return product
    const offers = rows.filter(offer => {
      const link = parse(offer.url)
      return link && isChosen(link)
    })
    return offers.length ? { ...product, offers: Array.isArray(pool) || offers.length > 1 ? offers : offers[0] } : product
  })
  if (chosen.length) {
    if (!chosen.some(({ group }) => group)) return output(chosen[0])
    const isExact = pageChooses || !page.searchParams.size
    return pick(isExact ? chosen : [...chosen, ...unlinkedSiblings(chosen)])
  }
  if (here.length) return pageChooses ? null : pick([...here, ...unlinkedSiblings(here)])
  if (products.length === 1) return output(products[0])
  const ofThisPage = products.filter(({ links, group }) => {
    const groupPage = parse(group?.url)
    return groupPage ? isHere(groupPage) : group && !links.length
  })
  return new Set(ofThisPage.map(groupKey)).size === 1 ? pick(ofThisPage) : null
  })()
  return product && { ...product, numbers: [...new Set(document.body?.innerText.match(/\\D{0,4}\\d[\\d.,'\\s]*\\D{0,4}/g))] }
})()`

const withoutSpareWhitespace = source =>
  source
    .replace(/\n\s*/g, '\n')
    .replace(/ ?([{(,?:&|=<>]+)\s+/g, '$1')
    .replace(/\s([})\].])/g, '$1')

export const PRODUCT_RULE = withoutSpareWhitespace(SOURCE)
