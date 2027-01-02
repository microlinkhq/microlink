import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const CONCURRENCY = 8
const TIMEOUT_MS = 300_000
const ATTEMPTS = 3
const MODELS = { train: 'sonnet', test: 'opus' }

const here = path => new URL(path, import.meta.url)
const labels = JSON.parse(readFileSync(here('./labels.json'), 'utf8'))

const GROUPS = [
  ['screenshot', 'animated', 'video', 'audio', 'embed'],
  ['markdown', 'text', 'html', 'metadata', 'preview'],
  ['pdf', 'brand', 'technologies', 'lighthouse'],
  ['extract', 'sitemap', 'function', 'none']
]

const LANGUAGES = {
  en: 'English',
  es: 'Spanish, from Spain and Latin America',
  pt: 'Portuguese, mostly from Brazil',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  hi: 'Hindi, half in Devanagari and half in Latin letters as people chat',
  ja: 'Japanese',
  zh: 'Chinese, mostly simplified'
}

const STYLES = {
  plain: 'Plain requests, from two words to one full sentence.',
  casual:
    'Chat style: lowercase, slang, abbreviations, missing accents, and a typo in one of every three sentences, also in the key word.',
  indirect:
    'Indirect requests: the person describes what they need or asks a question, and avoids the usual name of the feature.'
}

const MIXED =
  'A mix: a third plain, a third chat style with slang and typos, a third indirect.'

const lookalikeJobs = () =>
  Object.keys(LANGUAGES).map(language => ({
    file: `train/${language}-lookalikes-search.tsv`,
    ids: ['search'],
    prompt: `${COMMON}

Language: ${LANGUAGES[language]}.
Style: ${MIXED}

Write 70 sentences with the label search. ${labels.search}.
Each one is something for a search engine, with no URL and no request to search, and it names a company, product, place or thing whose name looks like a word this box knows without asking for it: Nvidia, Audi, Audible, a video card, a video game, a text message, a textbook, a PDF reader, a printer, a screen protector, a logo maker, a brand of shoes, an HTML course, a function in Excel, a speed limit, a price comparison, an audio interface, a lighthouse on the coast, a map of a city, an embedded system, a preview of a film, a record shop, a world record, a markdown editor. Use those and many others of your own. Ask who runs it, what it costs, where it is, which is best, how it works or what happened to it.`
  }))

const list = ids => ids.map(id => `- ${id}: ${labels[id]}`).join('\n')

const COMMON = `People type one sentence in a box that turns web pages into data. Write sentences they would really type.
Answer only with lines of the form label<TAB>sentence, with a real tab, no numbering, no header, no code block.
Use invented domains, or very famous sites where natural (youtube.com, wikipedia.org, amazon.com, instagram.com). Vary the shape of the URL (bare domain, with a path, with https://) and its place in the sentence. Never use a real person's name. No two sentences may share their structure.`

const actionsPrompt = (language, style, ids, { withUrl, withoutUrl }) =>
  `${COMMON}

Language: ${LANGUAGES[language]}.
Style: ${STYLES[style]}

The meaning of every label, so that no sentence fits two of them:
${list(Object.keys(labels))}

Write ${withUrl} sentences that contain a URL and ${withoutUrl} sentences that contain no URL or domain, for each of these labels: ${ids.join(
    ', '
  )}.
A sentence without a URL is still a clear request for that action, typed before the address is added, such as "take a screenshot" or "i need the logo of this site".`

const searchPrompt = (language, style, count) =>
  `${COMMON}

Language: ${LANGUAGES[language]}.
Style: ${STYLES[style]}

Write ${count} sentences with the label search. ${labels.search}.
- Half are only what someone types in a search engine, with no URL: questions, places, products, news, people's jobs, how-to. None asks to search.
- A quarter have no URL and are about the words this box knows, but are still searches: "best screenshot api", "how to convert html to pdf", "what is open graph", "free video editor".
- A quarter ask to search in words, such as "search the web for" or "google", and a third of those name a site or a file like next.js in what they look for.`

const TRAIN = { withUrl: 14, withoutUrl: 7, search: 60 }
const TEST = {
  en: { withUrl: 6, withoutUrl: 3, search: 18 },
  other: { withUrl: 3, withoutUrl: 1, search: 8 }
}

const trainJobs = () =>
  Object.keys(LANGUAGES).flatMap(language =>
    (language === 'en' || language === 'es'
      ? ['plain', 'casual', 'indirect']
      : ['plain', 'casual']
    ).flatMap(style => [
      ...GROUPS.map((ids, index) => ({
        file: `train/${language}-${style}-${index + 1}.tsv`,
        ids,
        prompt: actionsPrompt(language, style, ids, TRAIN)
      })),
      {
        file: `train/${language}-${style}-search.tsv`,
        ids: ['search'],
        prompt: searchPrompt(language, style, TRAIN.search)
      }
    ])
  )

/** What the first model got wrong most, written as new sentences. */
const WEAK_LANGUAGES = ['hi', 'ja', 'zh']
const WEAK_LABELS = ['markdown', 'audio', 'none']

const weakJobs = () => [
  ...WEAK_LANGUAGES.flatMap(language => [
    ...GROUPS.map((ids, index) => ({
      file: `train/${language}-indirect-${index + 1}.tsv`,
      ids,
      prompt: actionsPrompt(language, 'indirect', ids, TRAIN)
    })),
    {
      file: `train/${language}-indirect-search.tsv`,
      ids: ['search'],
      prompt: searchPrompt(language, 'indirect', TRAIN.search)
    }
  ]),
  ...Object.keys(LANGUAGES).flatMap(language =>
    ['casual', 'indirect'].map(style => ({
      file: `train/${language}-${style}-weak.tsv`,
      ids: WEAK_LABELS,
      prompt: `${actionsPrompt(language, style, WEAK_LABELS, {
        withUrl: 25,
        withoutUrl: 10
      })}
For markdown, two of every three are questions about what the page says: its rules, prices of a service, dates, opinions, steps.
For none, cover every kind in its meaning evenly.`
    }))
  )
]

const questionJobs = () =>
  Object.keys(LANGUAGES).map(language => ({
    file: `train/${language}-questions-search.tsv`,
    ids: ['search'],
    prompt: `${COMMON}

Language: ${LANGUAGES[language]}.
Style: ${MIXED}

Write 70 sentences with the label search. ${labels.search}.
Each one is a question or a wish to know something about the world, typed as it comes, with no URL and no request to search: who someone is, why something happens, how much a job pays, when something opens, which film or song it was, what to do about a problem at home, with health, money, pets, cars, travel, school or work. A third are about software, videos, music, prices of products or websites in general, and are still questions for a search engine.`
  }))

const testJobs = () =>
  Object.keys(LANGUAGES).flatMap(language => {
    const size = TEST[language] ?? TEST.other
    const mixed = prompt => prompt.replace(STYLES.plain, MIXED)
    return [
      ...GROUPS.map((ids, index) => ({
        file: `test/${language}-${index + 1}.tsv`,
        ids,
        prompt: mixed(actionsPrompt(language, 'plain', ids, size))
      })),
      {
        file: `test/${language}-search.tsv`,
        ids: ['search'],
        prompt: mixed(searchPrompt(language, 'plain', size.search))
      }
    ]
  })

const ask = (model, prompt) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        '--model',
        model,
        '--tools',
        '',
        '--setting-sources',
        'project',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--system-prompt',
        'You write data sets. You answer only with the lines asked for.'
      ],
      { cwd: tmpdir(), detached: true, stdio: ['pipe', 'pipe', 'inherit'] }
    )
    const timer = setTimeout(
      () => process.kill(-child.pid, 'SIGKILL'),
      TIMEOUT_MS
    )
    let output = ''
    child.stdout.on('data', chunk => (output += chunk))
    child.on('error', reject)
    child.on('close', code => {
      clearTimeout(timer)
      code === 0 ? resolve(output) : reject(new Error(`claude exited ${code}`))
    })
    child.stdin.end(prompt)
  })

const readRows = (output, ids) =>
  output
    .split('\n')
    .map(line => line.split('\t').map(part => part.trim()))
    .filter(row => row.length === 2 && ids.includes(row[0]) && row[1])

const write = async (model, { file, ids, prompt }) => {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const rows = readRows(await ask(model, prompt), ids)
      if (ids.every(id => rows.some(([label]) => label === id))) {
        writeFileSync(
          here(`./sentences/${file}`),
          rows.map(row => `${row.join('\t')}\n`).join('')
        )
        return console.log(file, rows.length)
      }
      console.error(file, `attempt ${attempt}: labels missing`)
    } catch (error) {
      console.error(file, `attempt ${attempt}: ${error.message}`)
    }
  }
  process.exitCode = 1
}

const run = async set => {
  mkdirSync(here(`./sentences/${set}/`), { recursive: true })
  const jobs = (
    set === 'train'
      ? [...trainJobs(), ...weakJobs(), ...questionJobs(), ...lookalikeJobs()]
      : testJobs()
  ).filter(({ file }) => !existsSync(here(`./sentences/${file}`)))
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      await write(MODELS[set], job)
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, next))
}

const set = process.argv[2]
if (!MODELS[set]) throw new Error('usage: node generate.mjs train|test')
await run(set)
