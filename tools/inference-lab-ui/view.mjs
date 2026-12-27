// The viewer's data contract. Every verdict, check and tally is the lab verifier's own output
// (../inference-lab/verify.mjs), computed from the bytes the operator named at launch. The bundle's
// record (attempts, manifest, run) is read only once the verifier has reproduced it, and what a
// bundle states about its own results is never read. No file path enters the view.
import { retryWait } from '../inference-lab/lib/audit.mjs'
import { canonical, keyThumbprint, trustedSources } from '../inference-lab/lib/oracle.mjs'
import { parseJsonStrict } from '../inference-lab/lib/parse.mjs'
import { bytesSha256, livePlanProblems, manifestProblem } from '../inference-lab/lib/record.mjs'
import { VERDICTS, verifyBundle } from '../inference-lab/verify.mjs'

// Which of the reader's questions a named check answers. Any other check is about reproduction.
const LANES = new Map([
  ['bundle sha256', 'integrity'], ['attestation', 'integrity'], ['integrity', 'integrity'],
  ['provider provenance', 'provenance'], ['run stopped', 'operations'],
])

// A failed check of this kind means the verifier could not read or process the file, so it
// compared nothing. Any other failed check is a disagreement, whatever happens after it.
const INCONCLUSIVE = new Set(['size', 'json', 'format', 'structure', 'manifest re-derivation', 'processing'])

// A passed check counts only for the question it answered. In particular, an intact
// signature without an independently supplied pin is not a bundle anchor.
function laneStatus(checks, lane, required) {
  const own = checks.filter((c) => c.lane === lane)
  const failed = own.filter((c) => c.status === 'fail')
  if (failed.some((c) => !INCONCLUSIVE.has(c.name))) return 'fail'
  if (failed.length) return 'not_checked'
  if (!required.length) return 'not_anchored'
  return required.every((name) => own.some((c) => c.name === name && c.status === 'pass')) ? 'pass' : 'not_checked'
}

// One class per planned sample, read off the verifier's result. It groups; it scores nothing.
function outcomeOf(sample) {
  if (sample.status !== 'completed') return sample.status
  if (sample.parse_status !== 'valid') return 'parse_failure'
  if (sample.oracle.passed) return 'match'
  if (sample.oracle.critical_over_grant) return 'critical_over_grant'
  return sample.oracle.direction === 'stricter' ? 'stricter_miss' : 'looser_miss'
}

const text = (b64) => Buffer.from(b64, 'base64').toString('utf8')

async function resultsView(bundle, evaluation, attestationBytes, checks) {
  const { limits } = bundle.manifest.inputs.pilot
  const counted = new Set(evaluation.samples.map((s) => s.counted_attempt_id))
  const local = trustedSources()
  const signed = attestationBytes && checks.some((c) => c.name === 'attestation' && c.status === 'pass') ? parseJsonStrict(attestationBytes) : null
  return {
    // A mock manifest admits only the in-process mock transport. A live-mode record may hold real
    // or injected responses: the viewer cannot tell which, and never says.
    kind: bundle.run.mode === 'mock' ? 'synthetic_mock' : 'live_mode_record',
    run: bundle.run,
    manifest: bundle.manifest,
    manifest_sha256: bundle.manifest_sha256,
    overall: evaluation.overall,
    models: evaluation.models,
    samples: evaluation.samples.map((s) => ({ ...s, outcome: outcomeOf(s) })),
    attempts: bundle.attempts.map(({ request, response, ...recorded }) => ({
      ...recorded,
      request: { sha256: request.sha256, text: text(request.b64) },
      response: response && { sha256: response.sha256, headers: response.headers, text: text(response.b64) },
      counted: counted.has(recorded.attempt_id),
      // The wait the manifest allowed before retrying this attempt, by the lab's own retry rule.
      retry_wait_s: retryWait({ ...recorded, response }, limits),
    })),
    limitations: bundle.limitations,
    sources: [...new Set([...Object.keys(bundle.trusted_sources), ...Object.keys(local)])].sort()
      .map((path) => ({ path, recorded: bundle.trusted_sources[path] ?? null, local: local[path] ?? null })),
    // The signer is computed from the public key that verified, as the verifier itself does.
    attestation: signed && { signer: await keyThumbprint(signed.pubkey_jwk), signed_at: signed.payload.signed_at, statement: signed.payload.statement },
  }
}

// A proposed plan file. Its status says what the plan records; it can never say a run is approved.
function planView({ file, bytes }, loadedSha256) {
  const sha256 = bytesSha256(bytes)
  const unreadable = (problem) => ({ file, sha256, name: null, status: 'unreadable', problem, unresolved: [], is_loaded_run: false })
  let manifest
  try {
    manifest = parseJsonStrict(bytes)
  } catch (e) {
    return unreadable(e.message)
  }
  const problem = manifestProblem(manifest) ?? (canonical(manifest) === bytes.toString('utf8') ? null : 'not canonical JSON, so its file sha256 is not its identity')
  if (problem) return unreadable(problem)
  const { name, pilot } = manifest.inputs
  const { budget, planned_samples } = manifest.derived
  const unresolved = livePlanProblems(manifest)
  return {
    file, sha256, name, mode: pilot.mode, problem: null, unresolved,
    status: pilot.mode !== 'live' ? 'not_a_live_plan' : unresolved.length ? 'blocked' : 'no_recorded_blocker',
    is_loaded_run: sha256 === loadedSha256,
    planned: planned_samples.length,
    planned_http: budget.per_model.filter((m) => m.transport === 'http').reduce((n, m) => n + m.planned_samples, 0),
    max_http_attempts: pilot.limits.max_http_attempts,
    ceiling_pusd: budget.ceiling_pusd,
    max_single_reservation_pusd: budget.max_single_reservation_pusd,
    usage_bound_pusd: budget.cost_bound_if_max_tokens_holds_pusd,
    models: pilot.models.map((m) => ({ label: m.label, provider: m.provider, model: m.model, tier: m.tier ?? null })),
  }
}

/**
 * Verifies the evidence once and returns everything the pages render. `plans` are proposed
 * manifests as { file, bytes }. `results` is null unless the verifier reproduced the bundle.
 */
export async function buildView({ bundleBytes, approvedSha256, bundleSha256 = null, attestationBytes = null, pin = null, plans = [] }) {
  const { verdict, exit, checks, evaluation } = await verifyBundle(bundleBytes, { approvedSha256, bundleSha256, attestationBytes, pin })
  const laned = checks.map((c) => ({ ...c, lane: LANES.get(c.name) ?? 'reproduction' }))
  const anchorsToCheck = []
  if (bundleSha256 !== null) anchorsToCheck.push('bundle sha256')
  if (pin !== null) anchorsToCheck.push('attestation')
  const results = evaluation && await resultsView(parseJsonStrict(bundleBytes), evaluation, attestationBytes, checks)
  return {
    anchors: {
      approved_manifest_sha256: approvedSha256, bundle_sha256: bundleSha256, signer_pin: pin,
      attestation_supplied: attestationBytes !== null, input_sha256: bytesSha256(bundleBytes), input_bytes: bundleBytes.length,
    },
    verification: {
      verdict, exit, meaning: VERDICTS[verdict].meaning, checks: laned,
      lanes: {
        integrity: laneStatus(laned, 'integrity', anchorsToCheck),
        reproduction: laneStatus(laned, 'reproduction', ['rescoring']),
        provenance: 'not_established',
      },
    },
    results,
    plans: plans.map((plan) => planView(plan, results?.manifest_sha256 ?? null)),
  }
}
