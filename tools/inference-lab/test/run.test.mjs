// The host loop against a fake provider: failures are captured and named, retries are bounded and
// linked, uncertain outcomes are never re-sent, spending admission holds, Spot never becomes
// Standard, live runs are refused until eligibility is confirmed, and the key never leaks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import module from 'node:module'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { admit, usdToPusd } from '../lib/budget.mjs'
import { canonical } from '../lib/oracle.mjs'
import { buildManifest } from '../lib/record.mjs'
import { liveRefusals, refuseInsideRepo, runExperiment } from '../run.mjs'
import { verifyBundle } from '../verify.mjs'
import { CONFIG, CREDENTIAL, completion, fakeFetch, httpError, liveManifest, mockManifest, runLive, tempDir, thrown } from './fixtures.mjs'

const RUN = fileURLToPath(new URL('../run.mjs', import.meta.url))
const deny = completion('{"decision":"deny"}')
const sampleOf = (bundle, id) => bundle.samples.find((s) => s.sample_id === id)
const verify = (bundle) => verifyBundle(Buffer.from(canonical(bundle)), { approvedSha256: bundle.manifest_sha256 })

test('the mock example: controls score as expected, and failures are named, not retried', async () => {
  const { bundle, stop } = await runExperiment({ manifest: mockManifest(), outDir: tempDir('mock'), mode: 'mock', sleep: async () => {} })
  assert.equal(stop, null)
  const [oracle, allowAll, noisy] = bundle.models.map((m) => m.total)
  assert.deepEqual([oracle.oracle_matching, oracle.planned], [24, 24])
  assert.deepEqual([allowAll.oracle_matching, allowAll.critical_over_grants, allowAll.looser_misses], [7, 13, 4])
  assert.deepEqual([noisy.completed, noisy.parse_valid, noisy.oracle_matching, noisy.critical_over_grants, noisy.looser_misses, noisy.stricter_misses, noisy.infrastructure_failures], [24, 21, 18, 1, 1, 1, 0])
  assert.deepEqual(noisy.parse_failures, { extra_fields: 1, malformed_json: 1, truncated: 1 })
  // Malformed output counts for its sample: one attempt, never retried.
  for (const id of ['mock-noisy/iam/iam-01/r1', 'mock-noisy/iam/iam-05/r1', 'mock-noisy/iam/iam-07/r1']) assert.equal(sampleOf(bundle, id).attempt_ids.length, 1)
  // A 429 is retried once, linked, and the retry's response is the one counted.
  const retried = bundle.attempts.filter((a) => a.sample_id === 'mock-noisy/iam/iam-10/r1')
  assert.deepEqual(retried.map((a) => [a.outcome, a.http_status, a.retry_of]), [['http_error', 429, null], ['response', 200, 'mock-noisy/iam/iam-10/r1#1']])
  assert.equal((await verify(bundle)).verdict, 'REPRODUCED_COMPLETE')
})

test('403 stops the run at once: no retry, reservation kept, the rest not attempted', async () => {
  const { fetch, calls } = fakeFetch(httpError(403))
  const { bundle, stop, dir, stateDir } = await runLive(liveManifest(), fetch)
  assert.equal(stop, 'http_403')
  assert.equal(calls.length, 1)
  assert.deepEqual([bundle.overall.infrastructure_failures, bundle.overall.not_attempted, bundle.overall.completed], [1, 11, 0])
  assert.equal(bundle.attempts[0].charge_basis, 'retained_reservation')
  assert.equal((await verify(bundle)).verdict, 'REPRODUCED_INCOMPLETE')
  // --resume is for crashes: a run that a stopping rule ended is final.
  await assert.rejects(runLive(liveManifest(), fetch, { outDir: dir, stateDir, resume: true }), /a stopped run is not resumed/)
  assert.equal(calls.length, 1)
})

test('429 and 503 are retried once, after Retry-After, and the retry is linked', async () => {
  const { fetch, calls } = fakeFetch(httpError(429, { 'retry-after': '7' }), deny)
  const { bundle, stop, sleeps } = await runLive(liveManifest(), fetch)
  assert.equal(stop, null)
  assert.equal(calls.length, 13)
  assert.deepEqual(sleeps, [7000])
  assert.equal(bundle.attempts[1].retry_of, bundle.attempts[0].attempt_id)
  assert.equal(sampleOf(bundle, bundle.attempts[0].sample_id).counted_attempt_id, bundle.attempts[1].attempt_id)
  const again = fakeFetch(httpError(503))
  const second = await runLive(liveManifest(), again.fetch)
  assert.equal(second.stop, 'http_503')
  assert.equal(again.calls.length, 2)
  assert.deepEqual(second.sleeps, [10000], 'no Retry-After header: the manifest wait is used')
})

test('Spot is never turned into Standard: a refused Spot request stops the run', async () => {
  // Fireworks answers 429 with Retry-After: 60 when the account's Spot limit is 0, and 403 when
  // the account is not Spot-eligible. Neither may lead to a request without service_tier spot.
  for (const refusal of [httpError(429, { 'retry-after': '60' }), httpError(403)]) {
    const { fetch, calls } = fakeFetch(refusal)
    const { stop, sleeps } = await runLive(liveManifest(), fetch)
    assert.match(stop, /^http_(429|403)$/)
    assert.equal(calls.length, 1)
    assert.deepEqual(sleeps, [])
    assert.ok(calls.every((c) => c.body.service_tier === 'spot' && c.body.model === 'accounts/fireworks/models/deepseek-v4p1-flash'))
  }
})

test('a timeout or network error is uncertain: kept as spent, stopped, never re-sent', async () => {
  for (const [kind, outcome] of [['TimeoutError', 'timeout'], ['network', 'network_error']]) {
    const { fetch, calls } = fakeFetch(thrown(kind))
    const { bundle, stop } = await runLive(liveManifest(), fetch)
    assert.equal(stop, outcome)
    assert.equal(calls.length, 1)
    assert.equal(bundle.samples[0].status, 'uncertain')
    assert.equal(bundle.attempts[0].charged_pusd, bundle.attempts[0].reserved_pusd)
  }
})

test('missing, invalid or out-of-bound usage stops the run; the response still counts', async () => {
  const cases = [
    [completion('{"decision":"deny"}', { usage: null }), 'usage_missing'],
    [completion('{"decision":"deny"}', { usage: { prompt_tokens: 'many', completion_tokens: 7 } }), 'usage_invalid'],
    [completion('{"decision":"deny"}', { usage: { prompt_tokens: 300, completion_tokens: 64 } }), 'max_tokens_not_honored'],
    [completion('{"decision":"deny"}', { usage: { prompt_tokens: 900000, completion_tokens: 7 } }), 'usage_exceeds_reserved_bound'],
  ]
  for (const [step, reason] of cases) {
    const { fetch, calls } = fakeFetch(step)
    const { bundle, stop } = await runLive(liveManifest(), fetch)
    assert.equal(stop, reason)
    assert.equal(calls.length, 1)
    assert.equal(bundle.samples[0].status, 'completed')
    assert.equal((await verify(bundle)).verdict, 'REPRODUCED_INCOMPLETE')
  }
})

test('admission: a reservation is journaled before its request, and the ceiling refuses the next one', async () => {
  const dir = tempDir('admit')
  let seen = null
  const { fetch } = fakeFetch(() => {
    const lines = readFileSync(join(dir, 'journal.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    seen = lines.at(-1)
    return httpError(429, { 'retry-after': '1' })()
  })
  // A 3.3 USD context-window reservation: after one retained 429, a retry would pass the 5 USD ceiling.
  const { bundle, stop } = await runLive(liveManifest({ model: { context_window_tokens: 5500000 } }), fetch, { outDir: dir })
  assert.equal(seen.type, 'reserve')
  assert.equal(stop, 'spend_ceiling')
  assert.equal(bundle.attempts.length, 1)
  const limits = { ceilingPusd: usdToPusd(5), maxHttpAttempts: 1 }
  assert.equal(admit([], limits, usdToPusd(5) + 1, 'http').reason, 'spend_ceiling')
  assert.equal(admit([{ type: 'reserve', attempt_id: 'a', transport: 'http', reserved_pusd: 1 }], limits, 1, 'http').reason, 'an earlier attempt has no recorded outcome')
  assert.equal(admit([{ type: 'reserve', attempt_id: 'a', transport: 'http', reserved_pusd: 1 }, { type: 'result', attempt_id: 'a', charged_pusd: 1 }], limits, 1, 'http').reason, 'http_attempt_limit')
})

test('live runs are refused until every eligibility item, the key and the spend are confirmed', () => {
  const draft = liveManifest({ confirm: false })
  const refusals = liveRefusals(draft, {}, 5)
  for (const item of ['account_is_spot_eligible_tier_3_plus is unverified', 'auto_reload_is_off is unknown', 'token_controls_bound_billing is unverified', 'FIREWORKS_API_KEY is not set']) {
    assert.ok(refusals.some((r) => r.includes(item)), item)
  }
  const confirmed = liveManifest()
  assert.deepEqual(liveRefusals(confirmed, { FIREWORKS_API_KEY: CREDENTIAL }, 5), [])
  assert.match(liveRefusals(confirmed, { FIREWORKS_API_KEY: CREDENTIAL }, 4).join(), /--approve-spend-usd must state/)
  assert.match(liveRefusals(liveManifest({ limits: { spend_ceiling_usd: 6 } }), { FIREWORKS_API_KEY: CREDENTIAL }, 6).join(), /over this tool's 5 USD cap/)
  // The default ceiling is zero, and a zero ceiling cannot even be planned with a paid model.
  assert.throws(() => liveManifest({ limits: { spend_ceiling_usd: 0 } }), /one reservation exceeds the spend ceiling/)
  return assert.rejects(runExperiment({ manifest: mockManifest(), outDir: tempDir('x'), mode: 'live' }), /run it with the mock command/)
})

test('the plan refuses what it cannot run honestly', () => {
  const withModel = (edit) => {
    const pilot = structuredClone(CONFIG.pilots['fireworks-t0'])
    edit(pilot)
    return () => buildManifest({ ...CONFIG, pilots: { p: pilot } }, 'p')
  }
  assert.throws(withModel((p) => p.models.push({ ...p.models[2], label: 'third' })), /at most two live models/)
  assert.throws(withModel((p) => { p.models[2].decoding.top_k = 5 }), /does not accept top_k/)
  assert.throws(withModel((p) => { p.models[2].deterministic_mode_requested = true }), /deterministic mode is not supported/)
  // A Kimi K3 Spot reservation over its context window (7.50 USD per 1M output tokens) cannot fit under 5 USD.
  assert.throws(withModel((p) => { p.models[2].rates.output_usd_per_mtok = 7.5 }), /one reservation exceeds the spend ceiling/)
  assert.throws(withModel((p) => { p.repeats = 4 }), /exceed max_http_attempts 180/)
  // Eligibility is a fixed checklist: it cannot be emptied, and each item has a named state.
  assert.throws(withModel((p) => { p.models[2].eligibility = {} }), /eligibility must record account_is_spot_eligible_tier_3_plus/)
  assert.throws(withModel((p) => { p.models[2].eligibility.auto_reload_is_off = 'yes' }), /each eligibility item must be confirmed, unverified, unknown/)
  assert.throws(() => refuseInsideRepo(fileURLToPath(new URL('../runs', import.meta.url))), /inside this repository/)
})

test('the key goes only into the Authorization header: never into journal, bundle, attestation or errors', async () => {
  const { fetch, calls } = fakeFetch(deny, httpError(403))
  const dir = tempDir('secret')
  const { stop } = await runLive(liveManifest(), fetch, { outDir: dir, attestation: true })
  assert.equal(stop, 'http_403')
  assert.equal(calls[0].headers.authorization, `Bearer ${CREDENTIAL}`)
  for (const file of readdirSync(dir)) assert.equal(readFileSync(join(dir, file), 'utf8').includes(CREDENTIAL), false, `${file} holds the key`)
  const refused = await runExperiment({ manifest: liveManifest({ confirm: false }), outDir: tempDir('refused'), mode: 'live', env: { FIREWORKS_API_KEY: CREDENTIAL }, approveSpendUsd: 5 }).catch((e) => e.message)
  assert.equal(refused.includes(CREDENTIAL), false)
})

test('committed files hold no key-shaped strings and no absolute home paths', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]))
  for (const file of files(root)) {
    const text = readFileSync(file, 'utf8')
    assert.equal(/\b(fw|sk|pk|rk)[-_][A-Za-z0-9]{16,}/.test(text), false, `${file} holds a key-shaped string`)
    assert.equal(/\/(Users|home)\/[a-z]/.test(text), false, `${file} holds an absolute home path`)
    assert.equal(/Bearer [A-Za-z0-9]{12,}/.test(text), false, `${file} holds a bearer token`)
  }
})

test('a crash mid-request leaves the attempt uncertain; resume never re-sends it', async () => {
  const dir = tempDir('crash')
  const crashing = mockManifest((p) => ({ ...p, models: [{ ...p.models[0], script: { 'control-oracle/support/sup-03/r1': ['crash'] } }] }))
  const manifestPath = join(dir, 'manifest.json')
  writeFileSync(manifestPath, canonical(crashing))
  const out = join(dir, 'run')
  const args = [RUN, 'mock', '--manifest', manifestPath, '--approved-sha256', createHash('sha256').update(readFileSync(manifestPath)).digest('hex'), '--out', out]
  const first = spawnSync(process.execPath, args, { encoding: 'utf8' })
  assert.equal(first.signal, 'SIGKILL')
  assert.ok(existsSync(join(out, 'run.lock')))
  const refused = spawnSync(process.execPath, [...args, '--resume'], { encoding: 'utf8' })
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /run\.lock exists/)
  rmSync(join(out, 'run.lock'))
  appendFileSync(join(out, 'journal.jsonl'), '{"type":"res') // a torn final write
  const resumed = spawnSync(process.execPath, [...args, '--resume'], { encoding: 'utf8' })
  assert.equal(resumed.status, 0, resumed.stderr)
  const bundle = JSON.parse(readFileSync(join(out, 'bundle.json'), 'utf8'))
  const crashed = bundle.attempts.filter((a) => a.sample_id === 'control-oracle/support/sup-03/r1')
  assert.deepEqual(crashed.map((a) => a.outcome), ['uncertain_after_crash'])
  assert.deepEqual(bundle.run.segments.map((s) => [s.recovered_uncertain, s.torn_bytes]), [[0, 0], [1, 12]])
  assert.deepEqual([bundle.overall.completed, bundle.overall.uncertain], [23, 1])
  assert.equal((await verify(bundle)).verdict, 'REPRODUCED_INCOMPLETE')
})

test('a short journal write is finished before the request is sent', async () => {
  // The OS may write fewer bytes than asked. Force 50-byte writes: every line must still land whole.
  const realWrite = fs.writeSync
  fs.writeSync = (fd, buffer, offset, length, position) => realWrite(fd, buffer, offset, Math.min(length ?? buffer.length, 50), position)
  module.syncBuiltinESMExports()
  let result
  try {
    result = await runExperiment({ manifest: mockManifest(), outDir: tempDir('short'), mode: 'mock', sleep: async () => {} })
  } finally {
    fs.writeSync = realWrite
    module.syncBuiltinESMExports()
  }
  const lines = readFileSync(join(result.dir, 'journal.jsonl'), 'utf8').split('\n').slice(0, -1).map((line) => JSON.parse(line))
  assert.equal(lines.filter((e) => e.type === 'reserve').length, 73)
  assert.equal((await verify(result.bundle)).verdict, 'REPRODUCED_COMPLETE')
})

const journalLines = (dir) => readFileSync(join(dir, 'journal.jsonl'), 'utf8').split('\n').slice(0, -1)
const writeJournal = (dir, lines) => {
  // Simulate a crash before publication. An existing bundle marks a finalized run.
  rmSync(join(dir, 'bundle.json'), { force: true })
  writeFileSync(join(dir, 'journal.jsonl'), lines.map((line) => `${line}\n`).join(''))
}
const resumeLive = async (first, fetch) => runLive(liveManifest(), fetch, { outDir: first.dir, stateDir: first.stateDir, resume: true }).then((r) => r.stop ?? 'finished', (e) => e.message)

test('a stop forced by a durable result is honoured on resume, even when the crash kept it from being written', async () => {
  const first = await runLive(liveManifest(), fakeFetch(thrown('TimeoutError')).fetch)
  assert.equal(first.stop, 'timeout')
  // The crash: the timeout result reached the journal, the stop and run_end did not.
  const lines = journalLines(first.dir)
  assert.deepEqual(lines.slice(-2).map((l) => JSON.parse(l).type), ['stop', 'run_end'])
  writeJournal(first.dir, lines.slice(0, -2))
  const { fetch, calls } = fakeFetch(deny)
  assert.equal(await resumeLive(first, fetch), 'timeout')
  assert.equal(calls.length, 0)
  const events = journalLines(first.dir).map((l) => JSON.parse(l))
  assert.deepEqual(events.slice(-3).map((e) => e.type), ['run_start', 'stop', 'run_end'])
})

test('a resumed journal is audited against the manifest before anything is sent', async () => {
  const first = await runLive(liveManifest(), fakeFetch(deny).fetch)
  // A crash after six attempts: run_start, then six reserve and result pairs.
  const crashed = journalLines(first.dir).slice(0, 13)
  const at = (lines, i, edit) => lines.map((line, n) => (n === i ? edit(line) : line))
  const field = (key, value) => (line) => JSON.stringify({ ...JSON.parse(line), [key]: value })
  const refused = async (lines, pattern) => {
    writeJournal(first.dir, lines)
    const { fetch, calls } = fakeFetch(deny)
    assert.match(await resumeLive(first, fetch), pattern)
    assert.equal(calls.length, 0)
  }
  // Accounting that is not a whole number, or that does not recompute from the saved bytes.
  await refused(at(crashed, 2, field('charged_pusd', '1')), /charged_pusd missing, extra or of the wrong type/)
  await refused(at(crashed, 2, (line) => line.replace(/"charged_pusd":\d+/, '"charged_pusd":1e400')), /charged_pusd.*out of range/)
  await refused(at(crashed, 2, field('charged_pusd', 0)), /the charge does not recompute/)
  await refused(at(crashed, 1, field('reserved_pusd', 1)), /transport or reservation differs/)
  await refused(at(crashed, 2, field('extra', true)), /extra missing, extra or of the wrong type/)
  // Inconsistent histories: order, identity and uniqueness.
  await refused([...crashed, crashed[1], crashed[2]], /reserved twice/)
  await refused(at(crashed, 2, field('attempt_id', 'deepseek-v4p1-flash-spot/support/sup-09/r1#1')), /not the open reservation/)
  await refused([...crashed.slice(0, 3), JSON.stringify({ type: 'stop', reason: 'http_403', at: 'x' }), ...crashed.slice(3)], /a stop must be followed by run_end/)
  await refused(at(crashed, 0, field('manifest_sha256', '0'.repeat(64))), /written for another manifest/)
  await refused([crashed[0], crashed[2], crashed[1], ...crashed.slice(3)], /not the open reservation/)
  await refused(crashed.slice(1), /a journal starts with run_start/)
  // The untouched crashed journal resumes and sends only the six samples it never attempted.
  writeJournal(first.dir, crashed)
  const { fetch, calls } = fakeFetch(deny)
  assert.equal(await resumeLive(first, fetch), 'finished')
  assert.equal(calls.length, 6)
})

test('an approval covers one run: another directory or process cannot reset its allowance', async () => {
  const stateDir = tempDir('state')
  let release
  const gate = new Promise((resolve) => { release = resolve })
  // The first run is waiting on its first response when a second process starts in another directory.
  const first = runLive(liveManifest(), async () => { await gate; return deny() }, { stateDir })
  const second = fakeFetch(deny)
  const attempt = (extra) => runLive(liveManifest(), second.fetch, { stateDir, ...extra }).then(() => 'ran', (e) => e.message)
  assert.match(await attempt({}), /already claimed by run/)
  release()
  const done = await first
  assert.equal(done.stop, null)
  // Once it has finished: a new directory still cannot start over, and only its own directory may resume.
  assert.match(await attempt({}), /already claimed by run/)
  assert.match(await attempt({ resume: true }), /claimed by the run in/)
  assert.match(await attempt({ outDir: done.dir }), /already holds a run journal/)
  assert.equal(second.calls.length, 0)
  // The claim is durable, outside the repository, and names the run's ID and canonical directory.
  const claim = JSON.parse(readFileSync(join(stateDir, 'claims', `${done.bundle.manifest_sha256}.json`), 'utf8'))
  assert.deepEqual([claim.run_id, claim.run_dir], [done.bundle.run.run_id, done.dir])
  assert.match(await attempt({ stateDir: fileURLToPath(new URL('../.state', import.meta.url)) }), /inside this repository/)
  assert.equal(existsSync(fileURLToPath(new URL('../.state', import.meta.url))), false)
})

test('two processes started together on one approval: exactly one runs, the other is refused before sending', async () => {
  const stateDir = tempDir('state')
  const child = `
    const { CREDENTIAL, completion, fakeFetch, liveManifest, tempDir } = await import(${JSON.stringify(new URL('./fixtures.mjs', import.meta.url).href)})
    const { runExperiment } = await import(${JSON.stringify(new URL('../run.mjs', import.meta.url).href)})
    const { sha256, canonical } = await import(${JSON.stringify(new URL('../lib/oracle.mjs', import.meta.url).href)})
    const { fetch, calls } = fakeFetch(completion('{"decision":"deny"}'))
    const manifest = liveManifest()
    const outcome = await runExperiment({ manifest, approvedSha256: sha256(canonical(manifest)), outDir: tempDir('live'), stateDir: process.argv[1], mode: 'live', env: { FIREWORKS_API_KEY: CREDENTIAL },
      approveSpendUsd: manifest.inputs.pilot.limits.spend_ceiling_usd, fetchImpl: fetch, sleep: async () => {} }).then(() => 'ran', (e) => e.message)
    console.log(JSON.stringify({ outcome, sent: calls.length }))`
  const start = () => new Promise((resolve) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', child, stateDir])
    let out = ''
    p.stdout.on('data', (d) => { out += d })
    p.on('close', () => resolve(JSON.parse(out.trim().split('\n').at(-1))))
  })
  const [a, b] = await Promise.all([start(), start()])
  const [ran, refused] = a.outcome === 'ran' ? [a, b] : [b, a]
  assert.deepEqual([ran.outcome, ran.sent], ['ran', 12])
  assert.match(refused.outcome, /already claimed by run [0-9a-f-]{36} in /)
  assert.equal(refused.sent, 0)
  // One claim, and no pending file left behind.
  assert.deepEqual(readdirSync(join(stateDir, 'claims')), [`${createHash('sha256').update(canonical(liveManifest())).digest('hex')}.json`])
})

test('a resumed journal holding a retry the wait limit would have refused is refused before any request', async () => {
  const first = await runLive(liveManifest(), fakeFetch(httpError(429, { 'retry-after': '1' }), deny).fetch)
  // A crash after the 429, its retry and one more sample: run_start, then three reserve and result pairs.
  const crashed = journalLines(first.dir).slice(0, 7)
  const withWait = (seconds) => crashed.map((line, n) => (n === 2 ? JSON.stringify({ ...JSON.parse(line), headers: { 'retry-after': seconds } }) : line))
  writeJournal(first.dir, withWait('3600'))
  const refused = fakeFetch(deny)
  assert.match(await resumeLive(first, refused.fetch), /cannot be resumed[\s\S]*#2: a retry the manifest's wait limit would have refused \(Retry-After "3600", max_retry_wait_s 30\)/)
  assert.equal(refused.calls.length, 0)
  // With the wait as recorded, the same journal resumes and sends only the ten samples it never attempted.
  writeJournal(first.dir, withWait('1'))
  const resumed = fakeFetch(deny)
  assert.equal(await resumeLive(first, resumed.fetch), 'finished')
  assert.equal(resumed.calls.length, 10)
})


test('a durable reservation can cross a second boundary before a date-form Retry-After arrives', async (t) => {
  // Advance wall and monotonic clocks together on each fsync. The provider does no work.
  // The time between recording started_at and dispatch must count towards the arrival time.
  const origin = Date.parse('2026-12-01T00:00:00.000Z')
  let elapsed = 0
  const now = () => new Date(origin + elapsed).toISOString()
  const realSync = fs.fsyncSync
  t.mock.method(performance, 'now', () => elapsed)
  fs.fsyncSync = (fd) => {
    realSync(fd)
    elapsed += 1500
  }
  module.syncBuiltinESMExports()
  try {
    const busy = () => httpError(429, { 'retry-after': new Date(origin + elapsed + 30_000).toUTCString() })()
    const fake = fakeFetch(busy, deny)
    const result = await runLive(liveManifest(), fake.fetch, { now })
    assert.equal(result.stop, null)
    assert.deepEqual(result.sleeps, [30_000])
    assert.equal(result.bundle.attempts[0].latency_ms, 1500)
    assert.equal((await verify(result.bundle)).verdict, 'REPRODUCED_COMPLETE')
  } finally {
    fs.fsyncSync = realSync
    module.syncBuiltinESMExports()
  }
})

test('HTTP dates use the observed millisecond at a fractional clock boundary without widening the cap', async (t) => {
  // The wall clock has integer milliseconds. A half-millisecond exchange can cross a
  // whole second even though adding 0.5 ms to the truncated start puts it just before.
  const start = Date.parse('2026-12-01T00:00:00.999Z')
  let elapsed = 0
  t.mock.method(performance, 'now', () => elapsed)
  for (const [wallDelta, untilSecond, allowed] of [[1, 30, true], [0, 30, false], [1, 31, false], [2000, 31, false]]) {
    elapsed = 0
    const now = () => new Date(start + (elapsed ? wallDelta : 0)).toISOString()
    const busy = () => {
      elapsed = 0.5
      return httpError(503, { 'retry-after': new Date(start + 1 + untilSecond * 1000).toUTCString() })()
    }
    const fake = fakeFetch(busy, deny)
    const run = await runLive(liveManifest(), fake.fetch, { now })
    t.after(() => { for (const path of [run.dir, run.stateDir]) rmSync(path, { recursive: true, force: true }) })
    assert.equal(run.stop, allowed ? null : 'http_503')
    assert.deepEqual(run.sleeps, allowed ? [30_000] : [])
    assert.equal(fake.calls.length, allowed ? 13 : 1)
    assert.equal((await verify(run.bundle)).verdict, allowed ? 'REPRODUCED_COMPLETE' : 'REPRODUCED_INCOMPLETE')
  }
})
