import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { PRODUCT_RULE } from '../src/product-rule.js'
import { withShelfPrices } from '../src/shelf-price.js'

const offerOn = (innerText, offer) => {
  const product = vm.runInNewContext(PRODUCT_RULE, {
    URL,
    location: { href: 'https://shop.test/p/1' },
    document: {
      body: { innerText },
      querySelectorAll: () => [
        { textContent: JSON.stringify({ name: 'solo', offers: offer }) }
      ]
    }
  })
  return withShelfPrices(JSON.parse(JSON.stringify(product))).offers
}
const euros = price => ({ price, priceCurrency: 'EUR' })

test('a published price without VAT comes with the one shoppers see', () => {
  const offer = offerOn('89,99 € 54,99 € 4,19 €', euros(49.99))
  assert.equal(offer.price, 49.99)
  assert.equal(offer.shownOnPage, false)
  assert.equal(offer.priceWithVat, 54.99)
})

test('a published price that is visible needs no other', () => {
  const offer = offerOn('49,99 € 54,99 €', euros(49.99))
  assert.equal(offer.shownOnPage, true)
  assert.equal('priceWithVat' in offer, false)
})

test('a page-supplied shopper price is dropped when this server does not compute one', () => {
  const offer = offerOn('49,99 €', {
    ...euros(49.99),
    priceWithVat: 1,
    shownOnPage: false
  })
  assert.equal(offer.shownOnPage, true)
  assert.equal('priceWithVat' in offer, false)
})

test('a page-supplied shopper price does not replace the computed one', () => {
  const offer = offerOn('89,99 € 54,99 €', {
    ...euros(49.99),
    priceWithVat: 1
  })
  assert.equal(offer.priceWithVat, 54.99)
  assert.equal(offer.shownOnPage, false)
})

test('an offer without a price does not keep a page-supplied shopper price', () => {
  const offer = offerOn('49,99 €', { priceWithVat: 9, priceCurrency: 'EUR' })
  assert.equal('priceWithVat' in offer, false)
  assert.equal('shownOnPage' in offer, false)
})

test('a visible price is recognised in every common format', () => {
  for (const [price, text] of [
    [20, 'now $20'],
    ['20.00', '20 €'],
    [1299, '$1,299.00'],
    [1299, '1.299 €'],
    [1299.5, '1.299,50 €'],
    [1299, '1\u202f299,00 €'],
    [1299, '1\u00a0299,00 €'],
    [1299, '1 299 kr'],
    [1299, '1 299,00 zł'],
    [20, '20 PLN'],
    [1299, "CHF 1'299"],
    ['49,99', '49,99 €'],
    ['1,299.00', '$1,299.00'],
    ['49.9900', '49,99 €'],
    [1234567.5, 'EUR 1.234.567,50'],
    [0.82, '0,82€'],
    [19.9, 'from £19.90'],
    [49.99, '49,99\n€'],
    [12, 'Was $15 now $12 only']
  ]) {
    assert.equal(offerOn(text, euros(price)).shownOnPage, true, text)
  }
})

test('a currency code marks the price the same way its symbol does', () => {
  for (const code of ['USD', 'GBP', 'SEK', 'NOK', 'DKK', 'CZK', 'HUF', 'RON']) {
    assert.equal(offerOn(`10 ${code}`, euros(10)).shownOnPage, true, code)
  }
})

test('each VAT rate matches the one visible price it explains', () => {
  const rates = [
    4, 5, 5.5, 6, 7, 8, 8.1, 9, 9.5, 10, 12, 13, 13.5, 14, 15, 17, 18, 19, 20,
    21, 22, 23, 24, 25, 25.5, 27
  ]
  for (const rate of rates) {
    const cents = Math.round(10000 * (1 + rate / 100))
    const text = `${Math.floor(cents / 100)},${String(cents % 100).padStart(
      2,
      '0'
    )} €`
    const offer = offerOn(text, euros(100))
    assert.equal(offer.priceWithVat, cents / 100, String(rate))
  }
})

test('part of a longer number, or a number without a currency, is not the price', () => {
  for (const [price, text] of [
    [99, '$1,099.00'],
    [49.99, '149,99 €'],
    [20, '20 reviews'],
    [50251, 'SKU 50251']
  ]) {
    assert.equal(offerOn(text, euros(price)).shownOnPage, false, text)
  }
})

test('no VAT price is given when it would be a guess', () => {
  const unsure = [
    ['two visible prices fit', '110 € 121 €', euros(100)],
    ['no rate fits', '106,70 €', euros(100)],
    ['the currency has no VAT', '$110', { price: 100, priceCurrency: 'USD' }],
    ['CAD has no VAT', '$110', { price: 100, priceCurrency: 'CAD' }],
    ['several offers share the page', '110 €', [euros(100), euros(200)]]
  ]
  for (const [reason, text, offers] of unsure) {
    const [offer] = [offerOn(text, offers)].flat()
    assert.equal(offer.shownOnPage, false, reason)
    assert.equal('priceWithVat' in offer, false, reason)
  }
})

test('an aggregate offer is judged by its low price', () => {
  const offer = offerOn('from 10 €', { lowPrice: 10, highPrice: 20 })
  assert.equal(offer.shownOnPage, true)
})

test('an offer without a price, and a missing product, are left alone', () => {
  assert.deepEqual(offerOn('10 €', { availability: 'InStock' }), {
    availability: 'InStock'
  })
  assert.deepEqual(offerOn('10 €', { price: null, availability: 'InStock' }), {
    price: null,
    availability: 'InStock'
  })
  assert.deepEqual(
    offerOn('10 €', { price: null, lowPrice: null, availability: 'InStock' }),
    { price: null, lowPrice: null, availability: 'InStock' }
  )
  assert.equal(withShelfPrices(null), null)
})

test('the only offer in a list gets the VAT price', () => {
  const product = withShelfPrices({
    offers: [{ price: 49.99, priceCurrency: 'EUR' }],
    numbers: ['54,99 €']
  })
  assert.equal(product.offers[0].shownOnPage, false)
  assert.equal(product.offers[0].priceWithVat, 54.99)
})

test('an aggregate price is marked, and so is each nested offer', () => {
  const offer = offerOn('54,99 €', {
    lowPrice: 49.99,
    highPrice: 80,
    priceCurrency: 'EUR',
    offers: [
      { price: 49.99, priceCurrency: 'EUR' },
      { price: 80, priceCurrency: 'EUR' }
    ]
  })
  assert.equal(offer.shownOnPage, false)
  assert.equal('priceWithVat' in offer, false)
  assert.deepEqual(
    offer.offers.map(({ price, shownOnPage }) => ({ price, shownOnPage })),
    [
      { price: 49.99, shownOnPage: false },
      { price: 80, shownOnPage: false }
    ]
  )
  assert.equal('priceWithVat' in offer.offers[0], false)
})

test('one nested offer keeps the VAT price on the aggregate that publishes it', () => {
  const offer = offerOn('54,99 €', {
    lowPrice: 49.99,
    priceCurrency: 'EUR',
    offers: { price: 49.99, priceCurrency: 'EUR' }
  })
  assert.equal(offer.shownOnPage, false)
  assert.equal(offer.priceWithVat, 54.99)
  assert.equal(offer.offers.shownOnPage, false)
  assert.equal('priceWithVat' in offer.offers, false)
})

test('a VAT price has to be in the offer currency', () => {
  const offer = offerOn('$120', { price: 100, priceCurrency: 'EUR' })
  assert.equal(offer.shownOnPage, false)
  assert.equal('priceWithVat' in offer, false)
})

test('every currency mark matches the VAT price written that way', () => {
  const marked = [
    ['EUR', '120 €'],
    ['EUR', '120 EUR'],
    ['GBP', '£120'],
    ['GBP', '120 GBP'],
    ['PLN', '120 zł'],
    ['PLN', '120 PLN'],
    ['CHF', '120 CHF'],
    ['SEK', '120 SEK'],
    ['SEK', '120 kr'],
    ['NOK', '120 NOK'],
    ['NOK', '120 kr'],
    ['DKK', '120 DKK'],
    ['DKK', '120 kr'],
    ['CZK', '120 CZK'],
    ['HUF', '120 HUF'],
    ['RON', '120 RON']
  ]
  for (const [currency, text] of marked) {
    const offer = offerOn(text, { price: 100, priceCurrency: currency })
    assert.equal(offer.priceWithVat, 120, text)
  }
})

test('the same VAT price printed twice is still that price', () => {
  for (const text of ['120 € 120 €', '120 € 120 EUR']) {
    const offer = offerOn(text, euros(100))
    assert.equal(offer.priceWithVat, 120, text)
  }
})

test('a currency with no VAT mark adds no VAT price', () => {
  const offer = offerOn('$120', { price: 100, priceCurrency: 'AUD' })
  assert.equal(offer.shownOnPage, false)
  assert.equal('priceWithVat' in offer, false)
})

test('a nested offer uses the currency its parent declares', () => {
  const hidden = withShelfPrices({
    offers: { priceCurrency: 'USD', offers: { price: 100 } },
    numbers: ['$110']
  })
  assert.equal(hidden.offers.offers.shownOnPage, false)
  assert.equal('priceWithVat' in hidden.offers.offers, false)

  const shown = withShelfPrices({
    offers: { priceCurrency: 'EUR', offers: { price: 100 } },
    numbers: ['110,00 €']
  })
  assert.equal(shown.offers.offers.priceWithVat, 110)

  const own = withShelfPrices({
    offers: {
      priceCurrency: 'USD',
      offers: { price: 100, priceCurrency: 'EUR' }
    },
    numbers: ['110,00 €']
  })
  assert.equal(own.offers.offers.priceWithVat, 110)
})

test('a null entry in a nested offer list is left out', () => {
  const product = withShelfPrices({
    offers: {
      price: 10,
      priceCurrency: 'EUR',
      offers: [null, { price: 12, priceCurrency: 'EUR' }]
    },
    numbers: ['10 €']
  })
  assert.equal(product.offers.shownOnPage, true)
  assert.equal(product.offers.offers.length, 1)
  assert.equal(product.offers.offers[0].price, 12)
  const top = withShelfPrices({
    offers: [null, { price: 10, priceCurrency: 'EUR' }],
    numbers: ['10 €']
  })
  assert.equal(top.offers[0], null)
  assert.equal(top.offers[1].shownOnPage, true)
})

test('the only nested offer gets the VAT price when the aggregate publishes none', () => {
  const offer = offerOn('54,99 €', {
    offers: { price: 49.99, priceCurrency: 'EUR' }
  })
  assert.equal('shownOnPage' in offer, false)
  assert.equal(offer.offers.shownOnPage, false)
  assert.equal(offer.offers.priceWithVat, 54.99)
})

test('the list of numbers stays out of the answer', () => {
  const product = withShelfPrices({
    name: 'solo',
    offers: { price: 10 },
    numbers: ['10 €']
  })
  assert.equal('numbers' in product, false)
})

test('a number the API turned from text into a number is not a price', () => {
  const product = withShelfPrices({
    offers: euros(49.99),
    numbers: [2413985169421, 49.99, '54,99 €']
  })
  assert.equal(product.offers.shownOnPage, false)
  assert.equal(product.offers.priceWithVat, 54.99)
})

test('a product without offers keeps the list of numbers out too', () => {
  assert.deepEqual(withShelfPrices({ name: 'solo', numbers: ['10 €'] }), {
    name: 'solo'
  })
})
