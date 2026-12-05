import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { actionRunEvidenceDigest } from '@origin/evidence/action-run-evidence'
import { verifyArtifact } from './detect.mjs'
import { makeExample } from './examples.mjs'
import { changedLine, editOneDecision, laterCheckTime } from './inspect.mjs'

// Release 8, M2: the one-click inspector on /verify. Every value it shows comes from these
// functions and from verifyArtifact at click time; nothing here is a stored verdict or digest.
type Row = { id: string; decision: string; expected: string }
type Record_ = Record<string, unknown> & {
  evidence_digest: string
  completeness: { freshness: { observed_at: string; max_age_ms: number } }
  evaluation: { decisions: Row[] }
}

const ISSUED = '2026-11-20T00:00:00.000Z'
const NOW = '2026-11-20T00:01:00.000Z'
const DAY = 24 * 60 * 60 * 1000
const make = async (issuedAt = ISSUED) => (await makeExample('action-run', { issuedAt })) as Record_
const line = (report: Awaited<ReturnType<typeof verifyArtifact>>, label: string) => report.lines.find((l) => l.label === label)

describe('the intact record', () => {
  it('rates untrusted, with the stated digest equal to the recomputed one', async () => {
    const record = await make()
    const report = await verifyArtifact(record, { now: NOW })
    expect(report.verdict).toBe('UNTRUSTED')
    expect(report.failed).toBeNull()
    expect(report.digest).toEqual({ stated: record.evidence_digest, recomputed: actionRunEvidenceDigest(record) })
    expect(report.digest!.stated).toBe(report.digest!.recomputed)
    expect(report.digest!.stated).toMatch(/^[0-9a-f]{64}$/)
  })

  // The report types `digest.stated` as a string. That holds because a record whose
  // evidence_digest is not a string is not read as Action/Run Evidence at all.
  it('gives no digest for a record whose stated digest is not a string: it is not read as this format', async () => {
    const record = await make()
    for (const stated of [{ sha256: 'x' }, 7, null, undefined, ['a']]) {
      const report = await verifyArtifact({ ...record, evidence_digest: stated }, { now: NOW })
      expect(report.kind, JSON.stringify(stated)).toBe('unknown')
      expect(report.digest).toBeUndefined()
    }
  })

  it('has a digest that follows the issue time, so no single value can be stored', async () => {
    const [a, b] = [await make(), await make('2026-11-21T00:00:00.000Z')]
    expect(a.evidence_digest).not.toBe(b.evidence_digest)
  })
})

describe('editOneDecision', () => {
  it('sets the first decision that differs from the oracle to the oracle answer, and nothing else', async () => {
    const record = await make()
    const before = JSON.stringify(record)
    const { value, edit } = editOneDecision(record)
    expect(JSON.stringify(record)).toBe(before) // the input is not mutated
    const index = record.evaluation.decisions.findIndex((row) => row.decision !== row.expected)
    const row = record.evaluation.decisions[index]
    expect(index).toBeGreaterThanOrEqual(0)
    expect(edit).toEqual({ index, path: `evaluation.decisions[${index}].decision`, id: row.id, from: row.decision, to: row.expected })
    const restored = structuredClone(value) as Record_
    restored.evaluation.decisions[index].decision = row.decision
    expect(restored).toEqual(record)
    expect((value as Record_).evaluation.decisions[index].decision).toBe(row.expected)
  })

  it('makes a record whose stated digest no longer recomputes: void, first failed check digest', async () => {
    const record = await make()
    const { value } = editOneDecision(record)
    const report = await verifyArtifact(value, { now: NOW })
    expect(report.verdict).toBe('VOID')
    expect(report.failed?.check).toBe('digest')
    expect(report.failed?.text).toBe(line(report, 'digest')!.text)
    expect(report.digest!.stated).toBe(record.evidence_digest)
    expect(report.digest!.recomputed).toBe(actionRunEvidenceDigest(value as Record_))
    expect(report.digest!.recomputed).not.toBe(report.digest!.stated)
  })

  it('throws on a record with no decision to edit', () => {
    expect(() => editOneDecision({ evaluation: { decisions: [{ id: 'x', decision: 'allow', expected: 'allow' }] } })).toThrow(/no stated decision/)
    expect(() => editOneDecision({})).toThrow(/no stated decision/)
  })
})

describe('the same record checked at a later stated time', () => {
  it('is one day past the end of its window', async () => {
    const record = await make()
    const { observed_at, max_age_ms } = record.completeness.freshness
    expect(laterCheckTime(record)).toBe(new Date(Date.parse(observed_at) + max_age_ms + DAY).toISOString())
  })

  it('is void for freshness only, and every line names the stated time, not the device clock', async () => {
    const record = await make()
    const later = laterCheckTime(record)
    const clockName = `the stated check time ${later}`
    const report = await verifyArtifact(record, { now: later, clockName })
    expect(report.verdict).toBe('VOID')
    expect(report.failed?.check).toBe('freshness')
    expect(report.digest!.stated).toBe(report.digest!.recomputed)
    expect(line(report, 'digest')!.tone).toBe('ok')
    expect(line(report, 'signature')!.tone).toBe('ok')
    const freshness = line(report, 'freshness')!
    expect(freshness.tone).toBe('bad')
    expect(freshness.text).toContain(clockName)
    expect(report.failed?.text).toBe(freshness.text)
    expect(report.scope).toContain(clockName)
    for (const text of [report.headline, report.scope, ...report.lines.map((l) => l.text)]) expect(text).not.toContain("this device's clock")
  })

  it('names the stated time on a passing and on a future-dated check too', async () => {
    const record = await make()
    const clockName = 'the stated check time T'
    const fresh = await verifyArtifact(record, { now: NOW, clockName })
    expect(line(fresh, 'freshness')!.text).toBe(`made ${ISSUED}; the 30-day window ends 2026-12-20T00:00:00.000Z; checked against ${clockName}`)
    const early = await verifyArtifact(record, { now: '2026-11-19T00:00:00.000Z', clockName })
    expect(line(early, 'freshness')!.text).toBe(`dated ${ISSUED}, later than ${clockName}; a record dated in the future is not fresh`)
    expect(early.headline).toBe(`Action/Run Evidence is void: it is dated ${ISSUED}, later than ${clockName}. The digest and signature still check.`)
  })
})

describe('the default clock name', () => {
  // The three strings /verify printed before the clock could be named; they must not change.
  it("still reads this device's clock", async () => {
    const record = await make()
    const fresh = await verifyArtifact(record, { now: NOW })
    expect(line(fresh, 'freshness')!.text).toBe(`made ${ISSUED}; the 30-day window ends 2026-12-20T00:00:00.000Z; checked against this device's clock`)
    const stale = await verifyArtifact(record, { now: laterCheckTime(record) })
    expect(line(stale, 'freshness')!.text).toBe("the 30-day window ended 2026-12-20T00:00:00.000Z by this device's clock")
    const early = await verifyArtifact(record, { now: '2026-11-19T00:00:00.000Z' })
    expect(line(early, 'freshness')!.text).toBe(`dated ${ISSUED}, later than this device's clock; a record dated in the future is not fresh`)
    expect(early.headline).toBe(`Action/Run Evidence is void: it is dated ${ISSUED}, later than this device's clock. The digest and signature still check.`)
  })
})

describe('the verdict words', () => {
  it('are never VALID for a record made here, in any of the three states', async () => {
    const record = await make()
    const later = laterCheckTime(record)
    const verdicts = [
      (await verifyArtifact(record, { now: NOW })).verdict,
      (await verifyArtifact(editOneDecision(record).value, { now: NOW })).verdict,
      (await verifyArtifact(record, { now: later, clockName: `the stated check time ${later}` })).verdict,
    ]
    expect(verdicts).toEqual(['UNTRUSTED', 'VOID', 'VOID'])
  })

  // In any letter case: a lower-case word in a pill styled to upper case would read as a verdict too.
  it('are not written in the inspector source, in any letter case: they can only come from the report', () => {
    for (const file of ['./TamperInspector.tsx', './inspect.mjs']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(source, file).not.toMatch(/\b(valid|void|untrusted)\b/i)
      expect(source, file).not.toMatch(/[0-9a-f]{64}/)
    }
  })
})

describe('changedLine', () => {
  it('returns the one line that differs, with its number and both texts', async () => {
    const record = await make()
    const { value, edit } = editOneDecision(record)
    const [before, after] = [JSON.stringify(record, null, 2), JSON.stringify(value, null, 2)]
    const change = changedLine(before, after)!
    const [a, b] = [before.split('\n'), after.split('\n')]
    expect(a.map((text, i) => (text === b[i] ? 0 : i + 1)).filter(Boolean)).toEqual([change.number])
    expect(change.before).toBe(a[change.number - 1])
    expect(change.after).toBe(b[change.number - 1])
    expect(change.before.trim()).toBe(`"decision": "${edit.from}",`)
    expect(change.after.trim()).toBe(`"decision": "${edit.to}",`)
  })

  it('returns null unless exactly one line differs', () => {
    expect(changedLine('a\nb', 'a\nb')).toBeNull()
    expect(changedLine('a\nb', 'x\ny')).toBeNull()
    expect(changedLine('a\nb', 'a\nb\nc')).toBeNull()
    expect(changedLine('a\nb\nc', 'a\nx\nc')).toEqual({ number: 2, before: 'b', after: 'x' })
  })
})
