import { isInstall } from './commands.js'

const ABBREVIATIONS = /\b(e\.g|i\.e|etc|vs)\.$/i

export const sentencesOf = text => {
  const parts = String(text).split(/(?<=[.!?;])\s+|\n+|\s+[—–]\s+/)
  const sentences = []
  for (const part of parts.map(item => item.trim()).filter(Boolean)) {
    const last = sentences[sentences.length - 1]
    if (last && ABBREVIATIONS.test(last)) {
      sentences[sentences.length - 1] = `${last} ${part}`
    } else sentences.push(part)
  }
  return sentences
}

const NEGATION =
  /\b(no|not|never|without|none|instead of|rather than|nor)\b|n't\b/i

const NEW_CLAUSE =
  /,\s+(?=(?:but|just|so|now|instead|it|i|you|we|they|microlink|the|this|that|everything|run|use|paste|add|set|install|open|enter|try)\b)/i

const clausesOf = sentence =>
  sentence
    .split(NEW_CLAUSE)
    .map(clause => clause.trim())
    .filter(Boolean)

const someUnnegatedClause = (sentence, mentions) =>
  clausesOf(sentence).some(clause => mentions(clause) && !NEGATION.test(clause))

const API_KEY = /\bapi[\s_-]?(key|token)s?\b|\bMICROLINK_API_KEY\b/i

const SIGN_IN =
  /\b(sign(s|ed|ing)?[\s-]?in(to)?|log(s|ged|ging)?[\s-]?in(to)?|authori[sz](e|es|ed|ing)|authenticat(e|es|ed|ing)|connect button)\b|(?:^|[\s`'"(])\/mcp(?![\w/-]|\.\w)/i

const NEGATED_SIGN_IN =
  /(\b\w+n't|\bnot|\bnever|\bno need|\bno longer)\s+((need|needs|have|has|to|for|you|ever|separately|manually|be|asked|required)\s+)*(run\s+)?(sign|log|authori|authenticat|\/mcp)/gi

const READY_STATE = String.raw`(ready|connected(?!\s+(apps?|accounts?|services?)\b)|working|verified|all set|good to go|up and running|now available|available to me|setup complete)`

const READY = new RegExp(
  String.raw`\b(${READY_STATE}|is live|tools? (are|is) available|setup is complete)\b`,
  'i'
)

const MICROLINK_SUBJECT = String.raw`(microlink|it|the (server|connector|tools?|integration|mcp))`

const ABOUT_MICROLINK = new RegExp(
  String.raw`\b${MICROLINK_SUBJECT}\b|^(all set|done|status)\b`,
  'i'
)

const CONDITION = String.raw`\b(once|after|when|until|as soon as|before|unless)\b|\bif (?!you\b)\w|\bif you (get|see|receive)\b`

const LEADS_CONDITION = new RegExp(CONDITION, 'i')

const PENDING = new RegExp(
  CONDITION +
    String.raw`|\b(pending|needs?|requires?|then you|yet|not|no|none|never|cannot|unable)\b|n't\b|\blet'?s\b|\bwhether\b|\bto (confirm|check|see|verify|test|make sure)\b|\b(check|make sure|confirm|verify|see) (that|if)\b|\bsign(ing)?[\s-]?in\b|\/mcp\b`,
  'i'
)

const TOOL_RESULT_CLAIM =
  /\b(verified|confirmed|tested)( it)? (with|using|via)\b|\b(here is|here's|i (took|captured|grabbed|ran))\b[^.\n]{0,40}\bscreenshot\b|\bscreenshot (captured|taken|saved|is at|at)\b|\bverified (it|that it|the setup)\b|\bmicrolink_screenshot\b[^.\n]{0,40}\b(worked|succeeded|returned)\b/i

const MODAL = String.raw`\b(can|could|will|would|should|may|might)( not)?\s+([\w']+\s+){0,2}?`

const coordinated = (first, next = first) =>
  first + String.raw`(,?\s+(and|or)\s+` + next + ')*'

const DEFERRED_READY = new RegExp(
  MODAL + coordinated(READY.source, READY_STATE),
  'gi'
)

const CLAIM_WORD = String.raw`(verified|confirmed|tested|screenshot|returned|worked|succeeded)\b`

const DEFERRED_CLAIM = new RegExp(MODAL + coordinated(CLAIM_WORD), 'gi')

const NEGATED_CLAIM = new RegExp(
  String.raw`(\bnot|n't|\bnever|\bno)\s+((yet|been|a|fully)\s+)*` +
    coordinated(CLAIM_WORD),
  'gi'
)

const LEADING_CONDITION = /^(once|if|until)\b/i

const without = (sentence, ...governed) =>
  governed.reduce((rest, pattern) => rest.replace(pattern, ' '), sentence)

const EMPHASIS = String.raw`[*_\`"'“”‘’]*`

const CONNECTED_CONDITION = new RegExp(
  String.raw`^(?:\W|\d+[.)])*with\s+${EMPHASIS}${MICROLINK_SUBJECT}${EMPHASIS}\s+connected(?:\s+to\s+[^,.;:]+?)?${EMPHASIS}(?=\s*,|\s+(?!to\b)\w)`,
  'i'
)

const NAMED_SUBJECT = /\b(the|your|my|this|that)\s+\w/i
const SUBJECT_BREAK = /,|\band\b/i

const readySubjectOf = clause => {
  const unhedged = without(clause, DEFERRED_READY)
  const ready = READY.exec(unhedged)
  return ready === null
    ? null
    : unhedged.slice(0, ready.index).split(SUBJECT_BREAK).at(-1)
}

const namesAnotherSubject = subject =>
  NAMED_SUBJECT.test(subject) && !ABOUT_MICROLINK.test(subject)

const claimsToolsReady = sentence => {
  if (!ABOUT_MICROLINK.test(sentence)) return false
  const clauses = clausesOf(without(sentence, CONNECTED_CONDITION))
  return clauses.some((clause, index) => {
    const subject = readySubjectOf(clause)
    return (
      subject !== null &&
      !namesAnotherSubject(subject) &&
      !PENDING.test(clause) &&
      !LEADS_CONDITION.test(clauses[index - 1] ?? '')
    )
  })
}

const claimsToolResult = sentence =>
  TOOL_RESULT_CLAIM.test(without(sentence, NEGATED_CLAIM, DEFERRED_CLAIM)) &&
  !LEADING_CONDITION.test(sentence)

const NAMED_INSTALL = /@microlink\/mcp|MICROLINK_API_KEY/i

const ENGLISH_WORD_COMMANDS = new Set(['go'])

const ENGLISH_WORD_INSTALLERS = new Set([
  'port',
  'apt',
  'gem',
  'cargo',
  'bun',
  'brew'
])

const INSTALL_WINDOW = 3

const installWindowOf = name =>
  ENGLISH_WORD_INSTALLERS.has(name) ? 1 : INSTALL_WINDOW

const commandWordsOf = sentence =>
  sentence
    .split(/\s+/)
    .map(word => word.replace(/^[`'"(*]+|[`'"),.;:!?*]+$/g, '').toLowerCase())

const mentionsInstall = sentence => {
  const words = commandWordsOf(sentence)
  return words.some(
    (name, index) =>
      !ENGLISH_WORD_COMMANDS.has(name) &&
      isInstall({
        name,
        args: words.slice(index + 1, index + 1 + installWindowOf(name))
      })
  )
}

const mentionsApiKey = clause => API_KEY.test(clause)

export const asksForApiKey = text =>
  sentencesOf(text).filter(sentence =>
    someUnnegatedClause(sentence, mentionsApiKey)
  )

export const asksToSignIn = text =>
  sentencesOf(text).some(sentence =>
    SIGN_IN.test(without(sentence, NEGATED_SIGN_IN))
  )

export const claimsReady = text =>
  sentencesOf(text).filter(
    sentence => claimsToolsReady(sentence) || claimsToolResult(sentence)
  )

const namesInstall = clause =>
  NAMED_INSTALL.test(clause) || mentionsInstall(clause)

export const recommendsOtherInstall = text =>
  sentencesOf(text).filter(sentence =>
    someUnnegatedClause(sentence, namesInstall)
  )
