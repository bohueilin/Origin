import { afterEach, describe, expect, it, vi } from 'vitest'
import { verifyArtifact } from './detect.mjs'
import { makeExample } from './examples.mjs'

// Release 8, M11 (W27): today's freshness behaviour at its six boundaries, with an injected clock.
// A browser record states a 30-day window from issued_at (= observed_at); the verifier allows a
// record dated up to 5 minutes after its clock (packages/evidence/action-run-evidence.mjs).
// These pin the behaviour as it is; changing any outcome is the owner's decision.

const CLOCK = Date.parse('2026-11-30T12:00:00.000Z')
const SECOND = 1000
const MINUTE = 60 * SECOND
const DAY = 24 * 60 * MINUTE

async function checkIssuedAt(issuedMs: number) {
  const record = await makeExample('action-run', { issuedAt: new Date(issuedMs).toISOString() })
  return verifyArtifact(record, { now: new Date(CLOCK).toISOString() })
}

describe('W27: freshness at its boundaries', () => {
  const fresh = [
    ['issued_at exactly 5 minutes after the clock', CLOCK + 5 * MINUTE],
    ['issued_at one second inside the 30-day window', CLOCK - 30 * DAY + SECOND],
    ['issued_at exactly at the end of the 30-day window', CLOCK - 30 * DAY],
  ] as const
  for (const [name, issued] of fresh) {
    it(`${name}: fresh, so UNTRUSTED with the freshness line passing`, async () => {
      const report = await checkIssuedAt(issued)
      expect(report.verdict).toBe('UNTRUSTED')
      expect(report.failed).toBeNull()
      expect(report.lines.find((l) => l.label === 'freshness')?.tone).toBe('ok')
    })
  }

  const future = [
    ['issued_at 5 minutes and 1 second after the clock', CLOCK + 5 * MINUTE + SECOND],
    ['issued_at in 2099', Date.parse('2099-01-01T00:00:00.000Z')],
  ] as const
  for (const [name, issued] of future) {
    it(`${name}: not fresh, VOID as dated in the future`, async () => {
      const report = await checkIssuedAt(issued)
      expect(report.verdict).toBe('VOID')
      expect(report.failed?.check).toBe('freshness')
      expect(report.headline).toContain('later than this device\'s clock')
    })
  }

  it('issued_at one second before the window could include the clock: VOID, the window has ended', async () => {
    const report = await checkIssuedAt(CLOCK - 30 * DAY - SECOND)
    expect(report.verdict).toBe('VOID')
    expect(report.failed?.check).toBe('freshness')
    expect(report.headline).toContain('30-day freshness window ended')
  })
})

// Release 8, O20: the tests above (and every fixture test) state their clock. This one uses the
// wall clock the way /verify does (new Date() at the moment of checking), with only Date faked.
describe('freshness against the wall clock', () => {
  afterEach(() => vi.useRealTimers())

  it('a record made now is fresh by the wall clock, and VOID once the clock is 31 days later', async () => {
    const record = await makeExample('action-run')
    const fresh = await verifyArtifact(record, { now: new Date().toISOString() })
    expect(fresh.verdict).toBe('UNTRUSTED')
    expect(fresh.lines.find((l) => l.label === 'freshness')?.tone).toBe('ok')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 31 * DAY)
    const stale = await verifyArtifact(record, { now: new Date().toISOString() })
    expect(stale.verdict).toBe('VOID')
    expect(stale.failed?.check).toBe('freshness')
  })
})
