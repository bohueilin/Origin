import { describe, expect, it } from 'vitest'
import { canonical, sha256 } from '@origin/evidence/env-evidence'
import { generateSigningKey, signSigil } from '@origin/verifier-core/sigil'
import { verifyArtifact } from '../verify/detect.mjs'
import { DEFAULT_TARGETS, runShift, verifyOperations } from './opsMetrics'
import { buildWarehouseScene, simulate } from './warehouseSim'

// The two Labs records signed on /operations and /simulation, built as the pages build them.
const records = {
  operations: verifyOperations(runShift(777, 6, 4), DEFAULT_TARGETS).digest_input as Record<string, unknown>,
  simulation: simulate(buildWarehouseScene({ seed: 7, robots: 4 })).digest_input as Record<string, unknown>,
}

describe('Labs signed records say they are synthetic', () => {
  for (const [page, digestInput] of Object.entries(records)) {
    it(`${page}: carries the lane, mode and grants and no readiness field`, () => {
      expect(digestInput).toMatchObject({ evidence_lane: 'synthetic-demo', execution_mode: 'simulated', grants: 'none' })
      expect(digestInput).not.toHaveProperty('rsl_level')
    })

    it(`${page}: still verifies with code 0, and the report shows the three fields`, async () => {
      const payload = { ...digestInput, receipt_digest: sha256(canonical(digestInput)) }
      const signed = await signSigil(payload, await generateSigningKey(), { issuer: `origin-${page}`, kind: String(digestInput.kind) })
      const report = await verifyArtifact(signed, { now: new Date().toISOString() })
      expect(report.code).toBe(0)
      expect(report.lines).toContainEqual({
        tone: 'info',
        label: 'payload states',
        text: 'evidence_lane: synthetic-demo · execution_mode: simulated · grants: none (signed; stated by the signer, not checked)',
      })
    })
  }
})
