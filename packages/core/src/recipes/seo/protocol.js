'use strict'

const AUDIT_TOOL = 'seoaudit'

const AUDIT_ARGS = {
  sitemaps: 'seoSitemaps',
  skip: 'seoSkip',
  limit: 'seoLimit',
  links: 'seoLinks'
}

const LINKS_SOURCE = 'links'
const START_SOURCE = 'start'
const REDIRECT_LOOP = 'redirect loop'

const NOINDEX_ANSWERS = ['yes', 'no', 'unclear']

module.exports = {
  AUDIT_TOOL,
  AUDIT_ARGS,
  LINKS_SOURCE,
  START_SOURCE,
  REDIRECT_LOOP,
  NOINDEX_ANSWERS
}
