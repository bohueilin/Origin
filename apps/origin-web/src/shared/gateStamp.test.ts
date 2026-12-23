import { describe, expect, it } from 'vitest'
import { releaseStamp, stampDate, suiteCount } from './gateStamp'

const pass = { result: 'PASS' }
const fail = { result: 'FAIL' }

// "passed" appears only where releaseStamp's passed flag is true: one test for both.
describe('gate stamp', () => {
  it('says passed when every suite passed and the summary is all green', () => {
    expect(releaseStamp('abc1234', '2026-11-28', [pass, pass], true)).toMatchObject({ passed: true })
    expect(suiteCount([pass, pass], true)).toBe('2 of 2 suites passed')
  })

  it('does not say passed when the summary is not all green, even if every suite reads PASS', () => {
    const stamp = releaseStamp('abc1234', '2026-11-28', [pass, pass], false)
    expect(stamp.passed).toBe(false)
    expect(stamp.html).not.toContain('passed')
    expect(suiteCount([pass, pass], false)).not.toContain('passed')
  })

  it('does not say passed with no suites', () => {
    const stamp = releaseStamp('abc1234', '2026-11-28', [], true)
    expect(stamp.passed).toBe(false)
    expect(stamp.html).not.toContain('passed')
    expect(suiteCount([], true)).not.toContain('passed')
  })

  it('gives the counts when a suite failed', () => {
    expect(suiteCount([pass, fail], true)).toBe('1 of 2 suites succeeded; 1 did not')
  })
})

// The home stamp writes the date into innerHTML, so only a plain YYYY-MM-DD gets through.
describe('stampDate', () => {
  it('keeps the date part of a well-formed timestamp', () => {
    expect(stampDate('2026-11-20T00:00:00Z')).toBe('2026-11-20')
  })
  it('gives no date for markup, an empty value or a malformed date', () => {
    // V8's Date.parse accepts "<p>2026-11-20", so that guard alone let markup through.
    expect(Number.isFinite(Date.parse('<p>2026-11-20'))).toBe(true)
    for (const raw of ['<p>2026-11-20', '', '2026-1-2', undefined]) expect(stampDate(raw)).toBe('')
  })
})
