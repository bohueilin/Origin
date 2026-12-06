import { describe, expect, it } from 'vitest'
import publishedProof from '../../public/proof/tr-a002.json'
import { tamperArtifact, verifyArtifact, detectArtifact, type ReportLine } from './detect.mjs'
import { exampleKinds, makeExample } from './examples.mjs'
import { GROUP_TITLES, groupReport } from './reportGroups.mjs'

// Release 8, T2A.8: /verify shows failed lines first and folds the rest into "Checked" and
// "Not checked, and notes". The grouping keeps the report's order and drops no line.
const NOW = { now: '2026-12-01T00:00:00.000Z' }
type Line = ReportLine

async function reports() {
  const out: { name: string; lines: Line[] }[] = []
  for (const kind of exampleKinds) {
    const value = await makeExample(kind, { issuedAt: '2026-11-30T12:00:00.000Z' })
    out.push({ name: kind, lines: (await verifyArtifact(value, NOW)).lines })
    const t = tamperArtifact(detectArtifact(value), value)
    out.push({ name: `${kind} tampered`, lines: (await verifyArtifact(t.value, NOW)).lines })
  }
  out.push({ name: 'TR-A002', lines: (await verifyArtifact(structuredClone(publishedProof), NOW)).lines })
  return out
}

describe('groupReport', () => {
  it('splits by tone in report order and keeps every line', async () => {
    for (const { name, lines } of await reports()) {
      const g = groupReport({ lines })
      expect(g.open.every((l: Line) => l.tone === 'bad'), name).toBe(true)
      expect(g.checked.every((l: Line) => l.tone === 'ok'), name).toBe(true)
      expect(g.notes.every((l: Line) => l.tone !== 'ok' && l.tone !== 'bad'), name).toBe(true)
      expect([...g.open, ...g.checked, ...g.notes].length, name).toBe(lines.length)
      for (const group of [g.open, g.checked, g.notes]) {
        const at = group.map((l: Line) => lines.indexOf(l))
        expect(at, name).toEqual([...at].sort((a, b) => a - b))
      }
    }
  })

  it('puts the first failed check first (a tampered record)', async () => {
    const value = await makeExample('trace')
    const { lines } = await verifyArtifact(tamperArtifact('trace', value).value, NOW)
    expect(groupReport({ lines }).open[0]).toBe(lines.find((l: Line) => l.tone === 'bad'))
  })

  it('never puts a note or a not-checked line under Checked (W20)', async () => {
    for (const { name, lines } of await reports()) {
      for (const l of groupReport({ lines }).checked) expect(l.text, name).not.toMatch(/not checked|not covered|unchecked/i)
    }
  })

  it('does not reorder the report itself', async () => {
    const value = await makeExample('trace')
    const report = await verifyArtifact(value, NOW)
    const before = [...report.lines]
    groupReport(report)
    expect(report.lines).toEqual(before)
  })

  it('names the two folded groups', () => {
    expect(GROUP_TITLES).toEqual({ checked: 'Checked', notes: 'Not checked, and notes' })
  })
})
