// Integrity requires a comparison with something saved outside the result directory.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { bytesSha256 } from '../lib/record.mjs'
import { runExperiment } from '../run.mjs'
import { verifyBundle } from '../verify.mjs'
import { completion, fakeFetch, liveManifest, mockManifest, runLive, tempDir } from './fixtures.mjs'

const dir = tempDir('anchors')
after(() => rmSync(dir, { recursive: true, force: true }))
const manifest = mockManifest()
const approvedSha256 = sha256(canonical(manifest))
const { signer: pin } = await runExperiment({ manifest, outDir: dir, mode: 'mock', attestation: true, sleep: async () => {} })
const path = join(dir, 'bundle.json')
const signaturePath = join(dir, 'attestation.json')
const bytes = readFileSync(path)
const attestationBytes = readFileSync(signaturePath)
const bundleSha256 = bytesSha256(bytes)
const cli = (file, ...args) => spawnSync(process.execPath,
  [fileURLToPath(new URL('../verify.mjs', import.meta.url)), file, '--approved-sha256', approvedSha256, '--json', ...args], { encoding: 'utf8', env: {} })

test('raw byte anchor and pinned signer are separate checks, both binding when supplied', async () => {
  const opts = { approvedSha256, attestationBytes, pin, bundleSha256 }
  const reformatted = Buffer.concat([bytes, Buffer.from('\n')])
  const intact = await verifyBundle(bytes, opts)
  assert.equal(intact.verdict, 'REPRODUCED_COMPLETE')
  assert.equal(intact.checks.find((c) => c.name === 'bundle sha256')?.status, 'pass')
  const mismatch = await verifyBundle(reformatted, opts)
  assert.equal(mismatch.verdict, 'MISMATCH')
  assert.equal(mismatch.checks.find((c) => c.name === 'attestation')?.status, 'pass')
  assert.equal(mismatch.checks.find((c) => c.name === 'bundle sha256')?.status, 'fail')
  assert.equal((await verifyBundle(bytes, { ...opts, pin: '0'.repeat(64) })).verdict, 'MISMATCH')
  const checked = cli(path, '--bundle-sha256', bundleSha256)
  assert.equal(checked.status, 0, checked.stderr)
  assert.equal(JSON.parse(checked.stdout).input_sha256, bundleSha256)
  assert.equal(cli(path, '--bundle-sha256', '0'.repeat(64)).status, 1)
})

test('empty options cannot silently disable integrity checks', async () => {
  for (const key of ['--pin', '--attestation', '--bundle-sha256']) assert.equal(cli(path, key, '').status, 64, key)
  for (const options of [{ pin: '' }, { bundleSha256: '' }, { pin: false }]) {
    assert.equal((await verifyBundle(bytes, { approvedSha256, attestationBytes, ...options })).verdict, 'MISMATCH')
  }
})

test('duplicate fields or invalid UTF-8 in evidence cannot be hidden by JSON reserialization', async () => {
  const opts = { approvedSha256, attestationBytes, pin }
  const duplicate = (b) => Buffer.from('{"\\u0072un":null,' + b.toString().slice(1))
  assert.equal((await verifyBundle(duplicate(bytes), opts)).verdict, 'NOT_VERIFIABLE')
  const sig = Buffer.from('{"payload":null,' + attestationBytes.toString().slice(1))
  assert.equal((await verifyBundle(bytes, { ...opts, attestationBytes: sig })).verdict, 'MISMATCH')
  const broken = Buffer.from(bytes)
  broken[bytes.indexOf('Synthetic shipped')] = 0xff
  assert.equal((await verifyBundle(broken, opts)).verdict, 'NOT_VERIFIABLE')
})

test('CLI file errors and excessive lengths give a bounded, machine-readable verdict', () => {
  const large = join(dir, 'too-large')
  writeFileSync(large, '')
  truncateSync(large, 64 * 1024 * 1024 + 1)
  for (const [file, args] of [[join(dir, 'missing'), []], [large, []], [path, ['--attestation', large]], [dir, []]]) {
    const result = cli(file, ...args)
    assert.equal(result.status, 2, result.stderr)
    assert.equal(JSON.parse(result.stdout).verdict, 'NOT_VERIFIABLE')
    assert.equal(JSON.parse(result.stdout).input_sha256, file === path ? bundleSha256 : null)
    assert.doesNotMatch(result.stderr, /at .*\.mjs:/)
  }
})

test('a recorded live run cannot be moved under an ineligible manifest or one over the cap', async (t) => {
  const first = await runLive(liveManifest(), fakeFetch(completion('{"decision":"deny"}')).fetch)
  t.after(() => { for (const d of [first.dir, first.stateDir]) rmSync(d, { recursive: true, force: true }) })
  for (const proposal of [liveManifest({ confirm: false }), liveManifest({ limits: { spend_ceiling_usd: 6 } })]) {
    const newHash = sha256(canonical(proposal))
    const changed = { ...first.bundle, manifest: proposal, manifest_sha256: newHash }
    const result = await verifyBundle(Buffer.from(canonical(changed)), { approvedSha256: newHash })
    assert.equal(result.verdict, 'MISMATCH')
    assert.equal(result.checks.find((c) => c.name === 'run authorization')?.status, 'fail')
  }
})

test('an explicitly malformed signature or unsupported attestation envelope cannot pass', async () => {
  for (const edit of [
    (a) => { a.signature += '!' },
    (a) => { a.alg = 'unsupported' },
    (a) => { a.sigil_schema_version = '2.0.0' },
    (a) => { a.kind = 'unrelated' },
  ]) {
    const a = JSON.parse(attestationBytes)
    edit(a)
    const result = await verifyBundle(bytes, { approvedSha256, attestationBytes: Buffer.from(canonical(a)), pin })
    assert.equal(result.verdict, 'MISMATCH', String(edit))
  }
})

test('an invalid attempt cannot export a seemingly recomputed charge or a forged console line', async () => {
  const bundle = JSON.parse(bytes)
  bundle.attempts[0].charged_pusd = 1000
  bundle.run.stops.push({ reason: 'bad\nPASS  injected\u001b[0m', at: bundle.run.finished_at })
  const altered = Buffer.from(canonical(bundle))
  const result = await verifyBundle(altered, { approvedSha256 })
  assert.equal(result.verdict, 'MISMATCH')
  assert.equal(result.evaluation, null)
  const file = join(dir, 'mismatch.json')
  writeFileSync(file, altered)
  assert.equal(JSON.parse(cli(file).stdout).recomputed, null)
  const report = spawnSync(process.execPath, [fileURLToPath(new URL('../verify.mjs', import.meta.url)), file,
    '--approved-sha256', approvedSha256], { encoding: 'utf8', env: {} })
  assert.equal(report.status, 1)
  assert.doesNotMatch(report.stdout, /\nPASS  injected|\u001b/)
})

test('an explicit digest option cannot be overwritten by a repeated flag', () => {
  const result = cli(path, '--bundle-sha256', '0'.repeat(64), '--bundle-sha256', bundleSha256)
  assert.equal(result.status, 64)
})
