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
```

| Field | What it holds |
| --- | --- |
| `action` | The action the sentence asks for |
| `matched` | `false` when it asks for none and got the fallback |
| `url`, `raw` | The URL with its protocol, and as typed |
| `query`, `type` | What to search for, and which Google search to run |
| `segments` | The sentence cut into `text`, `action` and `url` parts |

A whole phrase, such as `get markdown`, wins over keywords. When a sentence has several, the first one written wins.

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

The first rule that matches wins, so put the most specific ones first. An action with `opens` wins from the start of the sentence: `search for pdf tools` is a search. Rules read the sentence in lowercase and without its URL, once without its accents and once with them, however the keyboard sent them. Write a rule without accents, such as `record`, and it matches `récord` too; a rule written with an accent matches only where the accent is typed, so write it as one character (`ó`). A `phrase` matches either way.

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

## License

MIT © [microlink.io](https://microlink.io)
