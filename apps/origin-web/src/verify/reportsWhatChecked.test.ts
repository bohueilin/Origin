import { describe, expect, it } from 'vitest'
import publishedProof from '../../public/proof/tr-a002.json'
import { NotVerifiable, detectArtifact, tamperArtifact, verifyArtifact } from './detect.mjs'
import type { VerifyReport } from './detect.mjs'
import { exampleKinds, makeExample } from './examples.mjs'
import { keyThumbprint } from '@origin/verifier-core/sigil'
import { editOneDecision } from './inspect.mjs'

// Release 8, M11: the verifier reports only what it checked. Every /verify example (and the
// published TR-A002 file its button loads) has each path up to three levels deep set to a
// sentinel string, one at a time, and is verified again with the page's own verifier.

const SENTINEL = 'M11-SENTINEL'
type Json = Record<string, unknown> | unknown[]

function paths(value: unknown, depth = 3, prefix: string[] = []): string[][] {
  if (depth === 0 || value === null || typeof value !== 'object') return []
  return Object.keys(value as Json).flatMap((key) => {
    const path = [...prefix, key]
    return [path, ...paths((value as Record<string, unknown>)[key], depth - 1, path)]
  })
}

function setPath(value: unknown, path: string[], to: unknown) {
  const copy = structuredClone(value) as Record<string, unknown>
  let node = copy
  for (const key of path.slice(0, -1)) node = node[key] as Record<string, unknown>
  node[path[path.length - 1]] = to
  return copy
}

// What the page shows: a report, or the NOT VERIFIABLE sentence the verifier throws.
type Outcome = { verdict: string; text: string; report: VerifyReport | null }
async function outcome(value: unknown): Promise<Outcome> {
  try {
    const report = await verifyArtifact(value, { now: new Date().toISOString() })
    const text = [report.headline, ...report.lines.map((l) => `${l.label} ${l.text}`), report.scope, report.formatScope ?? '', report.result?.text ?? ''].join('\n')
    return { verdict: report.verdict, text, report }
  } catch (e) {
    expect(e).toBeInstanceOf(NotVerifiable)
    return { verdict: 'NOT VERIFIABLE', text: (e as Error).message, report: null }
  }
}

// A NOTE names a field when a token of its text is the field's dotted path. In a list of fields
// (the words after a colon) the path of an object that holds it counts too: "task" names task.goal.
// The detection line only describes the format's shape, so it names nothing.
const tokens = (text: string) => text.split(/[\s,;()]+/).map((token) => token.replace(/[.:]+$/, ''))
const named = (report: VerifyReport, path: string) => {
  const holders = path.split('.').map((_, i, parts) => parts.slice(0, i + 1).join('.'))
  return report.lines.some((l) => {
    if (l.tone !== 'info' || l.label === 'detected') return false
    const list = l.text.includes(':') ? l.text.slice(l.text.indexOf(':') + 1) : ''
    return tokens(l.text).includes(path) || tokens(list).some((token) => holders.includes(token))
  })
}

const examples = async () => [
  ...(await Promise.all(exampleKinds.map(async (kind) => [kind, await makeExample(kind)] as const))),
  ['published TR-A002', structuredClone(publishedProof)] as const,
]

describe('M11.2 (W17, W21): a result that stays VALID or UNTRUSTED after an edit names the edited field', () => {
  it('every single-field string edit reads VOID or NOT VERIFIABLE, or has a NOTE naming the field', async () => {
    const unnamed: string[] = []
    for (const [kind, example] of await examples()) {
      for (const path of paths(example)) {
        const { verdict, report } = await outcome(setPath(example, path, SENTINEL))
        if ((verdict === 'VALID' || verdict === 'UNTRUSTED') && !named(report!, path.join('.'))) unnamed.push(`${kind}: ${path.join('.')} (${verdict})`)
      }
    }
    expect(unnamed).toEqual([])
  })

  it('prints the signer computed from the embedded key, never the thumbprint field', async () => {
    for (const kind of ['sigil', 'factory'] as const) {
      const example = await makeExample(kind) as { pubkey_jwk: Record<string, unknown> }
      const computed = await keyThumbprint(example.pubkey_jwk)
      const forged = setPath(example, ['thumbprint'], 'f'.repeat(64))
      const { report } = await outcome(forged)
      expect(report?.verdict).toBe('VALID')
      const signer = report!.lines.map((l) => l.text.match(/signer ([0-9a-f]{12})/)?.[1]).find(Boolean)
      expect(signer).toBe(computed.slice(0, 12))
      // The edited label is named as a label, never as the signer.
      for (const line of report!.lines.filter((l) => l.text.includes('signer'))) expect(line.text).not.toContain('ffffffffffff')
      expect(report!.lines.find((l) => l.label === 'thumbprint')?.text).toContain("is not the embedded key's thumbprint")
    }
  })

  it('an Episode trace whose event_count disagrees with its events states the mismatch', async () => {
    const trace = await makeExample('trace') as { events: unknown[] }
    const { report } = await outcome({ ...trace, event_count: 9999 })
    const line = report!.lines.find((l) => l.label === 'event count')
    expect(line?.text).toContain(`event_count (9999) does not match the ${trace.events.length} events`)
  })

  it('on a broken chain, a matching event_count is a note, not a pass', async () => {
    const trace = await makeExample('trace') as { events: unknown[] }
    const { report } = await outcome(setPath({ ...trace, event_count: trace.events.length }, ['events', '0', 'step_index'], 9))
    expect(report!.verdict).toBe('VOID')
    expect(report!.lines.find((l) => l.label === 'event count')?.tone).toBe('info')
  })

  it('TR-A002 after the page tamper: a matching event_count is a note, not a pass', async () => {
    const tampered = tamperArtifact(detectArtifact(publishedProof), structuredClone(publishedProof)).value
    const { report } = await outcome(tampered)
    expect(report!.code).toBe(2)
    expect(report!.lines.find((l) => l.label === 'event count')?.tone).toBe('info')
  })

  it('names proof.beneficiary and proof.index as unchecked, and voids an edited top-level beneficiary', async () => {
    const proof = await makeExample('inclusion')
    const { report } = await outcome(proof)
    expect(named(report!, 'proof.beneficiary')).toBe(true)
    expect(named(report!, 'proof.index')).toBe(true)
    expect((await outcome(setPath(proof, ['beneficiary'], 'partner-99'))).verdict).toBe('VOID')
  })
})

describe('M11.3: malformed input gets one fixed sentence', () => {
  const RAW = /Cannot |is null|is not an object|undefined/

  it('the two inputs of the finding read the fixed sentence', async () => {
    expect((await outcome({ events: [null, 1, 'a'], final_digest: 'abc' })).text)
      .toBe('Malformed for its detected format: event 1 is not a JSON object. Nothing was verified.')
    const proof = setPath(await makeExample('inclusion'), ['proof', 'proof', '0'], null)
    expect((await outcome(proof)).text)
      .toBe('Malformed for its detected format: proof step 1 is not a JSON object. Nothing was verified.')
  })

  it('no result across the mutation loop shows engine text', async () => {
    const leaked: string[] = []
    for (const [kind, example] of await examples()) {
      for (const path of paths(example)) {
        // An object or array stands in for any value of the wrong shape, not only a scalar.
        for (const to of [SENTINEL, null, 7, {}, []]) {
          const { text } = await outcome(setPath(example, path, to))
          if (RAW.test(text)) leaked.push(`${kind}: ${path.join('.')} = ${JSON.stringify(to)}: ${text.match(RAW)![0]}`)
        }
      }
    }
    expect(leaked).toEqual([])
  })

  it('an event with no seq is named by its position in a chain break', async () => {
    const trace = setPath(await makeExample('trace'), ['events', '1'], {})
    const breaks = (await outcome(trace)).report!.lines.filter((l) => l.tone === 'bad').map((l) => l.text)
    expect(breaks).toContain('chain break — event 2 event_hash')
  })

  it('an unexpected exception becomes the fixed sentence, with the engine words kept apart', async () => {
    // A getter that throws stands in for any defect the shape checks do not foresee.
    const trace = await makeExample('trace') as Record<string, unknown>
    Object.defineProperty(trace, 'log_digest', { enumerable: true, get() { throw new TypeError('x is null') } })
    const error = await verifyArtifact(trace).catch((e: unknown) => e) as NotVerifiable
    expect(error).toBeInstanceOf(NotVerifiable)
    expect(error.message).toBe('This record could not be checked: the verifier stopped on an unexpected error. Nothing was verified.')
    expect(error.detail).toBe('x is null')
  })
})

describe('M11.4 and M11.5: report wording', () => {
  it('no report names the format Sigil, calls a configuration certified, or says "proves"', async () => {
    for (const [kind, example] of await examples()) {
      const { text } = await outcome(example)
      expect(text, kind).not.toMatch(/\bSigil\b/)
      expect(text, kind).not.toMatch(/certified/i)
      expect(text, kind).not.toMatch(/\bproves\b/i)
    }
  })

  it('no VOID report names Sigil: the page tamper of every example, a malformed key, or any mutation', async () => {
    const reports: [string, unknown][] = []
    for (const [kind, example] of await examples()) {
      reports.push([`${kind} tampered`, tamperArtifact(detectArtifact(example), example).value])
      for (const path of paths(example)) for (const to of [SENTINEL, null, 7]) reports.push([`${kind}: ${path.join('.')}`, setPath(example, path, to)])
    }
    for (const kind of ['sigil', 'factory'] as const) reports.push([`${kind} bad key`, setPath(await makeExample(kind), ['pubkey_jwk', 'x'], 'abc')])
    const hits: string[] = []
    for (const [label, value] of reports) if (/\bSigil\b/.test((await outcome(value)).text)) hits.push(label)
    expect(hits).toEqual([])
  })
})

describe('M11.6: a check that never ran is not reported as failed', () => {
  it('after a failed digest the signature line reads not checked, and both full digests are printed', async () => {
    const intact = await makeExample('action-run') as { evidence_digest: string }
    const { value: edited } = editOneDecision(intact)
    const report = (await outcome(edited)).report!
    expect(report.verdict).toBe('VOID')
    expect(report.failed?.check).toBe('digest')
    expect(report.lines.find((l) => l.label === 'signature')).toEqual({ tone: 'info', label: 'signature', text: 'not checked: the digest failed first' })
    const text = report.lines.map((l) => l.text)
    expect(text).toContain(intact.evidence_digest)
    expect(text).toContain(report.digest!.recomputed)
    expect(report.digest!.recomputed).toMatch(/^[0-9a-f]{64}$/)
  })

  it('a VOID receipt, trace or inclusion proof is not told about the policy, the requests or any agent', async () => {
    const voided = [
      setPath(await makeExample('receipt'), ['reward'], 999),
      setPath(await makeExample('trace'), ['events', '0', 'step_index'], 9),
      setPath(await makeExample('inclusion'), ['root'], '0'.repeat(64)),
      setPath(await makeExample('sigil'), ['payload', 'reward'], 999),
    ]
    for (const value of voided) {
      const report = (await outcome(value)).report!
      expect(report.verdict).toBe('VOID')
      expect(report.scope).not.toContain('the policy, the requests or any agent')
    }
  })
})
