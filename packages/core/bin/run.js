'use strict'

const { createPrint, writeLine, tracePayload } = require('./print')
const { parseHeaders, takeHttpHeaders } = require('./headers')
const progressLines = require('./progress-lines')
const spinner = require('./spinner')
const parseArgv = require('./argv')
const helpText = require('./help')
const { asUrl } = require('./url')
const docs = require('./docs')
const setup = require('./setup')
const create = require('../src')
const nestWebhook = require('../src/nest-webhook')

const QUEUED_STATUS = 202

const run = async (argvInput, host) => {
  const { stdout, stderr } = host
  const env = host.env ?? {}
  const finish = (code = 0) => host.exit(code)
  const { printJson, printFooter, printFail } = createPrint(host)
  let aborted = false

  const shouldSpin = () =>
    !env.NO_COLOR && env.FORCE_COLOR !== '0' && Boolean(host.hasColors)

  const showHelp = command => {
    writeLine(stdout, helpText(command).trimEnd())
    return finish(0)
  }

  let {
    _: [command, target],
    header,
    help,
    data,
    file,
    'api-key': apiKeyFlag,
    apiKey: apiKeyCamel,
    endpoint: endpointFlag,
    trace,
    'trace-full': traceFull,
    html: htmlFlag,
    markdown: markdownFlag,
    ...flags
  } = parseArgv(argvInput)

  const isTrace = trace || traceFull

  if (!command || command === 'help') return showHelp(target)

  if (command === 'buy' || command === 'login' || command === 'logout') {
    if (help) return showHelp(command)
    if (command === 'logout') {
      writeLine(
        stderr,
        host.clearConfig() ? 'Logged out.' : 'Already logged out.'
      )
      return finish(0)
    }
    try {
      if (command === 'buy') {
        await host.buy({ plan: flags.plan })
      } else {
        await host.login()
      }
      return finish(0)
    } catch (error) {
      writeLine(stderr, error.message)
      return finish(error.code === 'ABORT' ? 130 : 1)
    }
  }

  if (command === 'setup') {
    if (help) return showHelp(command)
    if (target) {
      writeLine(
        stderr,
        '`setup` does not take arguments. Run `microlink setup`.'
      )
      return finish(1)
    }
    try {
      await setup({
        stderr,
        env,
        home: host.home,
        fetch: host.fetch,
        which: host.which,
        exec: host.exec
      })
      return finish(0)
    } catch (error) {
      writeLine(stderr, error.message)
      return finish(1)
    }
  }

  const apiKey =
    apiKeyFlag || apiKeyCamel || host.readApiKey() || env.MICROLINK_API_KEY
  const endpoint = endpointFlag
  const client = create({
    ...(apiKey && { apiKey }),
    ...(endpoint && { endpoint })
  })

  if (typeof client[command] !== 'function') {
    const url = asUrl(command)
    if (!target && url) {
      target = url
      command = 'metadata'
    } else if (help) {
      return showHelp()
    } else {
      writeLine(
        stderr,
        `Unknown command \`${command}\`. Run \`microlink --help\` to see the available commands.`
      )
      return finish(1)
    }
  }

  if (help || !target) return showHelp(command)

  if (target === 'docs') {
    try {
      writeLine(
        stdout,
        (await docs.load(command, host.fetch ?? fetch)).trimEnd()
      )
      return finish(0)
    } catch (error) {
      writeLine(stderr, error.message)
      return finish(1)
    }
  }

  if (command !== 'search') target = asUrl(target) ?? target

  if (isTrace && (command === 'search' || command === 'function')) {
    writeLine(stderr, `\`--trace\` is not supported for \`${command}\`.`)
    return finish(1)
  }

  const options = nestWebhook(flags)
  const headers = { ...takeHttpHeaders(options), ...parseHeaders(header) }
  if (Object.keys(headers).length > 0) options.headers = headers

  let rules
  if (command === 'extract' || (command === 'crawl' && data !== undefined)) {
    try {
      rules = JSON.parse(data)
    } catch {
      printFail({ message: 'Invalid --data JSON' })
      return finish(1)
    }
  }

  if (command === 'function' && !file) {
    printFail({ message: 'Missing `--file` with the function source code' })
    return finish(1)
  }

  if (command === 'network' && !options.network) {
    printFail({ message: 'Missing `--network` with a URL pattern' })
    return finish(1)
  }

  const invoke = () => {
    if (command === 'extract') {
      return client.extract(target, rules, options)
    }
    if (command === 'crawl') {
      return client.crawl(target, { ...options, ...(rules && { data: rules }) })
    }
    if (command === 'function') {
      const code = host.readFile(file)
      return client.function(target, code, options)
    }
    if (command === 'network') {
      return client.network(target, options.network, options)
    }
    if (command === 'search') {
      return client.search(target, {
        ...options,
        ...(htmlFlag && { html: true }),
        ...(markdownFlag && { markdown: true })
      })
    }
    return client[command](target, options)
  }

  let answer
  const progress = () =>
    command === 'crawl' && answer?.total > 0
      ? `${answer.completed + answer.failed} of ${answer.total} pages`
      : ''

  const queuedPayload = () => {
    if (command !== 'crawl') return { status: 'pending' }
    const { total, completed, failed } = answer
    return { status: 'pending', data: { total, completed, failed } }
  }

  const createWaiting = () => {
    if (isTrace) return
    if (shouldSpin()) {
      return spinner({
        stderr,
        progress,
        onInterrupt: host.onInterrupt,
        onAbort () {
          aborted = true
          finish(130)
        }
      })
    }
    if (command === 'crawl') {
      return progressLines({ write: text => writeLine(stderr, text), progress })
    }
  }

  const waiting = createWaiting()
  waiting?.start()
  const started = Date.now()
  try {
    answer = invoke()
    const result = await answer
    if (aborted) return 130
    const duration = Date.now() - started
    waiting?.stop()
    const queued = client.last.response?.statusCode === QUEUED_STATUS
    if (isTrace) printJson(tracePayload({ ...client.last, full: traceFull }))
    else if (queued) printJson(queuedPayload())
    else if (typeof result === 'string') writeLine(stdout, result)
    else printJson({ status: 'success', data: result })
    if (!isTrace) {
      printFooter({ duration, response: client.last.response, queued })
    }
    return finish(0)
  } catch (error) {
    if (aborted) return 130
    waiting?.stop()
    printFail(error)
    return finish(1)
  }
}

module.exports = run
module.exports.run = run
module.exports.helpText = helpText
