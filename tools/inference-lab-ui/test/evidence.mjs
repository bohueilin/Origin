// Evidence for the viewer's tests: synthetic runs made in temporary directories with the lab's own
// runner and fixtures. No test needs a network, a provider account or a real key.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical } from '../../inference-lab/lib/oracle.mjs'
import { buildManifest, bytesSha256 } from '../../inference-lab/lib/record.mjs'
import { runExperiment } from '../../inference-lab/run.mjs'
import { CONFIG, mockManifest, tempDir } from '../../inference-lab/test/fixtures.mjs'

/** What an operator hands the viewer after a run: the files, and the anchors printed at run end. */
export function evidenceIn({ dir, bundle, signer }) {
  const bundleBytes = readFileSync(join(dir, 'bundle.json'))
  return {
    bundleBytes, approvedSha256: bundle.manifest_sha256, bundleSha256: bytesSha256(bundleBytes),
    attestationBytes: signer ? readFileSync(join(dir, 'attestation.json')) : null, pin: signer,
  }
}

/** A signed synthetic mock run. `faults` replaces scripted steps of the mock-noisy model. */
export async function mockEvidence(faults = {}) {
  const manifest = mockManifest((pilot) => {
    Object.assign(pilot.models.find((m) => m.label === 'mock-noisy').script, faults)
    return pilot
  })
  return evidenceIn(await runExperiment({ manifest, outDir: tempDir('ui'), mode: 'mock', attestation: true, sleep: async () => {} }))
}

/** The four proposed plans, byte for byte as the plan command writes them. */
export const PLANS = Object.keys(CONFIG.pilots).map((name) => ({ file: `${name}.manifest.json`, bytes: Buffer.from(canonical(buildManifest(CONFIG, name))) }))
