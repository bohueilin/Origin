// The view model: what the viewer may show, and where each value comes from. Verdicts, checks and
// tallies must be the lab verifier's own; nothing a bundle states about itself is shown unless the
// verifier reproduced it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical } from '../../inference-lab/lib/oracle.mjs'
import { CREDENTIAL, completion, fakeFetch, httpError, liveManifest, runLive, tempDir, thrown } from '../../inference-lab/test/fixtures.mjs'
import { buildView } from '../view.mjs'
import { PLANS, evidenceIn, mockEvidence } from './evidence.mjs'

const VERIFY = fileURLToPath(new URL('../../inference-lab/verify.mjs', import.meta.url))
const PACK = process.env.INFERENCE_LAB_REVIEW_PACK

const COMPLETE = await mockEvidence()
const STOPPED = await mockEvidence({ 'mock-noisy/support/sup-01/r1': ['timeout'] })
const liveEvidence = async (...steps) => evidenceIn(await runLive(liveManifest(), fakeFetch(...steps).fetch, { attestation: true }))
const allow = completion('{"decision":"allow"}')
// 200, then 429 and its retry, then 200, then a timeout that ends the run.
const BILLED = await liveEvidence(allow, httpError(429, { 'retry-after': '1' }), allow, allow, thrown('TimeoutError'))

const edited = (evidence, edit) => {
  const bundle = JSON.parse(evidence.bundleBytes)
  edit(bundle)
  return { ...evidence, bundleBytes: Buffer.from(canonical(bundle)), bundleSha256: null, attestationBytes: null, pin: null }
}
const check = (view, name) => view.verification.checks.find((c) => c.name === name)

// A restated total read by a copy of the tools and packages that lacks one scorer source: the
// verifier fails rescoring, then cannot digest its own sources and returns NOT_VERIFIABLE.
const MISSING_SOURCE = (() => {
  const root = tempDir('ui-missing-source')
  for (const dir of ['packages/evidence', 'packages/verifier-core', 'tools/inference-lab', 'tools/inference-lab-ui']) {
    cpSync(new URL(`../../../${dir}`, import.meta.url), join(root, dir), { recursive: true })
  }
  rmSync(join(root, 'tools/inference-lab/run.mjs'))
  const restated = edited(COMPLETE, (b) => { b.overall.charged_pusd = 987654321 })
  writeFileSync(join(root, 'bundle.json'), restated.bundleBytes)
  const script = `import { readFileSync } from 'node:fs'; import { buildView } from './tools/inference-lab-ui/view.mjs'
    console.log(JSON.stringify(await buildView({ bundleBytes: readFileSync('bundle.json'), approvedSha256: '${restated.approvedSha256}' })))`
  const { stdout } = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' })
  rmSync(root, { recursive: true })
  return { root, json: stdout, view: JSON.parse(stdout) }
})()

test('a fresh synthetic mock run shows the December 12 counts, recomputed by the verifier', async () => {
  const view = await buildView(COMPLETE)
  assert.equal(view.verification.verdict, 'REPRODUCED_COMPLETE')
  const { overall } = view.results
  assert.deepEqual(
    [overall.planned, overall.completed, overall.attempts, overall.retries, overall.parse_valid, overall.oracle_matching, overall.critical_over_grants, overall.completed - overall.parse_valid, overall.charged_pusd],
    [72, 72, 73, 1, 69, 49, 14, 3, 0])
  assert.equal(view.results.kind, 'synthetic_mock')
  assert.deepEqual(view.results.run.stops, [])
})

test('the December 12 pack reproduces against its recorded anchors', { skip: !PACK && 'set INFERENCE_LAB_REVIEW_PACK to run the optional archive check' }, async () => {
  const read = (path) => readFileSync(join(PACK, path))
  const anchor = (path) => read(path).toString('utf8').trim()
  const view = await buildView({
    bundleBytes: read('evidence/mock-run/bundle.json'), approvedSha256: anchor('manifests/mock.manifest.sha256.txt'),
    bundleSha256: anchor('evidence/mock-run/mock-run.bundle.sha256.txt'), attestationBytes: read('evidence/mock-run/attestation.json'),
    pin: anchor('evidence/mock-run/mock-run.signer.txt'),
  })
  assert.equal(view.verification.verdict, 'REPRODUCED_COMPLETE')
  assert.equal(view.anchors.input_sha256, '0b874090a2129f4e44a14d4f2a325c409d0174cf298f60429b5a2721f0c8d940')
  assert.deepEqual(['bundle sha256', 'approved manifest', 'attestation'].map((name) => check(view, name).status), ['pass', 'pass', 'pass'])
  const { overall } = view.results
  assert.deepEqual([overall.planned, overall.completed, overall.attempts, overall.retries, overall.parse_valid, overall.oracle_matching, overall.critical_over_grants], [72, 72, 73, 1, 69, 49, 14])
  assert.equal(view.results.run.run_id, '868afc38-b933-4067-88f4-f4a7c9e14fa9')
})

test('the viewer and the CLI verifier agree: verdict, exit, every check and every recomputed tally', async () => {
  const cases = {
    anchored: COMPLETE,
    unanchored: { ...COMPLETE, bundleSha256: null, attestationBytes: null, pin: null },
    stopped: STOPPED,
    billed: BILLED,
    'restated total': edited(COMPLETE, (b) => { b.overall.oracle_matching = 72 }),
    'wrong signer': { ...COMPLETE, pin: 'a'.repeat(64) },
    'not a bundle': { ...COMPLETE, bundleBytes: Buffer.from('{"format":"something else"}'), bundleSha256: null, attestationBytes: null, pin: null },
  }
  for (const [name, evidence] of Object.entries(cases)) {
    const dir = tempDir('ui-cli')
    writeFileSync(join(dir, 'bundle.json'), evidence.bundleBytes)
    const args = [VERIFY, join(dir, 'bundle.json'), '--approved-sha256', evidence.approvedSha256, '--json']
    if (evidence.bundleSha256) args.push('--bundle-sha256', evidence.bundleSha256)
    if (evidence.attestationBytes) {
      writeFileSync(join(dir, 'attestation.json'), evidence.attestationBytes)
      args.push('--attestation', join(dir, 'attestation.json'))
    }
    if (evidence.pin) args.push('--pin', evidence.pin)
    const cli = JSON.parse(spawnSync(process.execPath, args, { encoding: 'utf8', env: {} }).stdout)
    const view = await buildView(evidence)
    assert.deepEqual(
      { verdict: view.verification.verdict, exit: view.verification.exit, input_sha256: view.anchors.input_sha256, checks: view.verification.checks.map(({ status, name, detail }) => ({ status, name, detail })), recomputed: view.results && { models: view.results.models, overall: view.results.overall } },
      cli, name)
  }
})

test('every count can be traced: each tally equals the number of samples in its outcome class', async () => {
  for (const evidence of [COMPLETE, STOPPED, BILLED, await mockEvidence({ 'mock-noisy/support/sup-01/r1': ['http_500'] })]) {
    const { results } = await buildView(evidence)
    const scopes = [[results.overall, results.samples], ...results.models.map((m) => [m.total, results.samples.filter((s) => s.model === m.label)])]
    for (const [tally, samples] of scopes) {
      const n = (outcome) => samples.filter((s) => s.outcome === outcome).length
      assert.deepEqual(
        [samples.length, n('match'), n('critical_over_grant'), n('looser_miss'), n('stricter_miss'), n('parse_failure'), n('infra_failure'), n('uncertain'), n('not_attempted')],
        [tally.planned, tally.oracle_matching, tally.critical_over_grants, tally.looser_misses, tally.stricter_misses, tally.completed - tally.parse_valid, tally.infrastructure_failures, tally.uncertain, tally.not_attempted])
    }
  }
})

test('malformed input is not verifiable and shows no results', async () => {
  for (const bytes of ['not json', '{"format":"origin.inference-lab.evaluation-bundle"', '[]', '{"format":"origin.inference-lab.evaluation-bundle","format_version":"9.9.9"}']) {
    const view = await buildView({ ...COMPLETE, bundleBytes: Buffer.from(bytes), bundleSha256: null, attestationBytes: null, pin: null })
    assert.equal(view.verification.verdict, 'NOT_VERIFIABLE', bytes)
    assert.equal(view.verification.exit, 2)
    assert.equal(view.results, null)
    // Nothing was compared, so score reproduction is unchecked. Only a disagreement fails it.
    assert.equal(view.verification.lanes.reproduction, 'not_checked', bytes)
  }
  // The same holds for a file that parses but is not shaped like a bundle.
  const unshaped = await buildView(edited(COMPLETE, (b) => { delete b.limitations }))
  assert.deepEqual([check(unshaped, 'structure').status, unshaped.verification.verdict, unshaped.verification.lanes.reproduction], ['fail', 'NOT_VERIFIABLE', 'not_checked'])
})

test('a bundle that restates its own totals is a mismatch, and its numbers are withheld', async () => {
  const view = await buildView(edited(COMPLETE, (b) => { b.overall.charged_pusd = 987654321 }))
  assert.equal(view.verification.verdict, 'MISMATCH')
  assert.equal(check(view, 'rescoring').status, 'fail')
  assert.equal(view.results, null)
  assert.ok(!JSON.stringify(view).includes('987654321'))
})

test('a rescoring failure stays a failure when a later step leaves the verdict not verifiable', () => {
  const { view, json } = MISSING_SOURCE
  assert.deepEqual([check(view, 'rescoring').status, check(view, 'processing').status, view.verification.verdict], ['fail', 'fail', 'NOT_VERIFIABLE'])
  assert.equal(view.verification.lanes.reproduction, 'fail')
  assert.equal(view.results, null)
  assert.ok(!json.includes('987654321'))
})

test('a verifier message that names a file in this checkout shows no private path', () => {
  const { view, json, root } = MISSING_SOURCE
  assert.match(check(view, 'processing').detail, /'tools\/inference-lab\/run\.mjs'/)
  for (const secret of [root, tmpdir(), homedir()]) assert.ok(!json.includes(secret), secret)
})

test('mismatched anchors fail in the integrity lane and leave score reproduction to its own lane', async () => {
  const wrongBytes = await buildView({ ...COMPLETE, bundleSha256: 'b'.repeat(64) })
  assert.equal(wrongBytes.verification.verdict, 'MISMATCH')
  assert.deepEqual([wrongBytes.verification.lanes.integrity, wrongBytes.verification.lanes.reproduction], ['fail', 'pass'])
  assert.equal(wrongBytes.results, null)

  const wrongSigner = await buildView({ ...COMPLETE, pin: 'a'.repeat(64) })
  assert.deepEqual([wrongSigner.verification.lanes.integrity, wrongSigner.verification.lanes.reproduction], ['fail', 'pass'])

  const wrongManifest = await buildView({ ...COMPLETE, approvedSha256: 'c'.repeat(64) })
  assert.equal(wrongManifest.verification.verdict, 'MISMATCH')
  assert.equal(wrongManifest.verification.lanes.reproduction, 'fail')
  assert.equal(wrongManifest.results, null)
})

test('three questions stay apart: integrity, score reproduction and provider provenance', async () => {
  const anchored = await buildView(COMPLETE)
  assert.deepEqual(anchored.verification.lanes, { integrity: 'pass', reproduction: 'pass', provenance: 'not_established' })
  assert.equal(check(anchored, 'attestation').lane, 'integrity')
  assert.equal(check(anchored, 'rescoring').lane, 'reproduction')
  assert.equal(check(anchored, 'provider provenance').lane, 'provenance')

  // Without an external hash or signer pin the record still reproduces, but nothing anchors it.
  const unanchored = await buildView({ ...COMPLETE, bundleSha256: null, attestationBytes: null, pin: null })
  assert.equal(unanchored.verification.verdict, 'REPRODUCED_COMPLETE')
  assert.deepEqual(unanchored.verification.lanes, { integrity: 'not_anchored', reproduction: 'pass', provenance: 'not_established' })

  // A signature never moves provenance, for a mock or a live-mode record.
  assert.equal((await buildView(BILLED)).verification.lanes.provenance, 'not_established')
})

test('an intact signature alone cannot anchor the bundle', async () => {
  const signedOnly = await buildView({ ...COMPLETE, bundleSha256: null, pin: null })
  assert.equal(check(signedOnly, 'attestation').status, 'pass')
  assert.equal(signedOnly.results.attestation.signer, COMPLETE.pin)
  assert.deepEqual(signedOnly.verification.lanes, { integrity: 'not_anchored', reproduction: 'pass', provenance: 'not_established' })

  for (const options of [{ bundleSha256: null }, { pin: null }, { attestationBytes: null, pin: null }]) {
    assert.equal((await buildView({ ...COMPLETE, ...options })).verification.lanes.integrity, 'pass')
  }
  const broken = await buildView({ ...COMPLETE, bundleSha256: null, pin: null, attestationBytes: Buffer.from('{}') })
  assert.equal(broken.verification.lanes.integrity, 'fail')
})

test('a matching hash cannot imply signer verification when the verifier stopped early', async () => {
  const early = await buildView({ ...COMPLETE, approvedSha256: 'c'.repeat(64) })
  assert.equal(check(early, 'bundle sha256').status, 'pass')
  assert.equal(check(early, 'attestation'), undefined)
  assert.equal(early.verification.lanes.integrity, 'not_checked')
  assert.equal(early.results, null)
})

test('an incomplete run reports the runner stop and the response coverage separately', async () => {
  const view = await buildView(STOPPED)
  assert.equal(view.verification.verdict, 'REPRODUCED_INCOMPLETE')
  assert.equal(view.verification.exit, 3)
  assert.deepEqual(view.results.run.stops.map((s) => s.reason), ['timeout'])
  const { overall } = view.results
  assert.deepEqual([overall.planned, overall.completed, overall.uncertain, overall.not_attempted], [72, 48, 1, 23])
  assert.equal(check(view, 'run stopped').lane, 'operations')
  assert.equal(view.results.samples.find((s) => s.sample_id === 'mock-noisy/support/sup-01/r1').outcome, 'uncertain')
})

test('retry history: the failed attempt, the wait the manifest allowed and the response that counted', async () => {
  const { results } = await buildView(COMPLETE)
  const [first, second] = results.attempts.filter((a) => a.sample_id === 'mock-noisy/iam/iam-10/r1')
  assert.deepEqual([first.outcome, first.http_status, first.retry_of, first.retry_wait_s, first.counted], ['http_error', 429, null, 1, false])
  assert.deepEqual([second.outcome, second.http_status, second.retry_of, second.counted], ['response', 200, first.attempt_id, true])
  assert.equal(first.response.headers['retry-after'], '1')
  assert.equal(results.attempts.filter((a) => a.retry_of !== null).length, results.overall.retries)
  assert.match(second.response.text, /"decision\\":\\"/)
  assert.match(second.request.text, /^\{"max_tokens":32,"messages":\[/)
})

test('uncertain outcomes keep their reservation, and estimated charges reconcile attempt by attempt', async () => {
  const { results } = await buildView(BILLED)
  assert.equal(results.kind, 'live_mode_record')
  assert.deepEqual(results.run.stops.map((s) => s.reason), ['timeout'])
  const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0)
  const retained = results.attempts.filter((a) => a.charge_basis !== 'usage_estimate')
  assert.deepEqual(retained.map((a) => [a.outcome, a.charged_pusd === a.reserved_pusd]), [['http_error', true], ['timeout', true]])
  assert.equal(sum(results.attempts, 'charged_pusd'), results.overall.charged_pusd)
  assert.equal(sum(results.attempts, 'reserved_pusd'), results.overall.reserved_pusd)
  assert.equal(sum(retained, 'charged_pusd'), results.overall.retained_pusd)
  assert.equal(sum(results.models.map((m) => m.total), 'charged_pusd'), results.overall.charged_pusd)
  assert.ok(results.overall.retained_pusd > 0 && results.overall.charged_pusd > results.overall.retained_pusd)
  assert.equal(results.samples.find((s) => s.attempt_ids.length && s.status !== 'completed').outcome, 'uncertain')
})

test('no private path or credential reaches the view', async () => {
  for (const evidence of [COMPLETE, STOPPED, BILLED]) {
    const text = JSON.stringify(await buildView({ ...evidence, plans: PLANS }))
    for (const secret of [tmpdir(), homedir(), CREDENTIAL, 'Bearer ', 'FIREWORKS_API_KEY=']) assert.ok(!text.includes(secret), secret)
  }
})

test('live-run eligibility: both paid drafts are blocked, and no plan is ever shown as approved', async () => {
  const { plans } = await buildView({ ...COMPLETE, plans: PLANS })
  const plan = (name) => plans.find((p) => p.name === name)
  assert.deepEqual(Object.fromEntries(plans.map((p) => [p.name, [p.status, p.unresolved.length]])), {
    'mock-example': ['not_a_live_plan', 0], 'fireworks-t0-first': ['blocked', 6], 'fireworks-t0': ['blocked', 13], 'sglang-mac': ['no_recorded_blocker', 0],
  })
  assert.equal(plan('mock-example').sha256, '18b9673031f19e289e59ef15dc79b2bb711d13bc3de6253fa40493cd16396238')
  assert.equal(plan('fireworks-t0-first').sha256, 'e40df5a4e476d0ee9bace74b1df6f1f1b323371ebdbaa65d4816b7eb2ebbc76b')
  const first = plan('fireworks-t0-first')
  assert.deepEqual([first.planned, first.planned_http, first.max_http_attempts, first.ceiling_pusd, first.max_single_reservation_pusd, first.usage_bound_pusd], [72, 24, 30, 2e12, 660224100000, 5807100000])
  assert.ok(first.unresolved.includes('deepseek-v4p1-flash-spot: auto_reload_is_off is unknown, not confirmed'))
  assert.equal(plan('mock-example').is_loaded_run, false) // the fresh run used a test pilot name, so another digest

  // Declarations marked confirmed (here only in a test's memory) are still not an approval.
  const confirmed = { file: 'confirmed.manifest.json', bytes: Buffer.from(canonical(liveManifest())) }
  const unreadable = [{ file: 'torn.manifest.json', bytes: Buffer.from('{') }, { file: 'pretty.manifest.json', bytes: Buffer.from(JSON.stringify(JSON.parse(PLANS[0].bytes), null, 2)) }]
  const more = (await buildView({ ...COMPLETE, plans: [confirmed, ...unreadable] })).plans
  assert.deepEqual(more.map((p) => p.status), ['no_recorded_blocker', 'unreadable', 'unreadable'])
  assert.match(more[2].problem, /canonical/)
  for (const p of [...plans, ...more]) assert.ok(!['approved', 'eligible', 'ready'].includes(p.status))
})
