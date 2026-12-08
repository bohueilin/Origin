import { expect, it } from 'vitest'

// zod keeps the config object it finds at load time, so the flag must land on that object, not a copy.
it('sets jitless on the config object zod already holds', async () => {
  const held: { jitless?: boolean } = {}
  ;(globalThis as { __zod_globalConfig?: object }).__zod_globalConfig = held
  await import('./zodJitless')
  expect((globalThis as { __zod_globalConfig?: object }).__zod_globalConfig).toBe(held)
  expect(held.jitless).toBe(true)
})
