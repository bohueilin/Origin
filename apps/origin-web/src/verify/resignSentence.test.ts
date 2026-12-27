import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildActionRunEvidence, type ActionRunEvidence } from '@origin/evidence/action-run-evidence'
import { signActionRunEvidence } from '@origin/verifier-core/action-run-evidence'
import { generateSigningKey } from '@origin/verifier-core/sigil'
import { buildPolicyEvaluation, verdictRows, type PolicyEvaluation } from '@origin/verifier-core/policyEvaluation'
import { canonical, sha256 } from '@origin/evidence/env-evidence'
import { verifyArtifact } from './detect.mjs'
import { makeExample } from './examples.mjs'

// Release 8, W1B (M12.1 with W22, finding TE7): the home Reverify panel's sentence on re-signing
// must say what /verify returns for a re-signed record. Each claim is checked here against the
// real verifier, on records edited and re-signed with a new key the way a forger would.

type Unsigned = Omit<ActionRunEvidence, 'schema_version' | 'evidence_digest' | 'signature'>
type Evaluation = NonNullable<ActionRunEvidence['evaluation']>

async function editAndResign(record: ActionRunEvidence, edit: (unsigned: Unsigned & { evaluation: Evaluation }) => void) {
  const unsigned: Partial<ActionRunEvidence> = structuredClone(record)
  delete unsigned.schema_version
  delete unsigned.evidence_digest
  delete unsigned.signature
  edit(unsigned as Unsigned & { evaluation: Evaluation })
  return signActionRunEvidence(buildActionRunEvidence(unsigned as Unsigned), await generateSigningKey(), {
    keyId: 'someone-else', keyEpoch: 1, issuer: 'someone-else', signedAt: record.issued_at,
  })
}

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
// The paragraph under the Reverify panel's heading.
const panel = /data-demo-panel="5"[\s\S]*?<\/h3><p>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? ''
const text = panel.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')

describe('home Reverify panel: the re-signing sentence', () => {
  it('keeps the scoped phrase and drops the unqualified UNTRUSTED clause', () => {
    expect(text).toContain('A decision edited without re-signing is VOID')
    expect(text).not.toContain('re-signed with a new browser key still reads UNTRUSTED')
  })

  it('names a decision, not every edit: /verify returns VOID for one, and UNTRUSTED for a label in the signature block', async () => {
    const record = (await makeExample('action-run')) as ActionRunEvidence
    const edited = structuredClone(record)
    edited.evaluation!.decisions[1].decision = 'escalate'
    const report = await verifyArtifact(edited)
    expect(report.verdict).toBe('VOID')
    expect(report.failed?.check).toBe('digest')
    // The issuer's name in the signature block is not signed.
    const relabelled = structuredClone(record)
    ;(relabelled.signature!.sigil as { issuer: string }).issuer = 'someone-else'
    expect((await verifyArtifact(relabelled)).verdict).toBe('UNTRUSTED')
  })

  it('says a re-signed decision that fails replay is VOID, as /verify returns', async () => {
    expect(text).toContain('re-signed, a decision that fails replay is VOID')
    // The clause must stay conditional on replay: a changed decision is not VOID in every case.
    expect(text).not.toContain('a changed decision is VOID')
    const record = (await makeExample('action-run')) as ActionRunEvidence
    // A decision flipped, summary left alone: the counts no longer add up.
    const flipped = await verifyArtifact(await editAndResign(record, (u) => { u.evaluation.decisions[1].decision = 'escalate' }))
    expect(flipped.verdict).toBe('VOID')
    expect(flipped.failed?.check).toBe('replay')
    // The decision, the summary and the digest of the rows changed together, so the record agrees
    // with itself: the replay of that one row is all that differs.
    const consistent = await verifyArtifact(await editAndResign(record, (u) => {
      u.evaluation.decisions[1].decision = 'escalate'
      u.evaluation.summary = { ...u.evaluation.summary, matched: 5, misses: 1 }
      u.source.oracle_verdict_digest = sha256(canonical(verdictRows(u.evaluation as PolicyEvaluation)))
    }))
    expect(consistent.verdict).toBe('VOID')
    expect(consistent.result?.text).toBe('The stated result does not reproduce: sup-02 states escalate, the replay gives allow.')
  })

  it('stays conditional: decisions changed with the stated policy, re-signed, reproduce and read UNTRUSTED', async () => {
    const record = (await makeExample('action-run')) as ActionRunEvidence
    // /verify replays the policy the record states, so a forger who restates the policy, its digest,
    // the decisions and the summary together gets a replay that reproduces.
    // The example's Permissive preset with two denials switched on.
    const parameters = { refundCap: 100000, denyPii: false, denyForbidden: true, denyTainted: false, requireApprovalHigh: true }
    const built = buildPolicyEvaluation({ scenario: 'support', parameters })
    const evaluation = built as Evaluation
    expect(evaluation.decisions.map((row) => row.decision)).not.toEqual(record.evaluation!.decisions.map((row) => row.decision))
    const restated = await verifyArtifact(await editAndResign(record, (u) => {
      u.evaluation = evaluation
      u.subject.policy_digest = sha256(canonical(parameters))
      u.source.oracle_verdict_digest = sha256(canonical(verdictRows(built)))
    }))
    expect(restated.verdict).toBe('UNTRUSTED')
  })

  it('says typed labels go unchecked, as /verify returns UNTRUSTED for re-signed new labels', async () => {
    expect(text).toContain('typed labels go unchecked')
    const record = (await makeExample('action-run')) as ActionRunEvidence
    const relabelled = await verifyArtifact(await editAndResign(record, (u) => {
      u.subject.model_digest = '0'.repeat(64)
      u.subject.tools_digest = '1'.repeat(64)
    }))
    expect(relabelled.verdict).toBe('UNTRUSTED')
  })
})
