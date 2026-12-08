// T2B2.2: a record built now by the page's own code passes the 1.1.0 JSON Schema. The committed
// fixtures are checked by scripts/record-format.test.mjs, which cannot build one (no TypeScript).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { generateSigningKey } from '@origin/verifier-core/sigil'
import { signActionRunEvidence } from '@origin/verifier-core/action-run-evidence'
import { iamEnvDigest, iamOracle, iamTasks, IAM_VERSIONS, verifyIamDecision } from '@origin/verifier-core/iamGym'
import { SUPPORT_VERSIONS, supportEnvDigest, supportOracle, supportTasks, verifySupportDecision } from '@origin/verifier-core/supportGym'
import { validate } from '../../../../scripts/lib/schema-subset.mjs'
import { buildSyntheticReferenceCheckEvidence } from '../reference-check/evidence'
import { PRESETS, SUPPORT_PRESETS, policyForSpec, supportPolicyForSpec } from '../certify/policySpec'

const schema = JSON.parse(readFileSync(new URL('../../docs/schemas/action-run-evidence-1.1.0.schema.json', import.meta.url), 'utf8'))
const DAY_MS = 24 * 60 * 60 * 1000

function fresh(scenario: 'support' | 'iam') {
  const support = scenario === 'support'
  const selectedPolicy = support ? SUPPORT_PRESETS.moderate.spec : PRESETS.moderate.spec
  const tasks = support ? supportTasks : iamTasks
  const rows = tasks.map((task) => {
    const yours = support ? supportPolicyForSpec(SUPPORT_PRESETS.moderate.spec)(task as never) : policyForSpec(PRESETS.moderate.spec)(task as never)
    const graded = support ? verifySupportDecision(task as never, yours) : verifyIamDecision(task as never, yours)
    return { id: task.id, yours, oracle: (support ? supportOracle(task as never) : iamOracle(task as never)).decision, passed: graded.passed, catastrophic: graded.catastrophic }
  })
  const versions = support ? SUPPORT_VERSIONS : IAM_VERSIONS
  return buildSyntheticReferenceCheckEvidence({
    evidenceId: crypto.randomUUID(), issuedAt: new Date().toISOString(), maxAgeMs: 30 * DAY_MS, scenario,
    declaredConfig: { model: 'm', tools: ['t'], context: 'c', harness: 'h' },
    selectedPolicy, battery: tasks, rows, environmentDigest: support ? supportEnvDigest() : iamEnvDigest(),
    evaluatorVersion: versions.reward_model_version, verifierVersion: versions.verifier_version,
  } as never)
}

describe('the 1.1.0 JSON Schema against a freshly built record', () => {
  for (const scenario of ['support', 'iam'] as const) {
    it(`accepts a ${scenario} record, unsigned and signed`, async () => {
      const unsigned = fresh(scenario)
      expect(validate(schema, unsigned)).toEqual([])
      const signed = await signActionRunEvidence(unsigned, await generateSigningKey(), { keyId: 'origin-browser-session', keyEpoch: 1 })
      expect(validate(schema, JSON.parse(JSON.stringify(signed)))).toEqual([])
    })
  }
})
