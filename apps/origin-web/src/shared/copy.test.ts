import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './copy'
import { recheckCommand, recordText } from './recheck'

afterEach(() => vi.unstubAllGlobals())

describe('copyText (T2B2.4)', () => {
  it('returns copied only when the clipboard write resolves', async () => {
    const writes: string[] = []
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { writes.push(t) } } })
    expect(await copyText('abc')).toBe('copied')
    expect(writes).toEqual(['abc'])
  })

  it.each([
    ['a missing Clipboard API', {}],
    ['a missing navigator.clipboard.writeText', { clipboard: {} }],
    ['a synchronous throw', { clipboard: { writeText: () => { throw new Error('blocked') } } }],
    ['a rejected write', { clipboard: { writeText: () => Promise.reject(new Error('denied')) } }],
  ])('returns failed on %s', async (_, nav) => {
    vi.stubGlobal('navigator', nav)
    expect(await copyText('abc')).toBe('failed')
  })
})

describe('recheckCommand (T2B2.5)', () => {
  it('checks out the stamped commit when the build has one', () => {
    expect(recheckCommand('0d2139b')).toBe(
      'git clone https://github.com/bohueilin/Origin.git origin && cd origin && git checkout 0d2139b\n'
      + 'node apps/origin-web/scripts/verify-record.mjs record.json')
  })

  it('leaves the checkout step out when the build has no stamped commit', () => {
    const block = recheckCommand(null)
    expect(block).toBe('git clone https://github.com/bohueilin/Origin.git origin && cd origin\nnode apps/origin-web/scripts/verify-record.mjs record.json')
    expect(block).not.toContain('checkout')
  })

  it('copies the record as the download writes it', () => {
    expect(recordText({ b: 1, a: [true] })).toBe('{\n  "b": 1,\n  "a": [\n    true\n  ]\n}')
  })
})
