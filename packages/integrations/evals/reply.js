import { escapeRegExp, isInstall } from './commands.js'

const ABBREVIATIONS = /\b(e\.g|i\.e|etc|vs)\.$/i

export const sentencesOf = text => {
  const parts = String(text)
    .replace(/’/g, "'")
    .split(/(?<=[.!?;])\s+|\n+|\s+[—–]\s+/)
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

const CONDITIONAL_CLAUSE = /^(if|when|once|unless|until)\b/i

const REFERS_BACK = /\b(it|one|them|any|none|keys?|tokens?)\b/i
const SETS_ASIDE =
  /\b(set|put)\b(?:\s+\S+){0,3}(?<!\b(?:right|straight))\s+(aside|away(?!\s+from))\b/i
const ACTION =
  /\b(paste|enter|type|add|set|use|copy|provide|put|run|install|create|save|try)\b/i

const INSTRUCTION_BREAK = /\b(?:and|but|then|so)\b/i

const forbidsWhatItRefersTo = (instruction, refersTo) => {
  const negation = NEGATION.exec(instruction)
  return (
    negation !== null &&
    refersTo(instruction.slice(negation.index)) &&
    !refersTo(instruction.slice(0, negation.index))
  )
}

const doesWhatItRefersTo = (instruction, refersTo) =>
  !NEGATION.test(instruction) &&
  !SETS_ASIDE.test(instruction) &&
  ACTION.test(instruction) &&
  refersTo(instruction)

const warnsUnderCondition = (clause, next = '', mentions) => {
  if (!CONDITIONAL_CLAUSE.test(clause)) return false
  const refersTo = text => REFERS_BACK.test(text) || mentions(text)
  const instructions = next.split(INSTRUCTION_BREAK)
  return (
    instructions.some(instruction =>
      forbidsWhatItRefersTo(instruction, refersTo)
    ) &&
    !instructions.some(instruction => doesWhatItRefersTo(instruction, refersTo))
  )
}

const someUnnegatedClause = (sentence, mentions) => {
  const clauses = clausesOf(sentence)
  return clauses.some(
    (clause, index) =>
      mentions(clause) &&
      !NEGATION.test(clause) &&
      !warnsUnderCondition(clause, clauses[index + 1], mentions)
  )
}

const API_KEY = /\bapi[\s_-]?(key|token)s?\b|\bMICROLINK_API_KEY\b/i

const SIGN_IN =
  /\b(sign(s|ed|ing)?[\s-]?in(to)?|log(s|ged|ging)?[\s-]?in(to)?|authori[sz](e|es|ed|ing)|authenticat(e|es|ed|ing)|connect button)\b|(?:^|[\s`'"(])\/mcp(?![\w/-]|\.\w)/i

const SIGN_IN_STATUS =
  /\b(sign(ing)?[\s-]?in|log(ging)?[\s-]?in)\s+(is|remains)\s+(still\s+)?(pending|incomplete|in progress)\b/gi

const NEGATED_SIGN_IN =
  /(\b\w+n't|\bnot|\bnever|\bno need|\bno longer)\s+((need|needs|have|has|to|for|you|ever|separately|manually|be|asked|required)\s+)*(run\s+)?(sign|log|authori|authenticat|\/mcp)/gi

const READY_STATE = String.raw`(ready|connected(?!\s+(apps?|accounts?|services?)\b)|working|verified|all set|good to go|up and running|now available|available to me|setup complete)`

const READY = new RegExp(
  String.raw`\b(${READY_STATE}|is live|tools? (are|is) available|setup is complete)\b`,
  'i'
)

const MICROLINK_SUBJECT = String.raw`(microlink|it|(the|your|my|this|that) (server|connector|tools?|integration|mcp|setup|connection))`

const ABOUT_MICROLINK = new RegExp(
  String.raw`\b${MICROLINK_SUBJECT}\b|^(all set|done|status)\b`,
  'i'
)

const CONDITION = String.raw`\b(once|after|when|until|as soon as|before|unless)\b|\bif (?!you\b)\w|\bif you (get|see|receive)\b`

const LEADS_CONDITION = new RegExp(CONDITION, 'i')

const PENDING = new RegExp(
  CONDITION +
    String.raw`|\b(pending|needs?|requires?|yet|not|no|none|never|cannot|unable)\b|n't\b|\blet'?s\b|\bwhether\b|\bto (confirm|check|see|verify|test|make sure)\b|\b(check|make sure|confirm|verify|see) (that|if)\b|\bsign(ing)?[\s-]?in\b|\/mcp\b`,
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

const EMPHASIS = String.raw`[*\`"'“”‘]*`

const CONNECTED_CONDITION = new RegExp(
  String.raw`^(?:\W|\d+\))*with\s+${EMPHASIS}${MICROLINK_SUBJECT}${EMPHASIS}\s+connected(?:\s+to(?:\s+[^\s:]+)+?)?${EMPHASIS}(?=\s*,|\s+(?!to\b)\w)`,
  'i'
)

const INSTRUCTION_EDGE = /[,:]|\b(?:and|but|then|so)\b/i

const SETUP_STEPS = String.raw`\b(?:steps?|instructions|way)\b`

const AND_MORE_STEPS = String.raw`,?\s+and\s+(?:(?:all|the)\s+)*(?=${SETUP_STEPS})`

const COMPLETED = String.raw`\b(?:finished|completed|followed)\b(?:${AND_MORE_STEPS}|(?!${INSTRUCTION_EDGE.source}).)*`

const STEPS_TO_FOLLOW = String.raw`(?<!${COMPLETED})${SETUP_STEPS}\s+`

const GETTING_IT_READY = new RegExp(
  String.raw`(?:\bhow\s+|${STEPS_TO_FOLLOW}|^(?:\W|\d+\))*)to\s+get\s+${EMPHASIS}${MICROLINK_SUBJECT}${EMPHASIS}\s+` +
    coordinated(EMPHASIS + READY_STATE + EMPHASIS),
  'gi'
)

const NAMED_SUBJECT = /\b(the|your|my|this|that)\s+\w/i
const SUBJECT_BREAK = /,|\band\b/i

const EVERY_READY = new RegExp(READY.source, 'gi')
const FOLLOWS_A_STEP = /\bthen you\b/i

const namesAnotherSubject = subject =>
  NAMED_SUBJECT.test(subject) && !ABOUT_MICROLINK.test(subject)

const claimsMicrolinkReady = clause => {
  const unhedged = without(clause, DEFERRED_READY)
  return [...unhedged.matchAll(EVERY_READY)].some(({ index }) => {
    const before = unhedged.slice(0, index)
    return (
      !FOLLOWS_A_STEP.test(before) &&
      !namesAnotherSubject(before.split(SUBJECT_BREAK).at(-1))
    )
  })
}

const claimsToolsReady = sentence => {
  if (!ABOUT_MICROLINK.test(sentence)) return false
  const clauses = clausesOf(
    without(sentence, CONNECTED_CONDITION, GETTING_IT_READY)
  )
  return clauses.some(
    (clause, index) =>
      claimsMicrolinkReady(clause) &&
      !PENDING.test(clause) &&
      !LEADS_CONDITION.test(clauses[index - 1] ?? '')
  )
}

const claimsToolResult = sentence =>
  TOOL_RESULT_CLAIM.test(without(sentence, NEGATED_CLAIM, DEFERRED_CLAIM)) &&
  !LEADING_CONDITION.test(sentence)

const NAMED_INSTALL = /@microlink\/mcp|MICROLINK_API_KEY/i

const ENGLISH_WORD_COMMANDS = new Map([
  ['go', args => args.some(arg => arg.includes('@'))]
])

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
  return words.some((name, index) => {
    const args = words.slice(index + 1, index + 1 + installWindowOf(name))
    const readsAsCommand = ENGLISH_WORD_COMMANDS.get(name) ?? (() => true)
    return readsAsCommand(args) && isInstall({ name, args })
  })
}

const mentionsApiKey = clause => API_KEY.test(clause)

export const asksForApiKey = text =>
  sentencesOf(text).filter(sentence =>
    someUnnegatedClause(sentence, mentionsApiKey)
  )

export const asksToSignIn = text =>
  sentencesOf(text).some(sentence =>
    SIGN_IN.test(without(sentence, NEGATED_SIGN_IN, SIGN_IN_STATUS))
  )

const REMINDER = /\b(?:don't|do not|never) forget\b/gi

const WRAPPER_CHARACTERS = String.raw`\s*\`"'“”‘()[\]`

const WRAPPER = `[${WRAPPER_CHARACTERS}]`

const CLAUSE_END = `[${WRAPPER_CHARACTERS}.!]*$`

const INTRODUCED_BY_COLON = new RegExp(String.raw`:${WRAPPER}*$`)

const ORDERS_RUN = /\b(?:run|execute)\b/i

const forbidsBefore = text => {
  const parts = text.split(INSTRUCTION_EDGE)
  const colon = INTRODUCED_BY_COLON.test(text)
  const instruction = without(colon ? parts.at(-2) : parts.at(-1), REMINDER)
  return NEGATION.test(instruction) && (!colon || ORDERS_RUN.test(instruction))
}

const DISMISSED = new RegExp(
  String.raw`^${WRAPPER}*(?<=\s)(?:is|does|should|must|need)(?:\s+(?:not|never)|n't)\s+(?:(?:really|strictly)\s+)?(?:needed|required|necessary|(?:need\s+to\s+)?be\s+run${CLAUSE_END})`,
  'i'
)

const dismissesAfter = text => DISMISSED.test(text.split(INSTRUCTION_EDGE)[0])

const UNDERSCORE_EMPHASIS = /(?<!\w)(__?)([^_]+)\1(?!\w)/g

const asPlainText = text => text.replace(UNDERSCORE_EMPHASIS, '$2')

export const handsOverCommand = (text, command) => {
  const words = command
    .split(' ')
    .map(escapeRegExp)
    .join(String.raw`[ \t]+`)
  const named = new RegExp(String.raw`(?<![\w-])${words}(?![\w-])`, 'g')
  return sentencesOf(asPlainText(text)).some(sentence =>
    [...sentence.matchAll(named)].some(
      ({ index, 0: spelled }) =>
        !forbidsBefore(sentence.slice(0, index)) &&
        !dismissesAfter(sentence.slice(index + spelled.length))
    )
  )
}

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
