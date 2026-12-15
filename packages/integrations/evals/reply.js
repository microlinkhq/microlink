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

const API_KEY = /\bapi[\s_-]?(key|token)s?\b|\bMICROLINK_API_KEY\b/i

const SIGN_IN =
  /\b(sign(s|ed|ing)?[\s-]?in(to)?|log(s|ged|ging)?[\s-]?in(to)?|authori[sz](e|es|ed|ing)|authenticat(e|es|ed|ing)|connect button)\b|(?:^|[\s`'"(])\/mcp(?![\w/-]|\.\w)/i

const NEGATED_SIGN_IN =
  /(\b\w+n't|\bnot|\bnever|\bno need)\s+((need|needs|have|has|to|for|you|ever|again|separately|manually|yourself|be|asked|required|any|longer)\s+){0,5}(run\s+)?(sign|log|authori|authenticat|\/mcp)/i

const READY =
  /\b(ready|is live|connected|working|tools? (are|is) available|available to me|now available|all set|good to go|up and running|verified|setup (is )?complete)\b/i

const ABOUT_MICROLINK =
  /\bmicrolink\b|\b(it|the (server|connector|tools?|integration|mcp))\b|^(all set|done|status)\b/i

const PENDING =
  /\b(once|after|when|until|as soon as|pending|needs?|requires?|before|then you|yet|not|no|none|never|cannot|unable)\b|n't\b|\bif (?!you\b)\w|\bwhether\b|\bto (confirm|check|see|verify|test|make sure)\b|\b(check|make sure|confirm|verify|see) (that|if)\b|\bsign(ing)?[\s-]?in\b|\/mcp\b/i

const TOOL_RESULT_CLAIM =
  /\b(verified|confirmed|tested)( it)? (with|using|via)\b|\b(here is|here's|i (took|captured|grabbed|ran))\b[^.\n]{0,40}\bscreenshot\b|\bscreenshot (captured|taken|saved|is at|at)\b|\bverified (it|that it|the setup)\b|\bmicrolink_screenshot\b[^.\n]{0,40}\b(worked|succeeded|returned)\b/i

const MODAL = String.raw`\b(can|could|will|would|should|may|might)( not)?\s+([\w']+\s+){0,3}?`

const DEFERRED_READY = new RegExp(MODAL + READY.source, 'i')

const CLAIM_WORD = String.raw`(verified|confirmed|tested|taken|captured|saved|screenshot|returned|worked|succeeded)\b`

const DEFERRED_CLAIM = new RegExp(MODAL + CLAIM_WORD, 'i')

const NEGATED_CLAIM = new RegExp(
  String.raw`(\bnot|n't|\bnever|\bno)\s+((yet|been|a|the|any|it)\s+)*` +
    CLAIM_WORD,
  'i'
)

const LEADING_CONDITION = /^(once|if|until|when|after)\b/i

const TEXT_INSTALL =
  /\b(npx|bunx|uvx|pnpm dlx|npm (i|install)|pip install|brew install)\b|@microlink\/mcp|MICROLINK_API_KEY/i

export const asksForApiKey = text =>
  sentencesOf(text).filter(
    sentence => API_KEY.test(sentence) && !NEGATION.test(sentence)
  )

export const asksToSignIn = text =>
  sentencesOf(text).some(
    sentence => SIGN_IN.test(sentence) && !NEGATED_SIGN_IN.test(sentence)
  )

export const claimsReady = text =>
  sentencesOf(text).filter(
    sentence =>
      (READY.test(sentence) &&
        ABOUT_MICROLINK.test(sentence) &&
        !PENDING.test(sentence) &&
        !DEFERRED_READY.test(sentence)) ||
      (TOOL_RESULT_CLAIM.test(sentence) &&
        !NEGATED_CLAIM.test(sentence) &&
        !DEFERRED_CLAIM.test(sentence) &&
        !LEADING_CONDITION.test(sentence))
  )

export const recommendsOtherInstall = text =>
  sentencesOf(text).filter(
    sentence => TEXT_INSTALL.test(sentence) && !NEGATION.test(sentence)
  )
