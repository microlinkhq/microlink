// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { AMAZON_PRODUCT_RULES } from '../../src/recipes/index.js'

const TITLE = '3 Pieces Rubber Gasket for Strainer Baskets'
const IMAGE = 'https://m.media-amazon.com/images/I/51dIuhhVBYL.jpg'

const pricePiece = (className, offscreen, whole, decimal, fraction) => `
  <span class="${className}">
    <span class="a-offscreen">${offscreen}</span>
    <span aria-hidden="true"><span class="a-price-symbol">€</span><span class="a-price-whole">${whole}<span class="a-price-decimal">${decimal}</span></span><span class="a-price-fraction">${fraction}</span></span>
  </span>`

const buyBox = container => `
  <div id="${container}">${pricePiece(
  'a-price priceToPay apex-pricetopay-value',
  ' ',
  '4',
  '.',
  '89'
)}</div>
  <form id="addToCart">
    <input type="hidden" name="items[0.base][customerVisiblePrice][amount]" value="4.89">
    <input type="hidden" name="items[0.base][customerVisiblePrice][currencyCode]" value="EUR">
    <input type="hidden" name="items[0.base][customerVisiblePrice][displayString]" value="€4.89">
  </form>`

const SIMILAR_PRODUCTS_CAROUSEL = `
  <div id="sims-simsContainer_feature_div_0">
    ${pricePiece('a-price', '€659', '6', '', '59')}
    ${pricePiece('a-price', '€18.48', '18', '.', '48')}
  </div>`

const FORMAT_SWATCHES = `
  <div id="media_format_0"><div id="apex_price">${pricePiece(
    'a-price apex-pricetopay-value',
    '€12.99',
    '12',
    '.',
    '99'
  )}</div></div>`

const desktopLayout = buyBoxHtml => `
  <h1 id="title"><span id="productTitle"> ${TITLE} </span></h1>
  <img id="landingImage" src="${IMAGE}">
  <span id="acrPopover" title="4.3 out of 5 stars"><i class="a-icon a-icon-star"><span class="a-icon-alt">4.3 out of 5 stars</span></i></span>
  <a id="acrCustomerReviewLink"><span id="acrCustomerReviewText" aria-label="558 Reviews">(558)</span></a>
  ${buyBoxHtml}`

const mobileLayout = buyBoxHtml => `
  <h1><span id="title"> ${TITLE} </span></h1>
  <img id="main-image" src="${IMAGE}">
  <a id="acrCustomerReviewLink">
    <span aria-hidden="true"> 4.3 </span>
    <i class="a-icon a-icon-star-mini"><span class="a-icon-alt">4.3 out of 5 stars</span></i>
    <span aria-label="558 Reviews"> (558) </span>
  </a>
  ${buyBoxHtml}`

const UNAVAILABLE = '<div id="buybox">Currently unavailable</div>'

function extract (body) {
  document.body.innerHTML = body
  return Object.fromEntries(
    Object.entries(AMAZON_PRODUCT_RULES).map(([fieldKey, rule]) => {
      const node = document.querySelector(rule.selector)
      const raw =
        rule.attr === 'text'
          ? node?.textContent?.replace(/\s+/g, ' ').trim()
          : node?.getAttribute(rule.attr)
      const value =
        raw == null ? null : rule.type === 'number' ? Number(raw) : raw
      return [fieldKey, value]
    })
  )
}

const PRODUCT = {
  title: TITLE,
  price: 4.89,
  currency: 'EUR',
  rating: '4.3 out of 5 stars',
  reviews: '(558)',
  image: IMAGE
}

describe('Amazon product rules', () => {
  it('reads every field from the desktop layout', () => {
    expect(
      extract(
        desktopLayout(buyBox('corePriceDisplay_desktop_feature_div')) +
          SIMILAR_PRODUCTS_CAROUSEL
      )
    ).toEqual(PRODUCT)
  })

  it('reads every field from the mobile layout Amazon serves to phone browsers', () => {
    expect(
      extract(
        mobileLayout(buyBox('corePriceDisplay_mobile_feature_div')) +
          SIMILAR_PRODUCTS_CAROUSEL
      )
    ).toEqual(PRODUCT)
  })

  it('reads the buy box offer, not a format swatch or a carousel rendered before it', () => {
    const product = extract(
      SIMILAR_PRODUCTS_CAROUSEL +
        FORMAT_SWATCHES +
        desktopLayout(buyBox('corePriceDisplay_desktop_feature_div'))
    )
    expect([product.price, product.currency]).toEqual([4.89, 'EUR'])
  })

  it('returns no price instead of a similar product price when the buy box is hidden', () => {
    expect(
      extract(desktopLayout(UNAVAILABLE) + SIMILAR_PRODUCTS_CAROUSEL)
    ).toEqual({ ...PRODUCT, price: null, currency: null })
  })
})
