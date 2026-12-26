import { expectError, expectType } from 'tsd'
import microlinkFn from '@microlink/function'

/** response shape */

{
  const fn = microlinkFn(({ page }) => page.title())
  const data = await fn('https://microlink.io', { meta: false })
  console.log(data.value)
  console.log(data.isFulfilled)
  console.log(data.profiling)
  console.log(data.logging)

  /** memory is a breakdown, not a single number */
  expectType<number | undefined>(data.profiling.memory?.total)
  expectType<number | undefined>(data.profiling.memory?.used)
  expectType<number | undefined>(data.profiling.memory?.heap)
  expectType<number | undefined>(data.profiling.memory?.external)
}

/** discriminated union */

{
  const fn = microlinkFn(({ page }) => page.title())
  const data = await fn('https://microlink.io')
  if (data.isFulfilled) {
    const value: any = data.value
    console.log(value)
  } else {
    const name: string = data.value.name
    const message: string = data.value.message
    console.log(name, message)
  }
}

/** definition */

microlinkFn(() => document.getElementsByTagName('*').length)
microlinkFn(({ page }) => page.title())
microlinkFn(() => 420)
microlinkFn(({ response }) => response.ok())
microlinkFn(({ headers }) => headers['user-agent'])
microlinkFn(({ url }) => url)
microlinkFn(({ name }) => `Greetings, ${name}`)
microlinkFn(({ network }) => network.enabled, {
  meta: false,
  network: { enabled: true }
})
microlinkFn(({ network }) => network.enabled)('https://microlink.io', {
  network: { enabled: true }
})
expectError(microlinkFn(() => 1)('https://microlink.io', { meta: 'no' }))

{
  const queued = await microlinkFn(() => 1)('https://example.com', {
    detach: { webhook: 'https://example.com/microlink' }
  })
  expectType<microlinkFn.FunctionResponse | undefined>(queued)
}

{
  const webhook = 'https://example.com/microlink'
  const queuing = microlinkFn(() => 1, { detach: { webhook } })
  expectType<microlinkFn.FunctionResponse | undefined>(
    await queuing('https://example.com')
  )
  expectType<microlinkFn.FunctionResponse>(
    await microlinkFn(() => 1, { detach: true })('https://example.com')
  )
  expectType<microlinkFn.FunctionResponse | undefined>(
    await microlinkFn(() => 1, { detach: { webhook } } as const)('https://example.com')
  )
  expectType<microlinkFn.FunctionResponse>(
    await queuing('https://example.com', { detach: false })
  )
  const runOptions: Parameters<typeof queuing>[1] = {}
  expectType<microlinkFn.FunctionResponse | undefined>(
    await microlinkFn(() => 1)('https://example.com', runOptions)
  )
  expectType<microlinkFn.FunctionResponse>(
    await microlinkFn(() => 1)('https://example.com', { detach: false })
  )
}

/** the runner takes no per-call got options: they go to microlink(fn, mqlOpts, gotOpts) */

expectError(microlinkFn(() => 1)('https://example.com', {}, { timeout: 1000 }))
