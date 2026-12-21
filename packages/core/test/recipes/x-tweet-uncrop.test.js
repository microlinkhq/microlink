// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { X_TWEET_UNCROP_STYLES } from '../../src/recipes/index.js'

const RULE_SELECTORS = X_TWEET_UNCROP_STYLES.split('\n').map(rule =>
  rule.slice(0, rule.indexOf(' {'))
)

const SPACER = '<div class="spacer" style="padding-bottom: 100%;"></div>'
const PHOTO_WRAPPER =
  '<div class="wrapper"><div aria-label="Image" class="box" style="margin: 0px 0px -25%;"><div class="background"></div><img alt="Image" class="photo" src="https://pbs.twimg.com/media/a.jpg"></div></div>'

const photoLink = (index, frame = SPACER + PHOTO_WRAPPER) =>
  `<a href="https://x.com/user/status/1/photo/${index}"><div class="frame">${frame}</div></a>`

const article = body => `<article>${body}</article>`

const matchedRules = html => {
  document.body.innerHTML = html
  return RULE_SELECTORS.map(selector =>
    [...document.querySelectorAll(selector)].map(node => node.className)
  )
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('X_TWEET_UNCROP_STYLES', () => {
  it('drops the square spacer and lets a single photo set its own height', () => {
    expect(matchedRules(article(photoLink(1)))).toEqual([
      ['spacer'],
      ['wrapper'],
      ['box'],
      ['photo']
    ])
  })

  it('leaves a grid of photos cropped, as x.com shows it', () => {
    expect(matchedRules(article(photoLink(1) + photoLink(2)))).toEqual([
      [],
      [],
      [],
      []
    ])
  })

  it('leaves a single photo cropped when a quoted grid sits in the same post', () => {
    const quotedGrid = `<div>${photoLink(1)}${photoLink(2)}</div>`
    expect(matchedRules(article(photoLink(1) + quotedGrid))).toEqual([
      [],
      [],
      [],
      []
    ])
  })

  it('leaves a video alone, which has no photo element', () => {
    const video =
      '<div class="spacer"></div><div class="wrapper"><div aria-label="Embedded video"><video></video></div></div>'
    expect(matchedRules(article(photoLink(1, video)))).toEqual([[], [], [], []])
  })

  it.each([
    [
      'X adds a sibling after the photo',
      SPACER + PHOTO_WRAPPER + '<div class="badge">ALT</div>'
    ],
    [
      'X adds a sibling between the spacer and the photo',
      SPACER + '<div class="badge">ALT</div>' + PHOTO_WRAPPER
    ],
    [
      'X adds a sibling before the spacer',
      '<div class="badge">ALT</div>' + SPACER + PHOTO_WRAPPER
    ],
    ['the photo comes before the spacer', PHOTO_WRAPPER + SPACER],
    [
      'the photo loses its Image label',
      SPACER + PHOTO_WRAPPER.replace('aria-label="Image"', 'aria-label="Photo"')
    ],
    [
      'the photo sits one level deeper',
      SPACER + `<div class="wrapper">${PHOTO_WRAPPER}</div>`
    ],
    [
      'the first child holds an image',
      PHOTO_WRAPPER.replace('class="wrapper"', 'class="spacer"') + PHOTO_WRAPPER
    ],
    [
      'the image sits inside a box within the photo',
      SPACER +
        PHOTO_WRAPPER.replace(/<img [^>]*>/, match => `<div>${match}</div>`)
    ]
  ])('keeps the crop, applying no rule, when %s', (_, frame) => {
    expect(matchedRules(article(photoLink(1, frame)))).toEqual([[], [], [], []])
  })

  it('keeps the crop, applying no rule, when the frame sits one level deeper in the photo link', () => {
    const link = `<a href="https://x.com/user/status/1/photo/1"><div><div class="frame">${
      SPACER + PHOTO_WRAPPER
    }</div></div></a>`
    expect(matchedRules(article(link))).toEqual([[], [], [], []])
  })

  it('never nests :has(), which Chrome rejects, dropping that rule alone', () => {
    for (const selector of RULE_SELECTORS) {
      expect(selector).not.toMatch(/:has\((?:[^()]|\([^()]*\))*:has\(/)
    }
  })
})
