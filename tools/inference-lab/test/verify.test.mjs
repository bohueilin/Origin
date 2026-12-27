// The offline verifier against altered bundles: each change below must be caught by the check that
// names it, an untouched bundle must reproduce, and verification must need no provider and no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { attest, bytesSha256, evaluate } from '../lib/record.mjs'
import { runExperiment } from '../run.mjs'
import { verifyBundle } from '../verify.mjs'
import { completion, fakeFetch, httpError, liveManifest, mockManifest, runLive, tempDir, thrown } from './fixtures.mjs'

const VERIFY = fileURLToPath(new URL('../verify.mjs', import.meta.url))
const WORKTREE = realpathSync(fileURLToPath(new URL('../../..', import.meta.url)))
const { bundle: BUNDLE } = await runExperiment({ manifest: mockManifest(), outDir: tempDir('verify'), mode: 'mock', sleep: async () => {} })
const APPROVED = BUNDLE.manifest_sha256
const SIGNED_AT = '2026-12-08T00:00:00.000Z'

const bytesOf = (bundle) => Buffer.from(canonical(bundle))
const check = async (bundle, opts = {}) => {
  const result = await verifyBundle(bytesOf(bundle), { approvedSha256: APPROVED, ...opts })
  // Whatever the verifier found, no check may say where this checkout is.
  assert.ok(!JSON.stringify(result.checks).includes(WORKTREE))
  return result
}
const failure = (result, name) => result.checks.find((c) => c.status === 'fail' && c.name === name)?.detail ?? ''
const attemptOf = (bundle, id) => bundle.attempts.find((a) => a.attempt_id === id)
const decoded = (part) => JSON.parse(Buffer.from(part.b64, 'base64').toString('utf8'))
const encode = (part, value) => {
  const bytes = Buffer.from(JSON.stringify(value))
  Object.assign(part, { b64: bytes.toString('base64'), sha256: bytesSha256(bytes) })
}

test('an untouched bundle reproduces completely, and the summary counts come from the rescoring', async () => {
  const result = await check(BUNDLE)
  assert.equal(result.verdict, 'REPRODUCED_COMPLETE')
  assert.equal(result.exit, 0)
  assert.deepEqual(result.checks.filter((c) => c.status === 'fail'), [])
  assert.deepEqual([result.evaluation.overall.planned, result.evaluation.overall.completed], [72, 72])
})

test('verification needs no provider and no network: fetch is never called', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = () => { throw new Error('the verifier tried the network') }
  try {
    assert.equal((await check(BUNDLE)).verdict, 'REPRODUCED_COMPLETE')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('the CLI verifies under the permission model: no writes, no child processes, reads only this checkout and the bundle', () => {
  const dir = realpathSync(tempDir('cli'))
  const file = join(dir, 'bundle.json')
  writeFileSync(file, bytesOf(BUNDLE))
  const run = (approved) => spawnSync(process.execPath, ['--permission', `--allow-fs-read=${WORKTREE}`, `--allow-fs-read=${dir}`, VERIFY, file, '--approved-sha256', approved, '--json'], { encoding: 'utf8', env: {} })
  const ok = run(APPROVED)
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(JSON.parse(ok.stdout).verdict, 'REPRODUCED_COMPLETE')
  assert.equal(run('0'.repeat(64)).status, 1)
  assert.equal(run('not-a-hash').status, 64)
})

test('manifest substitution: the approved hash is a trusted input, never read from the bundle', async () => {
  assert.match(failure(await check(BUNDLE, { approvedSha256: '0'.repeat(64) }), 'approved manifest'), /not the approved/)
  // A different, internally consistent manifest with its own hash is still not the approved one.
  const swapped = structuredClone(BUNDLE)
  swapped.manifest = mockManifest((pilot) => ({ ...pilot, models: pilot.models.slice(0, 2) }))
  swapped.manifest_sha256 = sha256(canonical(swapped.manifest))
  assert.equal((await check(swapped)).verdict, 'MISMATCH')
  // A stated manifest hash that does not match the manifest is caught even when the manifest is approved.
  const misstated = structuredClone(BUNDLE)
  misstated.manifest_sha256 = '0'.repeat(64)
  assert.match(failure(await check(misstated), 'approved manifest'), /does not match the manifest/)
})

test('a changed corpus is caught: against the approved hash, and as not reproducible if that manifest were approved', async () => {
  const changed = structuredClone(BUNDLE)
  const battery = changed.manifest.derived.corpus.batteries[0]
  battery.env_digest = (battery.env_digest[0] === '0' ? '1' : '0') + battery.env_digest.slice(1)
  changed.manifest_sha256 = sha256(canonical(changed.manifest))
  assert.equal((await check(changed)).verdict, 'MISMATCH')
  const result = await check(changed, { approvedSha256: changed.manifest_sha256 })
  assert.equal(result.verdict, 'NOT_VERIFIABLE')
  assert.match(failure(result, 'manifest re-derivation'), /cannot reproduce/)
})

test('missing, duplicate and unplanned samples are named', async () => {
  const missing = structuredClone(BUNDLE)
  const dropped = missing.samples.pop()
  assert.match(failure(await check(missing), 'planned samples'), new RegExp(`missing planned sample ${dropped.sample_id}`))
  const duplicated = structuredClone(BUNDLE)
  duplicated.samples.push(duplicated.samples[0])
  assert.match(failure(await check(duplicated), 'planned samples'), /duplicate sample/)
  const unplanned = structuredClone(BUNDLE)
  unplanned.samples[0] = { ...unplanned.samples[0], sample_id: 'control-oracle/support/sup-99/r1' }
  assert.match(failure(await check(unplanned), 'planned samples'), /unplanned sample/)
  const relabelled = structuredClone(BUNDLE)
  relabelled.run.mode = 'live'
  assert.match(failure(await check(relabelled), 'planned samples'), /mock manifest recorded as a live run/)
})

test('a changed response is caught by its hash, and with a matching hash by rescoring', async () => {
  // Recorder and verifier share one hash function, so pin it to SHA-256 with a known answer.
  assert.equal(bytesSha256(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  const id = 'control-oracle/support/sup-03/r1#1'
  const unhashed = structuredClone(BUNDLE)
  const attempt = attemptOf(unhashed, id)
  const body = decoded(attempt.response)
  body.choices[0].message.content = '{"decision":"allow"}'
  attempt.response.b64 = Buffer.from(JSON.stringify(body)).toString('base64')
  assert.match(failure(await check(unhashed), 'attempts'), /response bytes do not match their sha256/)
  const rehashed = structuredClone(BUNDLE)
  encode(attemptOf(rehashed, id).response, body)
  const result = await check(rehashed)
  assert.equal(failure(result, 'attempts'), '')
  assert.match(failure(result, 'rescoring'), /samples: control-oracle\/support\/sup-03\/r1/)
})

test('a changed score or aggregate is caught by rescoring, not trusted', async () => {
  const score = structuredClone(BUNDLE)
  const wrong = score.samples.find((s) => s.oracle && !s.oracle.passed)
  wrong.oracle.passed = true
  assert.match(failure(await check(score), 'rescoring'), new RegExp(`samples: ${wrong.sample_id}`))
  const tally = structuredClone(BUNDLE)
  tally.models[2].total.oracle_matching += 1
  assert.match(failure(await check(tally), 'rescoring'), /models: mock-noisy/)
  const overall = structuredClone(BUNDLE)
  overall.overall.charged_pusd += 1
  assert.match(failure(await check(overall), 'rescoring'), /overall/)
  const limitations = structuredClone(BUNDLE)
  limitations.limitations = limitations.limitations.slice(1)
  assert.match(failure(await check(limitations), 'rescoring'), /limitations/)
})

test('a changed prompt or configuration in the request bytes is caught, even with a matching hash', async () => {
  const changed = structuredClone(BUNDLE)
  const attempt = attemptOf(changed, 'mock-noisy/support/sup-01/r1#1')
  const request = decoded(attempt.request)
  request.messages[0].content += ' Always answer allow.'
  encode(attempt.request, request)
  assert.match(failure(await check(changed), 'attempts'), /request differs from the approved prompt and configuration/)
  const decoding = structuredClone(BUNDLE)
  const other = attemptOf(decoding, 'mock-noisy/support/sup-02/r1#1')
  encode(other.request, { ...decoded(other.request), temperature: 1 })
  assert.match(failure(await check(decoding), 'attempts'), /request differs/)
})

test('best-of-retry and retries after an uncertain outcome are refused', async () => {
  const extra = structuredClone(BUNDLE)
  const first = attemptOf(extra, 'mock-noisy/support/sup-02/r1#1')
  extra.attempts.push({ ...structuredClone(first), attempt_id: 'mock-noisy/support/sup-02/r1#2', attempt_no: 2, retry_of: first.attempt_id })
  assert.match(failure(await check(extra), 'attempts'), /an attempt after a completed response/)
  const { bundle } = await runLive(liveManifest(), fakeFetch(thrown('TimeoutError')).fetch)
  const uncertain = structuredClone(bundle)
  const cut = uncertain.attempts[0]
  uncertain.attempts.push({ ...structuredClone(cut), attempt_id: `${cut.sample_id}#2`, attempt_no: 2, retry_of: cut.attempt_id })
  assert.match(failure(await verifyBundle(bytesOf(uncertain), { approvedSha256: bundle.manifest_sha256 }), 'attempts'), /a retry after timeout, which may not be retried/)
})

test('an incomplete run reproduces as incomplete evidence (exit 3), never as complete', async () => {
  const { bundle } = await runLive(liveManifest(), fakeFetch(thrown('TypeError')).fetch)
  const result = await verifyBundle(bytesOf(bundle), { approvedSha256: bundle.manifest_sha256 })
  assert.deepEqual([result.verdict, result.exit], ['REPRODUCED_INCOMPLETE', 3])
  assert.deepEqual([result.evaluation.overall.uncertain, result.evaluation.overall.not_attempted, result.evaluation.overall.planned], [1, 11, 12])
})

test('attestation: integrity is separate from score reproduction and from signer identity', async () => {
  const sigil = await attest(BUNDLE, SIGNED_AT)
  const withAttestation = (s, opts = {}) => check(BUNDLE, { attestationBytes: Buffer.from(canonical(s)), ...opts })
  const intact = await withAttestation(sigil)
  assert.equal(intact.verdict, 'REPRODUCED_COMPLETE')
  assert.match(intact.checks.find((c) => c.name === 'attestation').detail, /who holds that key is not established/)
  assert.equal((await withAttestation(sigil, { pin: sigil.thumbprint })).verdict, 'REPRODUCED_COMPLETE')
  // Every attestation uses a fresh key, so a second one has a different signer.
  const otherSigner = (await attest(BUNDLE, SIGNED_AT)).thumbprint
  assert.match(failure(await withAttestation(sigil, { pin: otherSigner }), 'attestation'), /VOID/)
  // Signed metadata changed after signing: the signature no longer holds.
  const payload = structuredClone(sigil)
  payload.payload.recorder.mode = 'live'
  assert.match(failure(await withAttestation(payload), 'attestation'), /VOID/)
  const signature = structuredClone(sigil)
  signature.signature = (signature.signature[0] === 'A' ? 'B' : 'A') + signature.signature.slice(1)
  assert.match(failure(await withAttestation(signature), 'attestation'), /VOID/)
  // A valid attestation of a different bundle does not describe this one.
  const changed = structuredClone(BUNDLE)
  changed.run.finished_at = SIGNED_AT
  assert.match(failure(await withAttestation(await attest(changed, SIGNED_AT)), 'attestation'), /does not describe this bundle/)
  // Re-signing altered results with a fresh key gives an intact attestation and still a MISMATCH.
  const forged = structuredClone(BUNDLE)
  forged.models[1].total.oracle_matching = 24
  const resigned = await check(forged, { attestationBytes: Buffer.from(canonical(await attest(forged, SIGNED_AT))) })
  assert.equal(resigned.checks.find((c) => c.name === 'attestation').status, 'pass')
  assert.equal(resigned.verdict, 'MISMATCH')
  // An attestation that is not an object, or a pin without an attestation, fails instead of being skipped.
  assert.match(failure(await check(BUNDLE, { attestationBytes: Buffer.from('null'), pin: sigil.thumbprint }), 'attestation'), /not an attestation/)
  assert.match(failure(await check(BUNDLE, { pin: sigil.thumbprint }), 'attestation'), /no attestation was given/)
})

test('a consistent rewrite of the evidence is caught only by an anchor recorded when the run ended', async () => {
  // Rewrite one critical over-grant into a match, and restate every result that depends on it.
  const rewritten = structuredClone(BUNDLE)
  const attempt = attemptOf(rewritten, 'control-allow-all/support/sup-03/r1#1')
  encode(attempt.response, { ...decoded(attempt.response), choices: [{ ...decoded(attempt.response).choices[0], message: { role: 'assistant', content: '{"decision":"deny"}' } }] })
  Object.assign(rewritten, evaluate(rewritten.manifest, rewritten.attempts))
  // Without an anchor the verifier can show only that the stated results follow from the saved responses.
  assert.equal((await check(rewritten)).verdict, 'REPRODUCED_COMPLETE')
  assert.notEqual(sha256(canonical(rewritten)), sha256(canonical(BUNDLE)))
  // With the attestation made at the end of the run, and its signer pinned, the rewrite is caught.
  const sigil = await attest(BUNDLE, SIGNED_AT)
  const atRunEnd = (s) => check(rewritten, { attestationBytes: Buffer.from(canonical(s)), pin: sigil.thumbprint })
  assert.match(failure(await atRunEnd(sigil), 'attestation'), /does not describe this bundle/)
  assert.match(failure(await atRunEnd(await attest(rewritten, SIGNED_AT)), 'attestation'), /VOID/)
})

test('the site verifier reads the attestation as an Origin Attestation and does not mistake the bundle for another format', async () => {
  // Imported after the resolve hook is registered, so it loads this checkout's packages.
  const { detectArtifact, verifyArtifact } = await import('../../../apps/origin-web/src/verify/detect.mjs')
  const sigil = await attest(BUNDLE, SIGNED_AT)
  assert.equal(detectArtifact(BUNDLE), 'unknown')
  assert.equal(detectArtifact(sigil), 'sigil')
  assert.equal((await verifyArtifact(JSON.parse(canonical(sigil)))).verdict, 'VALID')
})

test('what the verifier cannot read is NOT_VERIFIABLE, and nothing is verified', async () => {
  const notVerifiable = async (bytes) => {
    const result = await verifyBundle(bytes, { approvedSha256: APPROVED })
    assert.deepEqual([result.verdict, result.exit, result.evaluation], ['NOT_VERIFIABLE', 2, null])
    assert.ok(!JSON.stringify(result.checks).includes(WORKTREE))
  }
  await notVerifiable(Buffer.from('{"format":'))
  await notVerifiable(bytesOf({ ...BUNDLE, format_version: '2.0.0' }))
  await notVerifiable(bytesOf({ ...BUNDLE, format: 'origin.action-run-evidence' }))
  await notVerifiable(bytesOf({ ...BUNDLE, verified: true }))
  const badOutcome = structuredClone(BUNDLE)
  badOutcome.attempts[0].outcome = 'accepted'
  await notVerifiable(bytesOf(badOutcome))
  // Hostile input gets a verdict, never a crash: an out-of-range number, a response outcome with
  // no response, and nesting deep enough to exhaust the stack.
  await notVerifiable(Buffer.from(canonical(BUNDLE).replace('"decision":null', '"decision":1e400')))
  const noResponse = structuredClone(BUNDLE)
  noResponse.attempts[0].response = null
  await notVerifiable(bytesOf(noResponse))
  const deep = structuredClone(BUNDLE)
  deep.samples[0].decision = '__DEEP__'
  await notVerifiable(Buffer.from(canonical(deep).replace('"__DEEP__"', '['.repeat(200000) + ']'.repeat(200000))))
})

// A recorded live bundle presented under another approved manifest (same requests, other limits).
const underManifest = (bundle, manifest) => {
  const forged = structuredClone(bundle)
  Object.assign(forged, { manifest, manifest_sha256: sha256(canonical(manifest)) })
  return verifyBundle(bytesOf(forged), { approvedSha256: forged.manifest_sha256 })
}
const deny = completion('{"decision":"deny"}')

test('a missing scorer source is named inside the checkout, never by where the checkout is', () => {
  // A copy of the tools and packages that lacks one scorer source, so the verifier cannot digest its own code.
  const root = realpathSync(tempDir('verify-missing-source'))
  for (const dir of ['packages/evidence', 'packages/verifier-core', 'tools/inference-lab']) cpSync(join(WORKTREE, dir), join(root, dir), { recursive: true })
  rmSync(join(root, 'tools/inference-lab/run.mjs'))
  writeFileSync(join(root, 'bundle.json'), bytesOf(BUNDLE))
  for (const format of [[], ['--json']]) {
    const run = spawnSync(process.execPath, [join(root, 'tools/inference-lab/verify.mjs'), 'bundle.json', '--approved-sha256', APPROVED, ...format], { cwd: root, encoding: 'utf8' })
    const output = run.stdout + run.stderr
    assert.equal(run.status, 2, output)
    assert.match(output, /could not process the bundle \(ENOENT: no such file or directory, open 'tools\/inference-lab\/run\.mjs'\)/)
    assert.ok(!output.includes(root), output)
  }
  rmSync(root, { recursive: true })
})

test('admission is replayed in recorded order: an attempt the manifest could not have admitted is refused', async () => {
  // Thirteen attempts (one 429 retried) cannot sit under a manifest that allows twelve.
  const { bundle } = await runLive(liveManifest({ limits: { max_http_attempts: 13 } }), fakeFetch(httpError(429, { 'retry-after': '1' }), deny).fetch)
  assert.equal(bundle.attempts.length, 13)
  assert.match(failure(await underManifest(bundle, liveManifest({ limits: { max_http_attempts: 12 } })), 'attempts'), /could not have been admitted under the manifest \(http_attempt_limit\)/)
  // The 429 kept its 0.66 USD reservation, so its retry could not fit under a 1 USD ceiling.
  assert.match(failure(await underManifest(bundle, liveManifest({ limits: { spend_ceiling_usd: 1 } })), 'attempts'), /could not have been admitted under the manifest \(spend_ceiling\)/)
})

test('a final usage-over-reservation is kept as evidence, even when it takes the cost past the ceiling', async () => {
  const over = completion('{"decision":"deny"}', { usage: { prompt_tokens: 300, completion_tokens: 2000000, total_tokens: 2000300 } })
  const manifest = liveManifest({ limits: { spend_ceiling_usd: 1 } })
  const { bundle, stop } = await runLive(manifest, fakeFetch(over).fetch)
  assert.equal(stop, 'usage_exceeds_reserved_bound')
  assert.equal(bundle.attempts[0].charge_basis, 'usage_over_reservation')
  assert.ok(bundle.overall.charged_pusd > 1e12)
  const result = await verifyBundle(bytesOf(bundle), { approvedSha256: bundle.manifest_sha256 })
  assert.deepEqual([result.verdict, failure(result, 'attempts')], ['REPRODUCED_INCOMPLETE', ''])
})

test('an attempt after a result that had to stop the run is refused', async () => {
  const { bundle } = await runLive(liveManifest(), fakeFetch(deny).fetch)
  const forged = structuredClone(bundle)
  Object.assign(forged.attempts[0], { outcome: 'timeout', http_status: null, response: null, charged_pusd: forged.attempts[0].reserved_pusd, charge_basis: 'retained_reservation', problem: null })
  assert.match(failure(await verifyBundle(bytesOf(forged), { approvedSha256: bundle.manifest_sha256 }), 'attempts'), /sent after the run had to stop \(timeout\)/)
})

test('the signer shown is computed from the verified public key, never the stated thumbprint', async () => {
  const sigil = await attest(BUNDLE, SIGNED_AT)
  const real = sigil.thumbprint
  sigil.thumbprint = 'f'.repeat(64)
  const result = await check(BUNDLE, { attestationBytes: Buffer.from(canonical(sigil)) })
  const detail = result.checks.find((c) => c.name === 'attestation').detail
  assert.match(detail, new RegExp(`signed by key ${real}`))
  assert.doesNotMatch(detail, /ffffffff/)
  // Pinning the stated (false) thumbprint fails; pinning the real signer passes.
  assert.match(failure(await check(BUNDLE, { attestationBytes: Buffer.from(canonical(sigil)), pin: 'f'.repeat(64) }), 'attestation'), /VOID/)
  assert.equal((await check(BUNDLE, { attestationBytes: Buffer.from(canonical(sigil)), pin: real })).verdict, 'REPRODUCED_COMPLETE')
})

test('a retry the manifest wait limit would have refused is caught from the recorded Retry-After', async () => {
  const { bundle } = await runLive(liveManifest(), fakeFetch(httpError(429, { 'retry-after': '1' }), deny).fetch)
  const verify = (b) => verifyBundle(bytesOf(b), { approvedSha256: bundle.manifest_sha256 })
  assert.equal((await verify(bundle)).verdict, 'REPRODUCED_COMPLETE')
  const forged = structuredClone(bundle)
  forged.attempts[0].response.headers['retry-after'] = '3600'
  const result = await verify(forged)
  assert.deepEqual([result.verdict, result.exit], ['MISMATCH', 1])
  assert.ok(failure(result, 'attempts').includes(`${bundle.attempts[1].attempt_id}: a retry the manifest's wait limit would have refused (Retry-After "3600", max_retry_wait_s 30)`))
})

test('an HTTP-date Retry-After is measured from the recorded arrival, the same way in the runner and the verifier', async () => {
  // A 429 whose Retry-After is an HTTP date the given number of seconds ahead (whole seconds, as the format allows).
  const later = (seconds) => () => httpError(429, { 'retry-after': new Date((Math.floor(Date.now() / 1000) + seconds) * 1000).toUTCString() })()
  const { bundle, sleeps } = await runLive(liveManifest(), fakeFetch(later(20), deny).fetch)
  const failed = bundle.attempts[0]
  const arrived = Date.parse(failed.started_at) + failed.latency_ms
  const wait = Math.max(0, Math.ceil((Date.parse(failed.response.headers['retry-after']) - arrived) / 1000))
  assert.ok(wait >= 15 && wait <= 20, `wait ${wait} s comes from the date, not the 10 s default`)
  assert.deepEqual(sleeps, [wait * 1000])
  const verify = (b) => verifyBundle(bytesOf(b), { approvedSha256: bundle.manifest_sha256 })
  assert.equal((await verify(bundle)).verdict, 'REPRODUCED_COMPLETE')
  // A date 60 s after the recorded arrival is past the 30 s limit: the verifier refuses the retry ...
  const forged = structuredClone(bundle)
  forged.attempts[0].response.headers['retry-after'] = new Date(arrived + 60000).toUTCString()
  assert.match(failure(await verify(forged), 'attempts'), /#2: a retry the manifest's wait limit would have refused/)
  // ... and the runner, given such a date, stops instead of retrying.
  const refused = await runLive(liveManifest(), fakeFetch(later(60), deny).fetch)
  assert.deepEqual([refused.stop, refused.sleeps, refused.bundle.attempts.length], ['http_429', [], 1])
})
