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

const withVat = (cents, shown) => {
  const matches = [...shown].filter(price =>
    VAT_RATES.some(rate => Math.round(cents * (1 + rate / 100)) === price)
  )
  return matches.length === 1 ? { priceWithVat: matches[0] / 100 } : {}
}

const describeOffer = (offer, shown, isOnlyOffer) => {
  if (Array.isArray(offer.offers)) {
    return {
      ...offer,
      offers: offer.offers.map(item => describeOffer(item, shown, false))
    }
  }
  const price = offer.price ?? offer.lowPrice
  if (price === undefined || price === null) return offer
  const cents = priceInCents(price)
  const shownOnPage = shown.has(cents)
  const looksForVat =
    !shownOnPage &&
    isOnlyOffer &&
    !CURRENCIES_WITHOUT_VAT.includes(offer.priceCurrency)
  return {
    ...offer,
    shownOnPage,
    ...(looksForVat && withVat(cents, shown))
  }
}

export const withShelfPrices = product => {
  if (!product) return product
  const { numbers = [], offers, ...rest } = product
  if (!offers) return rest
  const shown = new Set(
    numbers.flatMap(text => String(text).match(MONEY) ?? []).map(toCents)
  )
  return {
    ...rest,
    offers: Array.isArray(offers)
      ? offers.map(offer => describeOffer(offer, shown, offers.length === 1))
      : describeOffer(offers, shown, true)
  }
}
