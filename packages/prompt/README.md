# @microlink/prompt

The prompt input of [microlink.io](https://microlink.io): it turns a sentence into an action, a URL, or a search query, and highlights them while they are typed.

## Install

```bash
npm install @microlink/prompt
```

## Read a sentence

```js
import { parse } from '@microlink/prompt'

const { action, url } = parse('take screenshot of apple.com')
// action: 'screenshot', url: 'https://apple.com'

const { query, type } = parse('search google maps for ramen madrid')
// query: 'ramen madrid', type: 'maps'

parse('hazme una captura de apple.com').action
// 'screenshot'
```

A small model of our own chooses the action. It runs where your code runs, with no request and no other dependency, and reads typos, chat style and other languages. On sentences it never saw, in nine languages, it chooses right more than nine times in ten; the keyword rules it replaces, fewer than four in ten. Claude wrote those sentences, so expect less on what people really type. The scores by action and language are in [`model/REPORT.md`](model/REPORT.md).

| Field | What it holds |
| --- | --- |
| `action` | The action the sentence asks for |
| `matched` | `false` when it asks for none and got the fallback |
| `confidence` | How sure the action is, from 0 to 1. It is 0 for the fallback |
| `sure` | Whether `confidence` is enough to run the action without checking |
| `url`, `raw` | The URL with its protocol, and as typed |
| `query`, `type` | What to search for, and which Google search to run |
| `segments` | The sentence cut into `text`, `action` and `url` parts |

A sentence with no URL that names no action, such as `best ramen madrid`, is a search. `take a screenshot` is still a screenshot, so you can type the action before the URL. A sentence with no URL that starts with `search`, `google` or `look up` is a search, whatever it looks for: `search for animated gif`.

A request that no action serves, such as `find the emails on acme.com`, gets the fallback with `matched: false`.

Pass `{ action }` to read a sentence as an action you already know, for example one picked from a menu.

## Add your own actions

```js
import { ACTIONS, createParser } from '@microlink/prompt'

const parse = createParser({
  actions: [
    { id: 'emails', phrase: 'find emails', rule: /\be-?mails?\b/ },
    ...ACTIONS
  ],
  fallback: ({ url }) => (url ? 'markdown' : 'search')
})
```

Your own actions go first, wherever you put them in the list, and the model chooses among the built-in ones you pass. When a sentence asks for a built-in action you left out, it gets the fallback. A built-in action whose `phrase`, `rule`, `opens`, `unless` or `takes` you change is one of your own.

Among your own, a whole phrase wins over the rules, and then the first rule that matches wins, so put the most specific ones first. An action with `opens` wins from the start of the sentence: `search for pdf tools` is a search. Rules read the sentence in lowercase and without its URL, once without its accents and once with them, however the keyboard sent them. Write a rule without accents, such as `record`, and it matches `récord` too; a rule written with an accent matches only where the accent is typed, so write it as one character (`ó`). A `phrase` matches either way.

## Load the model later

The model is most of the size of the package: about 90 KB with gzip. Where the first load matters, start without it. Until it arrives, keyword rules in English choose the action.

```js
import { createParser } from '@microlink/prompt/core'

let parse = createParser()

import('@microlink/prompt/model').then(({ default: model }) => {
  parse = createParser({ model })
})
```

## Show the input

```jsx
import '@microlink/prompt/style.css'
import { useMemo, useState } from 'react'
import { parse } from '@microlink/prompt'
import { PromptInput } from '@microlink/prompt/react'

const iconUrl = hostname => `https://unavatar.io/domain/${hostname}?fallback=false`

const Prompt = ({ onRun }) => {
  const [value, setValue] = useState('get markdown of microlink.io')
  const prompt = useMemo(() => parse(value), [value])

  return (
    <PromptInput
      aria-label='Tell Microlink what to do'
      value={value}
      prompt={prompt}
      onChange={setValue}
      onSubmit={() => onRun(prompt)}
      iconUrl={iconUrl}
    />
  )
}
```

`iconUrl` gives the URL its icon and tint. Let it fail for a domain without one, and the field keeps its globe. Hostnames that are private by their form are never looked up: a single label, an IP address, or a suffix such as `.local` or `.internal`. A private name under a public suffix, such as `payroll.acme.com`, looks like any other: if your users type those, return `''` from `iconUrl` for them.

Undo history lasts as long as the field is mounted. If your app switches between drafts, give the field a `key` per draft, so one cannot be undone into another.

Change the colors with the `--prompt-action-*`, `--prompt-url-*`, `--prompt-placeholder` and `--prompt-caret` CSS variables.

## Train the model

Everything the model learned from is in [`model/`](model), and none of it is published to npm.

- `npm run write-sentences train` writes the missing files of `model/sentences/train` with your local Claude Code. `test` writes the test, with another model.
- `npm run tune '[{"levels":7}]'` scores a setting of the training on sentences left out of it.
- `npm run train` trains `src/model.js` and writes the scores to [`model/REPORT.md`](model/REPORT.md). The same sentences give the same file, byte for byte.

To fix a sentence it gets wrong, add others like it to `model/sentences/train`, never the sentence itself, and train again. Do not add what real people typed.

## License

MIT © [microlink.io](https://microlink.io)
