const CODE = 'EUR|USD|GBP|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON'
const AMOUNT = String.raw`(?:\d{1,3}(?:[ .,'\u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?(?!\d|[.,]\d)`
const MONEY = new RegExp(
  String.raw`(?:\p{Sc}|\b(?:${CODE}))\s?${AMOUNT}|(?<![\d.,])${AMOUNT}\s?(?:\p{Sc}|zł|(?:kr|${CODE})\b)`,
  'gu'
)
const VAT_RATES = [
  4, 5, 5.5, 6, 7, 8, 8.1, 9, 9.5, 10, 12, 13, 13.5, 14, 15, 17, 18, 19, 20, 21,
  22, 23, 24, 25, 25.5, 27
]
const CURRENCIES_WITHOUT_VAT = ['USD', 'CAD']

const toCents = text => {
  const [, units, cents = ''] = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(
    text.replace(/^\D+|\D+$/g, '')
  )
  return Number(units.replace(/\D/g, '') + cents.padEnd(2, '0'))
}

const PLAIN_NUMBER = /^\d+(?:\.\d+)?$/

const priceInCents = price =>
  PLAIN_NUMBER.test(price)
    ? Math.round(Number(price) * 100)
    : toCents(String(price))

const VAT_MARK = {
  EUR: /€|\bEUR\b/i,
  GBP: /£|\bGBP\b/,
  PLN: /zł|\bPLN\b/i,
  CHF: /\bCHF\b/,
  SEK: /\bSEK\b|\bkr\b/,
  NOK: /\bNOK\b|\bkr\b/,
  DKK: /\bDKK\b|\bkr\b/,
  CZK: /\bCZK\b/,
  HUF: /\bHUF\b/,
  RON: /\bRON\b/
}

const withVat = (cents, texts, currency) => {
  const mark = VAT_MARK[currency]
  if (!mark) return {}
  const matched = texts.filter(text => {
    if (!mark.test(text)) return false
    const price = toCents(text)
    return VAT_RATES.some(
      rate => Math.round(cents * (1 + rate / 100)) === price
    )
  })
  const prices = [...new Set(matched.map(toCents))]
  return prices.length === 1 ? { priceWithVat: prices[0] / 100 } : {}
}

const hasPrice = offer => offer.price != null || offer.lowPrice != null

const nestedOffers = offer => {
  const nested = offer.offers
  if (Array.isArray(nested)) {
    return nested.filter(item => item && typeof item === 'object')
  }
  if (nested && typeof nested === 'object') return [nested]
  return null
}

const dropDerived = offer => {
  const rest = { ...offer }
  delete rest.priceWithVat
  delete rest.shownOnPage
  return rest
}

const describeOffer = (offer, shown, texts, isOnlyOffer, parentCurrency) => {
  if (!offer || typeof offer !== 'object') return offer
  const clean = dropDerived(offer)
  const nested = nestedOffers(clean)
  const currency = clean.priceCurrency ?? parentCurrency
  const childIsOnlyOffer =
    isOnlyOffer && nested?.length === 1 && !hasPrice(clean)
  const withNested = nested
    ? {
        ...clean,
        offers: Array.isArray(clean.offers)
          ? nested.map(item =>
            describeOffer(item, shown, texts, childIsOnlyOffer, currency)
          )
          : describeOffer(nested[0], shown, texts, childIsOnlyOffer, currency)
      }
    : clean
  const price = clean.price ?? clean.lowPrice
  if (price === undefined || price === null) return withNested
  const cents = priceInCents(price)
  const shownOnPage = shown.has(cents)
  const looksForVat =
    !shownOnPage &&
    isOnlyOffer &&
    !(nested && nested.length > 1) &&
    !CURRENCIES_WITHOUT_VAT.includes(currency)
  return {
    ...withNested,
    shownOnPage,
    ...(looksForVat && withVat(cents, texts, currency))
  }
}

export const withShelfPrices = product => {
  if (!product) return product
  const { numbers = [], offers, ...rest } = product
  if (!offers) return rest
  const texts = numbers.flatMap(text => String(text).match(MONEY) ?? [])
  const shown = new Set(texts.map(toCents))
  const only = !Array.isArray(offers) || offers.length === 1
  return {
    ...rest,
    offers: Array.isArray(offers)
      ? offers.map(offer => describeOffer(offer, shown, texts, only))
      : describeOffer(offers, shown, texts, true)
  }
}
