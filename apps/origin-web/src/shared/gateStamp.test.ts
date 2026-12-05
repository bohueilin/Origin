import { describe, expect, it } from 'vitest'
import { releaseStamp, suiteCount } from './gateStamp'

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
