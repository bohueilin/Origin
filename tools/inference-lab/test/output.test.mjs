import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { refuseInsideRepo, runExperiment } from '../run.mjs'
import { CREDENTIAL, completion, fakeFetch, liveManifest, runLive, tempDir } from './fixtures.mjs'

const deny = completion('{"decision":"deny"}')
function scratch(t) {
  const root = tempDir('output')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('check the nearest existing ancestor for repository aliases before creating output', (t) => {
  const root = scratch(t)
  const alias = join(root, 'alias')
  symlinkSync(fileURLToPath(new URL('../', import.meta.url)), alias, 'dir')
  assert.throws(() => refuseInsideRepo(join(alias, 'missing', 'manifest.json')), /inside this repository/)
})

test('a refused output cannot claim an approval, replace earlier evidence or alter a linked file', async (t) => {
  for (const filename of ['bundle.json', 'attestation.json', 'journal.jsonl']) {
    const root = scratch(t)
    const stateDir = join(root, 'state')
    const target = join(root, 'keep')
    writeFileSync(target, 'original')
    symlinkSync(target, join(root, filename))
    const fake = fakeFetch(deny)
    await assert.rejects(runLive(liveManifest(), fake.fetch, { stateDir, outDir: root }), /already|exists/)
    assert.equal(fake.calls.length, 0)
    assert.equal(readFileSync(target, 'utf8'), 'original')
    assert.equal(existsSync(stateDir), false)
    assert.equal(existsSync(join(root, 'run.lock')), false)
  }
})

test('the JS entry point also requires an exact approval and validated plan before any effect', async (t) => {
  const root = scratch(t)
  const fake = fakeFetch(deny)
  const manifest = liveManifest()
  const opts = {
    manifest, env: { FIREWORKS_API_KEY: CREDENTIAL }, mode: 'live', approveSpendUsd: 5,
    stateDir: join(root, 'state'), outDir: join(root, 'out'), fetchImpl: fake.fetch,
  }
  await assert.rejects(runExperiment(opts), /approved.*sha256/)
  await assert.rejects(runExperiment({ ...opts, approvedSha256: 'a'.repeat(64) }), /approved.*sha256/)
  manifest.derived.planned_samples.pop()
  await assert.rejects(runExperiment({ ...opts, approvedSha256: sha256(canonical(manifest)) }), /re-derive/)
  assert.equal(fake.calls.length, 0)
  assert.equal(existsSync(opts.outDir), false)
  assert.equal(existsSync(opts.stateDir), false)
})

test('an asynchronous caller cannot mutate the approved pilot after its first send', async (t) => {
  const manifest = liveManifest()
  const original = sha256(canonical(manifest))
  const root = scratch(t)
  const fake = fakeFetch(() => {
    manifest.inputs.pilot.models[0].tier = 'standard'
    manifest.derived.planned_samples.length = 0
    return deny()
  })
  const { bundle } = await runLive(manifest, fake.fetch, { outDir: join(root, 'run'), stateDir: join(root, 'state') })
  assert.equal(fake.calls.length, 12)
  assert.ok(fake.calls.every((call) => call.body.service_tier === 'spot'))
  assert.equal(bundle.manifest_sha256, original)
})

test('a crash between bundle and attestation publication only seals matching bytes', async (t) => {
  const root = scratch(t)
  const options = { stateDir: join(root, 'state'), outDir: join(root, 'run') }
  const manifest = liveManifest()
  const first = await runLive(manifest, fakeFetch(deny).fetch, options)
  const path = join(first.dir, 'bundle.json')
  const journal = join(first.dir, 'journal.jsonl')
  const original = readFileSync(path)
  const before = readFileSync(journal)
  const fake = fakeFetch(deny)
  const finish = () => runLive(manifest, fake.fetch, { ...options, resume: true, attestation: true })
  writeFileSync(path, Buffer.concat([original, Buffer.from('\n')]))
  await assert.rejects(finish(), /published bundle differs/)
  assert.equal(existsSync(join(first.dir, 'attestation.json')), false)
  writeFileSync(path, original)
  const final = await finish()
  assert.equal(final.signer.length, 64)
  assert.deepEqual(readFileSync(path), original)
  assert.deepEqual(readFileSync(journal), before)
  await assert.rejects(finish(), /already|finished/)
  assert.equal(fake.calls.length, 0)
})

test('transport refuses to preserve a credential echoed in a response body or kept header', async (t) => {
  for (const response of [
    () => new Response('withheld ' + CREDENTIAL, { status: 403 }),
    () => new Response(JSON.stringify({ model: CREDENTIAL }).replace(CREDENTIAL, '\\u0069' + CREDENTIAL.slice(1))),
    () => new Response(JSON.stringify({ error: { detail: [CREDENTIAL] } }).replace(CREDENTIAL, '\\u0069' + CREDENTIAL.slice(1)), { status: 403 }),
    () => new Response('{"' + '\\u0069' + CREDENTIAL.slice(1) + '":true,"a":2,"a":3}'),
    () => new Response('{}', { status: 503, headers: { 'x-request-id': '\\u0069' + CREDENTIAL.slice(1) } }),
    () => new Response('{}', { status: 429, headers: { 'x-request-id': CREDENTIAL } }),
    () => Response.json({ model: CREDENTIAL, usage: { prompt_tokens: 20, completion_tokens: 10 } }),
  ]) {
    const root = scratch(t)
    const fake = fakeFetch(response, deny)
    const run = await runLive(liveManifest(), fake.fetch, { outDir: join(root, 'run'), stateDir: join(root, 'state'), attestation: true })
    assert.equal(fake.calls.length, 1)
    assert.equal(run.stop, 'credential_echo')
    assert.equal(run.bundle.attempts[0].response, null)
    assert.equal(run.bundle.attempts[0].charged_pusd, run.bundle.attempts[0].reserved_pusd)
    for (const file of ['journal.jsonl', 'bundle.json', 'attestation.json']) assert.ok(!readFileSync(join(run.dir, file), 'utf8').includes(CREDENTIAL))
    const { verifyBundle } = await import('../verify.mjs')
    const result = await verifyBundle(Buffer.from(canonical(run.bundle)), { approvedSha256: run.bundle.manifest_sha256 })
    assert.equal(result.verdict, 'REPRODUCED_INCOMPLETE')
  }
})

test('zero meters on nonempty output stop before another send and keep the reservation', async (t) => {
  for (const usage of [{ prompt_tokens: 0, completion_tokens: 7 }, { prompt_tokens: 300, completion_tokens: 0 }]) {
    const root = scratch(t)
    const fake = fakeFetch(completion('{"decision":"deny"}', { usage }), deny)
    const run = await runLive(liveManifest(), fake.fetch, { outDir: join(root, 'run'), stateDir: join(root, 'state') })
    assert.equal(run.stop, 'usage_invalid')
    assert.equal(fake.calls.length, 1)
    const [attempt] = run.bundle.attempts
    assert.ok(attempt.charged_pusd > 0)
    assert.equal(attempt.charged_pusd, attempt.reserved_pusd)
    const { verifyBundle } = await import('../verify.mjs')
    const result = await verifyBundle(Buffer.from(canonical(run.bundle)), { approvedSha256: run.bundle.manifest_sha256 })
    assert.equal(result.verdict, 'REPRODUCED_INCOMPLETE')
  }
})

test('a streamed response past the capture limit is canceled, retained as uncertain and never retried', async (t) => {
  const root = scratch(t)
  let canceled = false
  let chunks = 0
  const fake = fakeFetch(() => new Response(new ReadableStream({
    pull(controller) {
      if (++chunks > 32) controller.close()
      else controller.enqueue(new Uint8Array(16384))
    },
    cancel() { canceled = true },
  }), { status: 503 }), deny)
  const run = await runLive(liveManifest(), fake.fetch, { outDir: join(root, 'run'), stateDir: join(root, 'state') })
  assert.equal(run.stop, 'response_too_large')
  assert.equal(canceled, true)
  assert.equal(fake.calls.length, 1)
  assert.equal(run.bundle.overall.uncertain, 1)
  const { verifyBundle } = await import('../verify.mjs')
  const result = await verifyBundle(Buffer.from(canonical(run.bundle)), { approvedSha256: run.bundle.manifest_sha256 })
  assert.equal(result.verdict, 'REPRODUCED_INCOMPLETE')
})
