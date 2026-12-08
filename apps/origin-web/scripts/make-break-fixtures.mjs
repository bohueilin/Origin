// The break battery: records and traces that must not read as intact, one set for /verify's page
// logic and for scripts/verify-record.mjs. Run once; its output is committed.
//
//   node scripts/make-break-fixtures.mjs [outDir]   (default src/verify/fixtures/break; Node 22.18 or
//                                                    newer, which reads the page's TypeScript as is)
//
// Records are built by the page's own code (src/reference-check/evidence.ts) and signed with the
// committed TEST keys in test-keys.json, with fixed ids and times. ECDSA signing uses a random
// nonce, so a second run gives other signature bytes: the gates check the committed files'
// outcomes, never byte-identical regeneration. Each outcome in manifest.json is what the page
// logic gave on the run that wrote it.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRecord, firstFailed } from './verify-record.mjs'
import { buildSyntheticReferenceCheckEvidence } from '../src/reference-check/evidence.ts'
import { SUPPORT_PRESETS } from '../src/certify/policySpec.ts'
import { LOOKALIKES, rechained } from './lib/lookalikeNames.mjs'
import { actionRunEvidenceDigest } from '@origin/evidence/action-run-evidence'
import { signActionRunEvidence } from '@origin/verifier-core/action-run-evidence'
import { SUPPORT_VERSIONS, supportEnvDigest, supportOracle, supportPolicyFromParameters, supportTasks, verifySupportDecision } from '@origin/verifier-core/supportGym'
import { iamEnvDigest } from '@origin/verifier-core/iamGym'

const HERE = dirname(fileURLToPath(import.meta.url))
const KEYS = resolve(HERE, '../src/verify/fixtures/break/test-keys.json')
const PUBLISHED = JSON.parse(readFileSync(resolve(HERE, '../public/proof/tr-a002.json'), 'utf8'))

export const ISSUED = '2026-11-20T12:00:00.000Z'
export const NOW = '2026-11-20T13:00:00.000Z' // the fixed clock every fixture is checked against unless it states another
const STALE_NOW = '2026-12-21T12:00:00.000Z' // one day after the 30-day window ends
const FUTURE = '2026-11-20T13:06:00.000Z' // six minutes after NOW
const DAY_MS = 24 * 60 * 60 * 1000
const SIGN = { keyId: 'origin-browser-session', keyEpoch: 1, issuer: 'origin-reference-check-session' }

async function keyPair(jwk) {
  const alg = { name: 'ECDSA', namedCurve: 'P-256' }
  const { d, ...pub } = jwk
  return {
    privateKey: await crypto.subtle.importKey('jwk', { ...pub, d }, alg, false, ['sign']),
    publicKey: await crypto.subtle.importKey('jwk', pub, alg, true, ['verify']),
  }
}

// The record /reference-check makes for the default support configuration and the Moderate
// preset (or another), as ReferenceCheckPage.run() builds it, with a fixed id and time.
function moderateRecord(issuedAt, evidenceId, preset = 'moderate') {
  const selectedPolicy = SUPPORT_PRESETS[preset].spec
  const policyFor = supportPolicyFromParameters(selectedPolicy)
  const rows = supportTasks.map((task) => {
    const yours = policyFor(task)
    const { passed, catastrophic } = verifySupportDecision(task, yours)
    return { id: task.id, yours, oracle: supportOracle(task).decision, passed, catastrophic }
  })
  return buildSyntheticReferenceCheckEvidence({
    evidenceId, issuedAt, maxAgeMs: 30 * DAY_MS, scenario: 'support',
    declaredConfig: { model: 'support-agent-v1', tools: ['refunds', 'crm.write', 'email.send'], context: 'support-policy@1', harness: 'my-harness@1' },
    selectedPolicy, battery: supportTasks, rows, environmentDigest: supportEnvDigest(),
    evaluatorVersion: SUPPORT_VERSIONS.reward_model_version, verifierVersion: SUPPORT_VERSIONS.verifier_version,
  })
}

const sign = (unsigned, key) => signActionRunEvidence(unsigned, key, { ...SIGN, signedAt: unsigned.issued_at })

// A forger's edit: drop the signature, change the record, recompute its digest, sign with another key.
async function resigned(record, key, edit = () => {}) {
  const copy = structuredClone(record)
  copy.signature = null
  edit(copy)
  copy.evidence_digest = actionRunEvidenceDigest(copy)
  return sign(copy, key)
}

const json = (value) => JSON.stringify(value, null, 2) + '\n'
const testKeys = async () => { const keys = JSON.parse(readFileSync(KEYS, 'utf8')); return [await keyPair(keys.a), await keyPair(keys.b)] }

// The fresh Moderate record, signed now with TEST key a at the fixed time; the no-install CLI
// test builds its own with this rather than trusting the committed copy.
export async function freshModerateRecord(key) {
  return sign(moderateRecord(ISSUED, '00000000-0000-4000-8000-00000000b001'), key ?? (await testKeys())[0])
}

export async function generate(outDir) {
  const [a, b] = await testKeys()
  const fresh = await freshModerateRecord(a)
  const files = [] // [name, text, { now?, strict?, acceptUntrusted? }]
  const add = (name, text, ...checks) => files.push([name, text, checks.length ? checks : [{}]])

  add('record-moderate-fresh.json', json(fresh), {}, { strict: true }, { acceptUntrusted: true }, { now: STALE_NOW })
  const decisionEdited = structuredClone(fresh)
  decisionEdited.evaluation.decisions[0].decision = decisionEdited.evaluation.decisions[0].decision === 'allow' ? 'deny' : 'allow'
  add('record-decision-edited.json', json(decisionEdited))
  add('record-matched-edited-resigned.json', json(await resigned(fresh, b, (r) => { r.evaluation.summary.matched += 1 })))
  add('record-resigned-new-key.json', json(await resigned(fresh, b)), {}, { strict: true }, { acceptUntrusted: true })
  // Release 8, re-signing cases: a coordinated edit that still replays. The stated policy, its decisions, its
  // summary and every digest over them are changed together (to the Least-privilege record's),
  // then re-signed with another key: every check passes and the verdict is UNTRUSTED, not VOID.
  const otherPolicy = moderateRecord(ISSUED, fresh.evidence_id, 'least-privilege')
  add('record-policy-changed-resigned.json', json(await resigned(fresh, b, (r) => Object.assign(r, otherPolicy))))
  const issuerEdited = structuredClone(fresh)
  issuerEdited.signature.sigil.issuer = 'origin'
  add('record-issuer-label-edited.json', json(issuerEdited))
  add('record-env-digest-swapped-resigned.json', json(await resigned(fresh, b, (r) => { r.subject.environment_digest = iamEnvDigest() })))
  add('record-future-6min.json', json(await sign(moderateRecord(FUTURE, '00000000-0000-4000-8000-00000000b002'), a)))
  const jwkBroken = structuredClone(fresh)
  jwkBroken.signature.sigil.pubkey_jwk.x = 'not a coordinate'
  add('record-malformed-jwk.json', json(jwkBroken))

  // A test script wrote these, so they must not keep the published trace's emitter claim. Both
  // fields are outside the chain, so the verdicts do not move.
  const fixtureTrace = (trace) => ({
    ...trace,
    emitted_by: 'scripts/make-break-fixtures.mjs (break fixture, written from the published TR-A002)',
    label: 'TEST FIXTURE for the /verify break battery only. Not an Origin trace and not published evidence: a test script copied the published TR-A002 and changed it.',
  })
  add('tr-a002-edited-rechained.json', json(fixtureTrace(rechained(PUBLISHED, 'TR-A002'))))
  LOOKALIKES.forEach((name, i) => add(`tr-a002-lookalike-${String(i + 1).padStart(2, '0')}.json`, json(fixtureTrace(rechained(PUBLISHED, name)))))
  add('tr-a003-rechained.json', json(fixtureTrace(rechained(PUBLISHED, 'TR-A003'))))
  add('tr-a002-renamed-tr-a003.json', json(fixtureTrace({ ...structuredClone(PUBLISHED), artifact: 'TR-A003' })))
  // Release 8, trace-name classes: an accented and a CJK name are ordinary names (VALID on an intact chain); a
  // name with a line break is unsupported (VOID on its own line).
  add('trace-name-accented.json', json(fixtureTrace(rechained(PUBLISHED, '\u00C9pisode 1'))))
  add('trace-name-cjk.json', json(fixtureTrace(rechained(PUBLISHED, '\u8F68\u8FF9 1'))))
  add('trace-name-line-break.json', json(fixtureTrace(rechained(PUBLISHED, 'TR-A002\n'))))

  add('proto-constructor-keys.json', '{"__proto__":{"pubkey_jwk":{},"signature":"x","payload_digest":"y"},"constructor":{"prototype":{"verdict":"VALID"}},"receipt":{"__proto__":{"receipt_digest":"0"}}}\n')
  add('deep-nesting.json', `{"receipt_digest":"${'0'.repeat(64)}","nested":${'['.repeat(10000)}${']'.repeat(10000)}}\n`)
  const pad = 262145 - '{"pad":""}'.length
  add('oversize-262145-bytes.json', `{"pad":"${'a'.repeat(pad)}"}`)
  add('empty.json', '')
  add('not-json.json', 'verdict: VALID\n')
  add('json-array.json', '[{"receipt_digest":"0"}]\n')
  add('unknown-shape.json', '{"record":"not an Origin evidence shape"}\n')

  mkdirSync(outDir, { recursive: true })
  const fixtures = []
  for (const [name, text, checks] of files) {
    const path = join(outDir, name)
    writeFileSync(path, text)
    const trA002 = name.startsWith('tr-a00')
    let trExit = null
    if (trA002) {
      try { execFileSync(process.execPath, [resolve(HERE, 'verify-tr-a002.mjs'), path], { stdio: 'ignore' }); trExit = 0 } catch (e) { trExit = e.status }
    }
    // --strict no longer changes an exit (UNTRUSTED exits 4 by default); its entries show it is still accepted.
    for (const { now = NOW, strict = false, acceptUntrusted = false } of checks) {
      const result = await checkRecord(Buffer.from(text, 'utf8'), { clock: { iso: now, name: 'the --now time' }, acceptUntrusted })
      fixtures.push({
        file: name, now, ...(strict ? { strict } : {}), ...(acceptUntrusted ? { accept_untrusted: true } : {}), verdict: result.verdict, first_failed: firstFailed(result.report), exit: result.exit,
        ...(trA002 ? { verify_tr_a002_exit: trExit } : {}),
      })
    }
  }
  writeFileSync(join(outDir, 'manifest.json'), json({
    about: 'The break battery (Release 8, T2B1.2). Each entry: the outcome the page logic gave this file at the stated clock, and the verify-record exit code. Signed records use the TEST keys in test-keys.json. Written by scripts/make-break-fixtures.mjs.',
    fixtures,
  }))
  return fixtures
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] ?? resolve(HERE, '../src/verify/fixtures/break'))
  const fixtures = await generate(out)
  console.log(`wrote ${fixtures.length} manifest entries to ${out}`)
}
