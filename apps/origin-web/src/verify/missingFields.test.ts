import { describe, expect, it } from 'vitest'
import publishedProof from '../../public/proof/tr-a002.json'
import { verifyArtifact } from './detect.mjs'
import { makeExample } from './examples.mjs'

// Release 8, T2A.7: a deleted field is reported as missing, never printed as "undefined".
const NOW = { now: '2026-12-01T00:00:00.000Z' }
// Every string a visitor can read from a report, or the refusal message when it is refused.
async function rendered(value: unknown): Promise<string> {
  try {
    return JSON.stringify(await verifyArtifact(value, NOW))
  } catch (e) {
    return (e as Error).message
  }
}
const actionRun = async () => structuredClone(await makeExample('action-run', { issuedAt: '2026-11-30T12:00:00.000Z' })) as Record<string, unknown>

describe('a missing field reads as missing', () => {
  it('TR-A002 without event_count', async () => {
    const trace = structuredClone(publishedProof) as Record<string, unknown>
    delete trace.event_count
    const r = await verifyArtifact(trace, NOW)
    expect(r.lines.find((l) => l.label === 'event count')?.text).toBe('event_count is missing; the trace has 12 events')
    expect(r.headline).toContain('event_count is missing; the trace has 12 events')
    expect(JSON.stringify(r)).not.toContain('undefined')
  })

  it('an Action/Run record without completeness.freshness.status', async () => {
    const record = await actionRun()
    delete ((record.completeness as Record<string, Record<string, unknown>>).freshness).status
    const text = await rendered(record)
    expect(text).toContain("freshness.status is missing; the record's window evaluates fresh")
    expect(text).not.toContain('undefined')
  })

  // A gate for future fields: delete each top-level and completeness.* field in turn.
  it('no deleted top-level or completeness field renders "undefined" or "null ("', async () => {
    const base = await actionRun()
    const paths: string[][] = [
      ...Object.keys(base).map((k) => [k]),
      ...Object.keys(base.completeness as object).map((k) => ['completeness', k]),
    ]
    expect(paths.length).toBeGreaterThan(10)
    for (const path of paths) {
      const record = structuredClone(base)
      const parent = path.length === 1 ? record : (record[path[0]] as Record<string, unknown>)
      delete parent[path[path.length - 1]]
      const text = await rendered(record)
      expect(text, path.join('.')).not.toContain('undefined')
      expect(text, path.join('.')).not.toContain('null (')
    }
  })
})
