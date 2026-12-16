import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import publishedProof from '../../public/proof/tr-a002.json'
import publishedSummary from '../../public/proof/tr-a002-summary.json'
import { TR_A002_FINAL_DIGEST, classifyTraceName, verifyArtifact } from './detect.mjs'
import { makeExample } from './examples.mjs'
import { LOOKALIKE_TABLE, SOURCE } from './traceNameTable.mjs'
import { LOOKALIKES, rechained } from '../../scripts/lib/lookalikeNames.mjs'

// Release 8, trace-name classes: a trace's artifact name is unsupported, reserved, a look-alike or ordinary, in
// that order. Every check states its verification time; a trace has no freshness window, so the
// time changes nothing, and wall-clock freshness is tested in freshnessBoundaries.test.ts.
const NOW = { now: '2026-12-01T00:00:00.000Z' }
type Report = Awaited<ReturnType<typeof verifyArtifact>>
const nameLine = (r: Report) => r.lines.find((l) => l.label === 'artifact name')
const badLines = (r: Report) => r.lines.filter((l) => l.tone === 'bad')
// The published trace with only its name changed: chain intact, published digest.
const renamed = (name: unknown) => ({ ...structuredClone(publishedProof), artifact: name })

// The 9 of the 22 that need the table (letters from other scripts, the letter O for zero); the
// other 13 fold to TR-A002 (case, compatibility forms, dashes, invisible characters).
const NEED_THE_TABLE = new Set([0, 1, 2, 3, 11, 15, 16, 19, 20])
const MIXED: [string, string][] = [
  ['ＴR-‍А002', 'lookalike'], // fullwidth T, a joiner, Cyrillic A
  ['tʀ-аoo2', 'lookalike'], // small capital R, Cyrillic a, two letters O
  [' tr−a​002️', 'reserved'], // a leading space, the minus sign, an invisible space, a variation selector
]

describe('the 22 committed look-alike names', () => {
  it('has 22 look-alikes, none of them the exact ASCII name', () => {
    expect(LOOKALIKES).toHaveLength(22)
    expect(LOOKALIKES).not.toContain('TR-A002')
  })

  it('the fixture source is plain ASCII (every look-alike written as an escape)', () => {
    const src = readFileSync(new URL('../../scripts/lib/lookalikeNames.mjs', import.meta.url), 'utf8')
    expect(src.match(/[^ -~\n]/)).toBeNull()
  })

  it.each(LOOKALIKES.map((name, i) => [name, NEED_THE_TABLE.has(i) ? 'lookalike' : 'reserved']))('%j is %s', (name, cls) => {
    expect(classifyTraceName(name)).toEqual({ class: cls })
  })

  // Only the name differs from the published file, so the name is the one failing check.
  it.each(LOOKALIKES)('%j on the published chain and digest reads VOID on the artifact line alone', async (name) => {
    const r = await verifyArtifact(renamed(name), NOW)
    expect(r.verdict).toBe('VOID')
    expect(badLines(r)).toEqual([{ tone: 'bad', label: 'artifact', text: 'artifact is not TR-A002, but final_digest is the published TR-A002 digest' }])
    expect(nameLine(r)?.text).toMatch(/^checked code points: U\+/)
  })

  // A re-chained copy has another digest, so only the name routes it to the TR-A002 checks: the
  // same copy named TR-A003 reads VALID (below), and this one fails first on the artifact line.
  it.each(LOOKALIKES)('%j on a re-chained copy reads VOID, failing first on the artifact line', async (name) => {
    const r = await verifyArtifact(rechained(publishedProof, name), NOW)
    expect(r.verdict).toBe('VOID')
    expect(badLines(r)[0]).toEqual({ tone: 'bad', label: 'artifact', text: 'artifact is not TR-A002' })
  })
})

describe('mixed obfuscations', () => {
  // On a re-chained copy only the name can route the trace to the TR-A002 checks.
  it.each(MIXED)('%j is %s and reads VOID, failing first on the artifact line', async (name, cls) => {
    expect(classifyTraceName(name)).toEqual({ class: cls })
    const r = await verifyArtifact(rechained(publishedProof, name), NOW)
    expect(r.verdict).toBe('VOID')
    expect(badLines(r)[0]).toEqual({ tone: 'bad', label: 'artifact', text: 'artifact is not TR-A002' })
  })
})

// Unicode lists these as confusable with a small o or a, not with the capital; case is ignored.
describe('glyphs that imitate a small letter', () => {
  it.each([
    ['TR-A\u0D66\u0D662', 'Malayalam digit zero'],
    ['TR-A\u096602', 'Devanagari digit zero'],
    ['tr-\u0251002', 'Latin small letter alpha'],
    ['TR-A\u1D0F\u1D0F2', 'Latin letter small capital O'],
  ])('%j (%s) is a look-alike and reads VOID on a re-chained copy', async (name) => {
    expect(classifyTraceName(name)).toEqual({ class: 'lookalike' })
    const r = await verifyArtifact(rechained(publishedProof, name), NOW)
    expect(r.verdict).toBe('VOID')
    expect(badLines(r)[0]).toEqual({ tone: 'bad', label: 'artifact', text: 'artifact is not TR-A002' })
  })
})

describe('exact TR-A002 and TR-A003', () => {
  it('the published file is reserved and reads VALID, with its code points', async () => {
    expect(classifyTraceName('TR-A002')).toEqual({ class: 'reserved' })
    const r = await verifyArtifact(structuredClone(publishedProof), NOW)
    expect(r.verdict).toBe('VALID')
    expect(nameLine(r)?.text).toBe('checked code points: U+0054 U+0052 U+002D U+0041 U+0030 U+0030 U+0032')
  })

  it('exact TR-A002, edited and re-chained, reads VOID on the published digest, not the name', async () => {
    const r = await verifyArtifact(rechained(publishedProof, 'TR-A002'), NOW)
    expect(r.verdict).toBe('VOID')
    expect(badLines(r).map((l) => l.label)).toEqual(['published digest'])
  })

  it('TR-A003 is ordinary and reads VALID as an unsigned trace with its code points', async () => {
    expect(classifyTraceName('TR-A003')).toEqual({ class: 'ordinary' })
    const r = await verifyArtifact(rechained(publishedProof, 'TR-A003'), NOW)
    expect(r.verdict).toBe('VALID')
    expect(r.formatScope).toMatch(/^unsigned format/)
    expect(nameLine(r)?.text).toBe('checked code points: U+0054 U+0052 U+002D U+0041 U+0030 U+0030 U+0033')
  })
})

describe('ordinary names in other scripts', () => {
  it.each([
    ['Épisode 1', 'U+00C9 U+0070 U+0069 U+0073 U+006F U+0064 U+0065 U+0020 U+0031'],
    ['轨迹 1', 'U+8F68 U+8FF9 U+0020 U+0031'],
  ])('%j is ordinary and reads VALID on an intact chain, shown with its code points', async (name, points) => {
    expect(classifyTraceName(name)).toEqual({ class: 'ordinary' })
    const r = await verifyArtifact(rechained(publishedProof, name), NOW)
    expect(r.verdict).toBe('VALID')
    expect(nameLine(r)?.text).toBe(`checked code points: ${points}`)
  })

  it('lists at most 40 code points', async () => {
    const r = await verifyArtifact(rechained(publishedProof, 'x'.repeat(45)), NOW)
    expect(nameLine(r)?.text).toBe(`checked code points: ${Array(40).fill('U+0078').join(' ')} …`)
  })
})

describe('unsupported names', () => {
  it.each([
    ['TR-A002\n', 'the artifact name contains a control character (U+000A)'],
    ['Episode\t1', 'the artifact name contains a control character (U+0009)'],
    ['', 'the artifact name is empty'],
    ['   ', 'the artifact name is only white space'],
    ['​️', 'the artifact name is only invisible characters'],
    [42, 'the artifact name is not text'],
    [null, 'the artifact name is not text'],
    [{ name: 'TR-A002' }, 'the artifact name is not text'],
    ['TR-A00\uD800', 'the artifact name is not text'],
  ])('%j reads VOID with the reason on its own line', async (name, reason) => {
    expect(classifyTraceName(name)).toEqual({ class: 'unsupported', reason })
    // A re-chained copy is otherwise a valid ordinary trace (TR-A003 above reads VALID).
    const r = await verifyArtifact({ ...rechained(publishedProof, 'TR-A003'), artifact: name }, NOW)
    expect(r.verdict).toBe('VOID')
    expect(badLines(r)).toEqual([{ tone: 'bad', label: 'artifact', text: reason }])
    expect(r.headline).toBe(`This trace is void: ${reason}. The hash chain itself verifies.`)
  })

  it('a control character is caught before normalization would remove it', () => {
    // NFKC keeps U+0085, and trim() would remove a trailing line break; neither decides the class.
    expect(classifyTraceName('TR-A002\u0085').class).toBe('unsupported')
    expect(classifyTraceName(' TR-A002\r\n').class).toBe('unsupported')
  })

  it('an unsupported name with the published digest still fails on its own reason', async () => {
    const r = await verifyArtifact(renamed('TR-A002\n'), NOW)
    expect(badLines(r)).toEqual([{ tone: 'bad', label: 'artifact', text: 'the artifact name contains a control character (U+000A)' }])
  })
})

describe('a trace with no name', () => {
  it('is absent, not unsupported, and the /verify trace example still reads VALID', async () => {
    expect(classifyTraceName(undefined)).toEqual({ class: 'absent' })
    const example = await makeExample('trace')
    expect('artifact' in (example as object)).toBe(false)
    const r = await verifyArtifact(example, NOW)
    expect(r.verdict).toBe('VALID')
    expect(nameLine(r)).toBeUndefined()
  })
})

describe('the confusables table', () => {
  it('names its pinned Unicode source', () => {
    expect(SOURCE).toEqual({
      url: 'https://www.unicode.org/Public/17.0.0/security/confusables.txt',
      version: '17.0.0',
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
  })

  it('maps only to the seven characters of TR-A002 and holds every letter the 9 table names use', () => {
    // Unicode lists the digit zero as confusable with the letter O, so 0 and O both read as O.
    expect(new Set(LOOKALIKE_TABLE.values())).toEqual(new Set(['T', 'R', 'A', '2', 'O', '-']))
    expect(LOOKALIKE_TABLE.get(0x30)).toBe('O')
    expect([0x0d66, 0x0966, 0x1d0f].map((cp) => LOOKALIKE_TABLE.get(cp))).toEqual(['O', 'O', 'O'])
    expect(LOOKALIKE_TABLE.get(0x0251)).toBe('A')
    for (const cp of [0x0422, 0x03a4, 0x0410, 0x0391, 0x041e]) expect(LOOKALIKE_TABLE.has(cp)).toBe(true)
  })

  it('the generated file is plain ASCII', () => {
    const src = readFileSync(new URL('./traceNameTable.mjs', import.meta.url), 'utf8')
    expect(src.match(/[^ -~\n]/)).toBeNull()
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
