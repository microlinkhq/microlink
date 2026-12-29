'use strict'

const nestWebhook = ({ 'detach.webhook': webhook, ...options }) =>
  webhook === undefined ? options : { ...options, detach: { webhook } }

module.exports = nestWebhook
