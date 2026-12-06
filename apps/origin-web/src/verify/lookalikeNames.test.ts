import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import publishedProof from '../../public/proof/tr-a002.json'
import publishedSummary from '../../public/proof/tr-a002-summary.json'
import { TR_A002_FINAL_DIGEST, verifyArtifact } from './detect.mjs'
import { LOOKALIKES, rechained } from '../../scripts/lib/lookalikeNames.mjs'

// Release 8, T2A.5: a re-chained copy of TR-A002 under a name that reads as TR-A002 is checked
// against the published digest, so it reads VOID; the report shows the name's code points.
const NOW = { now: '2026-12-01T00:00:00.000Z' }
const nameLine = (r: { lines: { label: string; text: string }[] }) => r.lines.find((l) => l.label === 'artifact name')

describe('look-alike artifact names on /verify', () => {
  it('has 22 look-alikes, none of them the exact ASCII name', () => {
    expect(LOOKALIKES).toHaveLength(22)
    expect(LOOKALIKES).not.toContain('TR-A002')
  })

  it('the fixture source is plain ASCII (every look-alike written as an escape)', () => {
    const src = readFileSync(new URL('../../scripts/lib/lookalikeNames.mjs', import.meta.url), 'utf8')
    expect(src.match(/[^ -~\n]/)).toBeNull()
  })

  it.each(LOOKALIKES)('%j reads VOID with the published-digest line failing', async (name) => {
    const r = await verifyArtifact(rechained(publishedProof, name), NOW)
    expect(r.verdict).toBe('VOID')
    expect(r.lines.find((l: { label: string }) => l.label === 'published digest')?.tone).toBe('bad')
    expect(nameLine(r)?.text).toMatch(/^checked code points: U\+/)
  })

  it('exact TR-A002, edited and re-chained, reads VOID', async () => {
    const r = await verifyArtifact(rechained(publishedProof, 'TR-A002'), NOW)
    expect(r.verdict).toBe('VOID')
  })

  it('TR-A003 reads VALID as an unsigned trace and shows its code points', async () => {
    const r = await verifyArtifact(rechained(publishedProof, 'TR-A003'), NOW)
    expect(r.verdict).toBe('VALID')
    expect(r.formatScope).toMatch(/^unsigned format/)
    expect(nameLine(r)?.text).toBe('checked code points: U+0054 U+0052 U+002D U+0041 U+0030 U+0030 U+0033')
  })

  it('a non-ASCII name that is not a look-alike is checked as TR-A002 too (the known cost)', async () => {
    const r = await verifyArtifact(rechained(publishedProof, 'Épisode 1'), NOW)
    expect(r.verdict).toBe('VOID')
  })

  it('lists at most 40 code points', async () => {
    const r = await verifyArtifact(rechained(publishedProof, 'x'.repeat(45)), NOW)
    expect(nameLine(r)?.text).toBe(`checked code points: ${Array(40).fill('U+0078').join(' ')} …`)
  })

  it('the published file still reads VALID, with its code points', async () => {
    const r = await verifyArtifact(structuredClone(publishedProof), NOW)
    expect(r.verdict).toBe('VALID')
    expect(nameLine(r)?.text).toBe('checked code points: U+0054 U+0052 U+002D U+0041 U+0030 U+0030 U+0032')
  })
})

// Release 8, T2A.6: the page's copy of the published digest and the CLI's source (the dated
// summary beside the trace) must agree; changing either alone fails here.
describe('published TR-A002 digest', () => {
  it('detect.mjs and public/proof/tr-a002-summary.json hold the same final_digest', () => {
    expect(TR_A002_FINAL_DIGEST).toBe(publishedSummary.final_digest)
    expect(TR_A002_FINAL_DIGEST).toMatch(/^[0-9a-f]{64}$/)
  })
})
