import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'

import { portableExp } from '../model/learn.mjs'
import { score } from '../model/report.mjs'
import { asRead, LABELS, readSet, withoutTests } from '../model/sentences.mjs'
import { moduleOf, train, trainingRows } from '../model/train.mjs'
import { ACTIONS, createParser as createCoreParser } from '../src/core.js'
import { createParser, parse } from '../src/index.js'

const MODEL_FILE = new URL('../src/model.js', import.meta.url)
const MAX_GZIP_BYTES = 120_000
const MAX_MS_PER_SENTENCE = 1
const TIMED_PASSES = 3
const SLOW_TEST_MS = 60_000
const LEAST_RIGHT = { total: 0.93, earlier: 0.95, language: 0.8, action: 0.75 }

const tests = score(readSet('test'), parse)

const shareRight = rows =>
  rows.filter(({ right }) => right).length / rows.length

const groupsBy = key =>
  [...new Set(tests.map(row => row[key]))].map(group => [
    group,
    tests.filter(row => row[key] === group)
  ])

describe('the sentences', () => {
  test('of the test are not in the training', () => {
    const learned = new Set(trainingRows().map(asRead))
    const unseen = [...readSet('test'), ...readSet('earlier')]
    expect(unseen.filter(row => learned.has(asRead(row)))).toEqual([])
  })

  test('of the test stay out of the training however they are spaced', () => {
    const [{ text }] = readSet('earlier')
    const respaced = { text: ` ${text.toUpperCase().replaceAll(' ', '  ')} ` }
    expect(withoutTests([respaced])).toEqual([])
  })

  test('have a known label', () => {
    const rows = ['train', 'test', 'earlier'].flatMap(readSet)
    expect(rows.filter(({ label }) => !LABELS.includes(label))).toEqual([])
  })

  test('cover every built-in action', () => {
    expect(
      ACTIONS.map(({ id }) => id).filter(id => !LABELS.includes(id))
    ).toEqual([])
  })
})

describe('the exponential of the training', () => {
  test.each([0, -1e-9, -0.3, -1, -7.000000123, -40, -700])(
    'of %s is the one of the engine, to 14 digits',
    power => {
      const engine = Math.exp(power)
      expect(Math.abs(portableExp(power) - engine)).toBeLessThanOrEqual(
        engine * 1e-14
      )
    }
  )

  test('of a power too low to hold is zero', () => {
    expect(portableExp(-800)).toBe(0)
  })
})

describe('the model', () => {
  test(
    'is what training writes, to the byte',
    { timeout: SLOW_TEST_MS },
    () => {
      expect(moduleOf(train()) === readFileSync(MODEL_FILE, 'utf8')).toBe(true)
    }
  )

  test('fits its size budget', { timeout: SLOW_TEST_MS }, () => {
    const { length } = gzipSync(readFileSync(MODEL_FILE), { level: 9 })
    expect(length).toBeLessThan(MAX_GZIP_BYTES)
  })

  test('fits its time budget', () => {
    const rows = readSet('test')
    const passes = Array.from({ length: TIMED_PASSES }, () => {
      const start = performance.now()
      for (const { text } of rows) parse(text)
      return (performance.now() - start) / rows.length
    })
    expect(Math.min(...passes)).toBeLessThan(MAX_MS_PER_SENTENCE)
  })

  test('reads sentences it never saw', () => {
    expect(shareRight(tests)).toBeGreaterThanOrEqual(LEAST_RIGHT.total)
  })

  test('reads the messages of the first experiment', () => {
    expect(shareRight(score(readSet('earlier'), parse))).toBeGreaterThanOrEqual(
      LEAST_RIGHT.earlier
    )
  })

  test.each(groupsBy('language'))('reads the language %s', (_, rows) => {
    expect(shareRight(rows)).toBeGreaterThanOrEqual(LEAST_RIGHT.language)
  })

  test.each(groupsBy('label'))('reads the action %s', (_, rows) => {
    expect(shareRight(rows)).toBeGreaterThanOrEqual(LEAST_RIGHT.action)
  })
})

describe('every phrase an app writes', () => {
  const URLS = [
    'apple.com',
    'https://www.youtube.com/watch?v=abc',
    'münchen.de/a'
  ]

  test.each(ACTIONS.map(({ id, phrase }) => [phrase, id]))(
    '"%s" is %s, and is sure of it',
    (phrase, id) => {
      const written = [
        phrase,
        phrase.toUpperCase(),
        `${phrase} `,
        ...(id === 'search'
          ? [`${phrase} for ramen madrid`]
          : URLS.map(url => `${phrase} of ${url}`))
      ]
      const read = written.map(text => [
        text,
        parse(text).action,
        parse(text).sure
      ])
      expect(read).toEqual(written.map(text => [text, id, true]))
    }
  )
})

describe('the sentences that failed before', () => {
  test.each([
    ['get the transcript of this video youtube.com/watch?v=abc', 'markdown'],
    ['get the captions of this video youtube.com/watch?v=abc', 'markdown'],
    ['get the transcript of this podcast', 'markdown'],
    ['video from youtube.com/watch?v=abc', 'video'],
    [
      'Récord a video of the charts in movement in http://v0-charts.vercel.app',
      'animated'
    ],
    ['hazme una captura de apple.com', 'screenshot'],
    ['hazme una captura de', 'screenshot'],
    ['faça um print de apple.com', 'screenshot'],
    ['faça um print de', 'screenshot'],
    ['summarize apple.com', 'markdown'],
    ['summarize', 'markdown'],
    ['record video of apple.com', 'animated'],
    ['Video de acme', 'video']
  ])('"%s" is %s', (text, action) => {
    expect(parse(text)).toMatchObject({ action, matched: true })
  })
})

describe('a sentence with no URL', () => {
  test.each([
    ['take a screenshot', 'screenshot'],
    ['take a screenshot of', 'screenshot'],
    ['convierte esta página en pdf', 'pdf'],
    ['get the logo', 'brand'],
    ['price', 'extract']
  ])('that asks for an action is that action: "%s"', (text, action) => {
    expect(parse(text).action).toBe(action)
  })

  test.each([
    'best screenshot api',
    'how to convert html to pdf',
    'mejores restaurantes de sevilla',
    'who is the ceo of nvidia',
    'nvidia stock price',
    'weather tomorrow in lisbon'
  ])('that asks for none is a search: "%s"', text => {
    expect(parse(text)).toMatchObject({ action: 'search', matched: true })
  })
})

describe('a sentence with no URL that opens as a search', () => {
  test.each([
    'google stock price',
    'google fonts',
    'please google brand colors',
    'search for animated gif',
    'look up animated gif',
    'Search brand colors'
  ])('is one, whatever it looks for: "%s"', text => {
    expect(parse(text)).toMatchObject({
      action: 'search',
      matched: true,
      confidence: 1,
      sure: true
    })
  })

  test('with a URL the model reads it', () => {
    expect(parse('google fonts of apple.com').action).toBe('brand')
  })

  test('is not one when the app left the search out', () => {
    const parseWith = createParser({
      actions: ACTIONS.filter(({ id }) => id !== 'search')
    })
    expect(parseWith('search for animated gif').action).toBe('animated')
  })

  test('is a rule of the app first', () => {
    const emails = { id: 'emails', phrase: 'find emails', rule: /\bemails\b/ }
    const parseWith = createParser({ actions: [...ACTIONS, emails] })
    expect(parseWith('search for emails').action).toBe('emails')
  })
})

describe('a request no action serves', () => {
  test.each([
    'hello',
    'hello there',
    'find the emails on acme.com',
    'delete my account on acme.com',
    'acme.com',
    '???',
    ''
  ])('gets the fallback, and is not sure: "%s"', text => {
    expect(parse(text)).toMatchObject({
      action: 'screenshot',
      matched: false,
      confidence: 0,
      sure: false
    })
  })
})

describe('how sure it is', () => {
  test('a picked action is', () => {
    expect(parse('hello', { action: 'pdf' })).toMatchObject({
      confidence: 1,
      sure: true
    })
  })

  test('is a number from 0 to 1', () => {
    for (const { confidence } of tests) {
      expect(confidence).toBeGreaterThanOrEqual(0)
      expect(confidence).toBeLessThanOrEqual(1)
    }
  })

  test('means it is nearly always right', () => {
    const sure = tests.filter(row => row.sure)
    expect(shareRight(sure)).toBeGreaterThan(0.98)
    expect(sure.length / tests.length).toBeGreaterThan(0.6)
  })
})

describe('the actions of an app', () => {
  const emails = { id: 'emails', phrase: 'find emails', rule: /\be-?mails?\b/ }
  const text = 'get the emails of example.com'

  test.each([
    ['before', [emails, ...ACTIONS]],
    ['after', [...ACTIONS, emails]]
  ])('go first when they are %s the built-in ones', (_, actions) => {
    const parseWith = createParser({ actions })
    expect(parseWith(text)).toMatchObject({
      action: 'emails',
      matched: true,
      confidence: 1,
      sure: true
    })
    expect(parseWith('take screenshot of example.com').action).toBe(
      'screenshot'
    )
  })

  test('the order of the built-in ones changes nothing', () => {
    const reversed = createParser({ actions: ACTIONS.toReversed() })
    for (const { text } of tests) expect(reversed(text)).toEqual(parse(text))
  })

  test('an action left out is not chosen, and no other takes its place', () => {
    const parseWith = createParser({
      actions: ACTIONS.filter(({ id }) => id !== 'video'),
      fallback: 'markdown'
    })
    expect(parseWith('download the video from example.com')).toMatchObject({
      action: 'markdown',
      matched: false,
      sure: false
    })
    expect(parseWith('pdf of example.com').action).toBe('pdf')
  })

  test('a built-in one with more fields is still built in', () => {
    const parseWith = createParser({
      actions: ACTIONS.map(action => ({ ...action, icon: action.id }))
    })
    expect(parseWith('hazme una captura de example.com').action).toBe(
      'screenshot'
    )
  })

  test('a built-in one with another rule is a rule of the app', () => {
    const parseWith = createParser({
      actions: ACTIONS.map(action =>
        action.id === 'pdf' ? { ...action, rule: /\bpaper\b/ } : action
      )
    })
    expect(parseWith('example.com on paper')).toMatchObject({
      action: 'pdf',
      confidence: 1
    })
  })

  test('none of the built-in ones leaves only the rules of the app', () => {
    const parseWith = createParser({ actions: [emails], fallback: 'emails' })
    expect(parseWith('take screenshot of example.com').matched).toBe(false)
  })
})

describe('the words marked for an action', () => {
  const actionOf = prompt =>
    prompt.segments.find(({ type }) => type === 'action')

  test('are none when a rule of the app chose and matches none', () => {
    const parseWith = createParser({
      actions: ACTIONS.map(action =>
        action.id === 'pdf' ? { ...action, rule: /print\s+out/ } : action
      )
    })
    const prompt = parseWith('print example.com out')
    expect(prompt.action).toBe('pdf')
    expect(actionOf(prompt)).toBeUndefined()
  })

  test('are none when the action picked is not the one the model chose', () => {
    const text = 'quiero bajar el sonido de apple.com'
    expect(parse(text).action).toBe('audio')
    expect(actionOf(parse(text, { action: 'video' }))).toBeUndefined()
  })
})

describe('a built-in action the app changed', () => {
  test('is not chosen by the model', () => {
    const parseWith = createParser({
      actions: ACTIONS.map(action =>
        action.id === 'pdf' ? { ...action, rule: /\bpaper\b/ } : action
      )
    })
    expect(parse('quiero imprimir example.com').action).toBe('pdf')
    expect(parseWith('quiero imprimir example.com').matched).toBe(false)
  })
})

describe('a link typed alone', () => {
  test.each([
    'https://ja.wikipedia.org/wiki/日本',
    'https://zh.wikipedia.org/wiki/中国',
    'https://namu.wiki/w/대한민국',
    'https://動画.com'
  ])('asks for nothing: %s', text => {
    expect(parse(text)).toMatchObject({ matched: false, raw: text })
  })

  test.each([
    'https://apple.com/のスクリーンショット',
    'apple.comのスクリーンショット'
  ])('is read with the words written against it: %s', text => {
    expect(parse(text).action).toBe('screenshot')
  })
})

describe('a long sentence', () => {
  test('is read up to its 400th character', () => {
    const long = `${'quiero ver '.repeat(40)}`.slice(0, 400)
    expect(parse(`${long} y bajar el mp3`)).toMatchObject({
      action: parse(long).action,
      confidence: parse(long).confidence
    })
  })
})

describe('the parser without a model', () => {
  const byRules = createCoreParser()

  test('chooses by the rules', () => {
    expect(byRules('pdf of example.com')).toMatchObject({
      action: 'pdf',
      matched: true,
      confidence: 1,
      sure: true
    })
    expect(byRules('hazme una captura de example.com').action).toBe(
      'screenshot'
    )
    expect(byRules('baja el clip de example.com')).toMatchObject({
      matched: false,
      confidence: 0,
      sure: false
    })
  })
})

describe('the highlight', () => {
  const marked = text =>
    parse(text).segments.find(({ type }) => type === 'action')?.text

  test.each([
    ['oye me sacas un pantallazo de apple.com', 'pantallazo'],
    ['Erstelle eine Linkvorschau für apple.com', 'Linkvorschau'],
    ['apple.com のスクリーンショット', 'スクリーンショット']
  ])('marks the words the model weighed most in "%s"', (text, word) => {
    expect(marked(text)).toContain(word)
  })

  test('is the same when the app passes back the action it got', () => {
    const text = 'oye me sacas un pantallazo de apple.com'
    const { action, segments } = parse(text)
    expect(parse(text, { action }).segments).toEqual(segments)
    expect(parse(text, { action: 'pdf' }).segments).not.toEqual(segments)
  })

  test('marks nothing when nothing was asked', () => {
    expect(marked('hello')).toBeUndefined()
    expect(marked('find the emails on acme.com')).toBeUndefined()
  })

  test('always adds up to what was typed, and never marks the URL', () => {
    for (const { text } of tests) {
      const { segments, raw } = parse(text)
      expect(segments.map(part => part.text).join('')).toBe(text)
      if (raw) {
        expect(segments.find(({ type }) => type === 'url')?.text).toBe(raw)
      }
    }
  })
})
