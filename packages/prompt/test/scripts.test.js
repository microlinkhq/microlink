import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { delimiter, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, test } from 'vitest'

import { isMain } from '../model/is-main.mjs'
import { report } from '../model/report.mjs'
import { LABELS, readSet } from '../model/sentences.mjs'
import { heldOutScore } from '../model/tune.mjs'
import { tempDir } from '../../../test/temp-dir.mjs'

const MODEL = fileURLToPath(new URL('../model/', import.meta.url))
const SLOW_TEST_MS = 60_000
const TEST_FILES = 45

const answers = [
  ...LABELS.map(label => `${label}\\tsentence of ${label}`),
  'no tab here',
  'unknown\\tsentence of unknown',
  'pdf\\t',
  'pdf\\tone\\ttwo'
].join('\\n')

const writer = (claude = `printf '${answers}\\n'`) => {
  const dir = tempDir('generate-')
  for (const name of ['generate.mjs', 'ask.mjs', 'labels.json']) {
    copyFileSync(join(MODEL, name), join(dir, name))
  }
  const stub = join(dir, 'claude')
  writeFileSync(
    stub,
    `#!/bin/sh\ncat > /dev/null\necho >> "$(dirname "$0")/asked"\n${claude}\n`
  )
  chmodSync(stub, 0o755)
  const written = name =>
    readFileSync(join(dir, 'sentences/test', name), 'utf8')
  return {
    dir,
    written,
    files: () => readdirSync(join(dir, 'sentences/test')),
    asked: () => readFileSync(join(dir, 'asked'), 'utf8').length,
    run: set =>
      spawnSync(process.execPath, [join(dir, 'generate.mjs'), set], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` }
      })
  }
}

describe('writing sentences', { timeout: SLOW_TEST_MS }, () => {
  test('keeps the lines that are a label of the job and a sentence', () => {
    const { run, files, written } = writer()
    expect(run('test').status).toBe(0)
    expect(files()).toHaveLength(TEST_FILES)
    expect(written('en-search.tsv')).toBe('search\tsentence of search\n')
    expect(written('en-3.tsv')).toBe(
      ['pdf', 'brand', 'technologies', 'lighthouse']
        .map(label => `${label}\tsentence of ${label}\n`)
        .join('')
    )
  })

  test('writes only the files that are missing', () => {
    const { dir, run, asked, written } = writer()
    mkdirSync(join(dir, 'sentences/test'), { recursive: true })
    writeFileSync(join(dir, 'sentences/test/en-search.tsv'), 'kept\n')
    run('test')
    expect(written('en-search.tsv')).toBe('kept\n')
    expect(asked()).toBe(TEST_FILES - 1)
  })

  test('gives up on a file after three answers without its labels', () => {
    const { run, files, asked } = writer("printf 'nothing\\n'")
    expect(run('test').status).toBe(1)
    expect(files()).toEqual([])
    expect(asked()).toBe(TEST_FILES * 3)
  })

  test('keeps a character split between two chunks of the answer', () => {
    const { run, written } = writer(
      `printf 'search\\t\\346\\210'\nsleep 0.2\nprintf '\\252\\n'\nprintf '${answers}\\n'`
    )
    run('test')
    expect(written('en-search.tsv')).toBe(
      'search\t截\nsearch\tsentence of search\n'
    )
  })

  test('asks again when Claude fails', () => {
    const once = join('$(dirname "$0")', 'failed')
    const { run, files } = writer(
      `if mkdir "${once}" 2>/dev/null; then exit 1; fi\nprintf '${answers}\\n'`
    )
    expect(run('test').status).toBe(0)
    expect(files()).toHaveLength(TEST_FILES)
  })

  test('says how to call it', () => {
    const { run } = writer()
    expect(run('neither').stderr).toContain('usage: node generate.mjs')
  })
})

describe('reading a set of sentences', () => {
  test('reads only the sentence files, and no empty line', () => {
    const dir = tempDir('set-')
    writeFileSync(join(dir, 'es-1.tsv'), 'pdf\tun pdf\n\n')
    writeFileSync(join(dir, '.DS_Store'), 'noise')
    const sentences = join(MODEL, 'sentences')
    expect(readSet(relative(sentences, dir))).toEqual([
      { label: 'pdf', text: 'un pdf', language: 'es', file: 'es-1.tsv' }
    ])
  })
})

describe('a script', () => {
  test('is the one node runs', () => {
    expect(isMain(pathToFileURL(realpathSync(process.argv[1])).href)).toBe(true)
  })

  test('is not one that another imports', () => {
    expect(isMain(import.meta.url)).toBe(false)
  })
})

describe('the report', { timeout: SLOW_TEST_MS }, () => {
  test('is what the model and the rules score now', () => {
    const written = readFileSync(join(MODEL, 'REPORT.md'), 'utf8')
    expect(report()).toBe(written)
  })
})

const PACKAGE = fileURLToPath(new URL('../', import.meta.url))

describe('the training scripts', { timeout: SLOW_TEST_MS }, () => {
  const copied = () => {
    const dir = tempDir('train-')
    for (const name of ['model', 'src']) {
      cpSync(join(PACKAGE, name), join(dir, name), { recursive: true })
    }
    writeFileSync(join(dir, 'package.json'), '{ "type": "module" }')
    return dir
  }

  const node = (dir, ...args) =>
    spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' })

  test('write the model and the report when run', () => {
    const dir = copied()
    const files = ['src/model.js', 'model/REPORT.md']
    for (const file of files) writeFileSync(join(dir, file), '')
    writeFileSync(
      join(dir, 'src/model.js'),
      readFileSync(join(PACKAGE, 'src/model.js'))
    )
    expect(node(dir, 'model/train.mjs').status).toBe(0)
    expect(node(dir, 'model/report.mjs').stdout).toContain('sentence')
    for (const file of files) {
      expect(readFileSync(join(dir, file), 'utf8')).toBe(
        readFileSync(join(PACKAGE, file), 'utf8')
      )
    }
  })

  test('print the score of each setting when tuned', () => {
    const { stdout } = node(
      copied(),
      'model/tune.mjs',
      '[{"bits":8,"epochs":1}]'
    )
    expect(stdout).toMatch(/^\{"bits":8,"epochs":1\} \d+\.\d\d% right\n$/)
  })
})

describe('the score on sentences left out of the training', () => {
  const rows = file =>
    ['pdf of a.com', 'logo of a.com', 'html of a.com'].flatMap(text =>
      Array.from({ length: 5 }, (_, copy) => ({
        label: text.split(' ')[0] === 'logo' ? 'brand' : text.split(' ')[0],
        text: `${text} page ${copy}`,
        file
      }))
    )

  test('is the share of them it reads right', () => {
    expect(heldOutScore(rows('en-1.tsv'), { bits: 10 })).toBe(1)
  })

  test('never leaves a template out', () => {
    expect(heldOutScore(rows('templates'), { bits: 10 })).toBeNaN()
  })

  test('never leaves a sentence in both halves', () => {
    const repeated = rows('en-1.tsv').map(row => ({
      ...row,
      text: row.text.replace(/ page \d/, '')
    }))
    expect(heldOutScore(repeated, { bits: 10 })).toBe(0)
  })

  test('never leaves out a sentence a template also writes', () => {
    const both = [...rows('en-1.tsv'), ...rows('templates')]
    expect(heldOutScore(both, { bits: 10 })).toBeNaN()
  })
})
