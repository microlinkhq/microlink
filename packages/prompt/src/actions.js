const TRANSCRIPT = /lyrics|transcript|subtitles|captions/

/**
 * What a sentence can ask for, most specific first: the first rule that
 * matches wins. `phrase` is the sentence an app writes for the action, and
 * always means it. A sentence that starts with `opens` is the action, whatever
 * it says next. `unless` hands the sentence to another action.
 */
export const ACTIONS = [
  {
    id: 'sitemap',
    phrase: 'get the sitemap',
    rule: /sitemap|every url|all (the )?urls|list (the )?pages/
  },
  {
    id: 'animated',
    phrase: 'record animated screenshot',
    rule: /\banimated\b|animation|screen ?cast|\bgif\b|\brecord\b/
  },
  {
    id: 'screenshot',
    phrase: 'take screenshot',
    rule: /screenshot|screen ?shot|capture|snap|take a (pic|photo|picture|shot)|image of|how .{0,200} looks?/
  },
  {
    id: 'pdf',
    phrase: 'generate PDF',
    rule: /\bpdf\b|print|printable|to a doc|as a doc/
  },
  {
    id: 'brand',
    phrase: 'get brand',
    rule: /\bbrand\b|\blogo\b|favicon|\bicon of\b|design ?system|colou?r palette|\bfonts?\b|typography|style ?guide/
  },
  {
    id: 'lighthouse',
    phrase: 'run lighthouse audit',
    rule: /lighthouse|performance|page ?speed|web ?vitals|\binsights?\b|audit|core web/
  },
  {
    id: 'technologies',
    phrase: 'detect technologies',
    rule: /technolog|tech ?stack|built ?with|wappalyzer|frameworks? used|stack of/
  },
  {
    id: 'html',
    phrase: 'get HTML',
    rule: /\bhtml\b|raw html|page source|source code|markup/
  },
  {
    id: 'function',
    phrase: 'run function',
    rule: /\bfunction\b|run (a |some )?(code|js|script)|custom (js|code|script)|evaluate|execute|\$\$?eval/
  },
  {
    id: 'extract',
    phrase: 'extract product data',
    rule: /product data|\bprices?\b|\bamazon\b|structured (data|json)|css selectors?/
  },
  {
    id: 'video',
    phrase: 'extract video',
    rule: /\bvideo\b|\bmp4\b|extract video|video from/,
    unless: { rule: TRANSCRIPT, id: 'markdown' }
  },
  {
    id: 'audio',
    phrase: 'extract audio',
    rule: /\baudio\b|\bmp3\b|\bsound\b|podcast/,
    unless: { rule: TRANSCRIPT, id: 'markdown' }
  },
  {
    id: 'text',
    phrase: 'extract text',
    rule: /plain ?text|readable text|extract (the )?text|just the text|\btext of\b|\btext from\b/
  },
  {
    id: 'metadata',
    phrase: 'extract metadata',
    rule: /metadata|meta ?data|\bmeta\b|open ?graph|\bog:?\b|\bseo\b|title and description/
  },
  {
    id: 'markdown',
    phrase: 'get markdown',
    rule: /markdown|\bmd\b|clean text|readable|article text|page content|content of|in markdown|lyrics|transcript|subtitles|captions/
  },
  {
    id: 'search',
    phrase: 'search the web',
    rule: /\bsearch\b|google maps|google (images|news|patents|places|scholar|shopping|videos)(?=\s+(for|of|about)\b|\s*$)|google|serp|results for|look up|find .{0,200} (about|on)/,
    opens: /^(please )?(search|google|look up)\b/,
    takes: 'query'
  },
  {
    id: 'embed',
    phrase: 'build embed',
    rule: /\bembed\b|embeddable|\biframe\b|oembed/
  },
  {
    id: 'preview',
    phrase: 'generate link preview',
    rule: /preview|unfurl|link ?card|rich card/
  }
]
