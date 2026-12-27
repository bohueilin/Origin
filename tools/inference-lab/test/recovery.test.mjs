// Recovery must preserve the approved sequence, the consumed allowance and published evidence.
// Simulate process loss by retaining only the journal prefix that reached disk.
import assert from 'node:assert/strict'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { canonical } from '../lib/oracle.mjs'
import { verifyBundle } from '../verify.mjs'
import { completion, fakeFetch, httpError, liveManifest, runLive, thrown } from './fixtures.mjs'

const deny = completion('{"decision":"deny"}')
const eventsOf = (dir) => readFileSync(join(dir, 'journal.jsonl'), 'utf8').trimEnd().split('\n').map((s) => JSON.parse(s))
const writeEvents = (dir, events, tail = '') =>
  writeFileSync(join(dir, 'journal.jsonl'), events.map((e) => canonical(e) + '\n').join('') + tail)
const check = (bundle) => verifyBundle(Buffer.from(canonical(bundle)), { approvedSha256: bundle.manifest_sha256 })
const resume = (first, fake, opts) => runLive(first.bundle.manifest, fake.fetch, { stateDir: first.stateDir, outDir: first.dir, resume: true, ...opts })
async function partial(t, ...steps) {
  const first = await runLive(liveManifest(), fakeFetch(...steps).fetch)
  t.after(() => {
    for (const path of [first.dir, first.stateDir]) rmSync(path, { recursive: true, force: true })
  })
  rmSync(join(first.dir, 'bundle.json'))
  return first
}

test('an empty journal or missing interior attempt cannot reset an approval', async (t) => {
  const first = await partial(t, deny)
  const events = eventsOf(first.dir).slice(0, 7)
  for (const history of [[], events.slice(0, 3).concat(events.slice(5)), [events[0], ...events.slice(3, 5), ...events.slice(1, 3)]]) {
    writeEvents(first.dir, history)
    const fake = fakeFetch(deny)
    await assert.rejects(resume(first, fake), /run_start|plan order/)
    assert.equal(fake.calls.length, 0)
  }
  const changed = structuredClone(first.bundle)
  ;[changed.attempts[0], changed.attempts[1]] = [changed.attempts[1], changed.attempts[0]]
  assert.equal((await check(changed)).verdict, 'MISMATCH')
})

test('journal event types, mode, response fields and terminal boundaries are checked before any send', async (t) => {
  const first = await partial(t, deny)
  const events = eventsOf(first.dir).slice(0, 5)
  const edits = [
    (e) => { e[0].mode = 'mock' },
    (e) => { e[0].run_id = '' },
    (e) => { e.push({ type: 'constructor' }) },
    (e) => { e.push({ type: ['run_end'], at: e[0].at }) },
    (e) => { e.push({ type: 'run_end', at: e[0].at }, e[0]) },
    (e) => { e.push({ type: 'run_end', at: e[0].at }) },
    (e) => { e[2].latency_ms = -1 },
    (e) => { e[2].headers['retry-after'] = 3600 },
    (e) => { e[2].headers.authorization = 'should not be retained' },
    (e) => { e[1].request_b64 += '!' },
    (e) => { e[2].response_b64 += '!' },
    (e) => { e[1].started_at = 'not a timestamp' },
  ]
  for (const edit of edits) {
    const copy = structuredClone(events)
    edit(copy)
    writeEvents(first.dir, copy)
    const fake = fakeFetch(deny)
    await assert.rejects(resume(first, fake), /journal|segment|run_end/, String(edit))
    assert.equal(fake.calls.length, 0)
  }
})

test('a claim must identify the approved manifest as well as its directory and run', async (t) => {
  const first = await partial(t, deny)
  writeEvents(first.dir, eventsOf(first.dir).slice(0, 3))
  const path = join(first.stateDir, 'claims', first.bundle.manifest_sha256 + '.json')
  const claim = JSON.parse(readFileSync(path))
  writeFileSync(path, canonical({ ...claim, manifest_sha256: 'f'.repeat(64) }))
  const fake = fakeFetch(deny)
  await assert.rejects(resume(first, fake), /claim.*manifest/)
  assert.equal(fake.calls.length, 0)
})

test('a blank run ID is refused independently in the claim and journal', async (t) => {
  const first = await partial(t, deny)
  const [start] = eventsOf(first.dir)
  const path = join(first.stateDir, 'claims', first.bundle.manifest_sha256 + '.json')
  const claim = JSON.parse(readFileSync(path))
  const fake = fakeFetch(deny)
  const blank = ' \t '
  writeEvents(first.dir, [{ ...start, run_id: blank }])
  writeFileSync(path, canonical({ ...claim, run_id: blank }))
  await assert.rejects(resume(first, fake), /invalid approval claim/)
  writeFileSync(path, canonical(claim))
  await assert.rejects(resume(first, fake), /journal event .*run_id/)
  assert.equal(fake.calls.length, 0)
})

test('a retry cannot start after a crash, but one reserved before a crash stays uncertain', async (t) => {
  const first = await partial(t, httpError(429), deny)
  const [start, reserve, failed, retry, result] = eventsOf(first.dir)
  const fake = fakeFetch(deny)
  for (const tail of [[retry], [retry, result]]) {
    const events = [start, reserve, failed, start, ...tail]
    writeEvents(first.dir, events)
    await assert.rejects(resume(first, fake), /retry.*same segment/)
    assert.equal(fake.calls.length, 0)
    assert.deepEqual(eventsOf(first.dir), events)
  }
  writeEvents(first.dir, [start, reserve, failed, retry])
  const { bundle } = await resume(first, fake)
  assert.equal(fake.calls.length, 11)
  assert.equal(bundle.attempts[1].outcome, 'uncertain_after_crash')
  assert.equal((await check(bundle)).verdict, 'REPRODUCED_INCOMPLETE')
})

test('a terminal stop or run_end interrupted before publication can be sealed without sending', async (t) => {
  for (const tail of ['stop', 'run_end', 'success']) {
    const first = await partial(t, tail === 'success' ? deny : thrown('TimeoutError'))
    const events = eventsOf(first.dir)
    if (tail === 'stop') writeEvents(first.dir, events.slice(0, -1))
    const fake = fakeFetch(deny)
    const sealed = await resume(first, fake, { attestation: true })
    assert.equal(fake.calls.length, 0)
    assert.equal(sealed.stop, first.stop)
    assert.deepEqual(sealed.bundle.attempts, first.bundle.attempts)
    assert.deepEqual(sealed.bundle.run.segments, first.bundle.run.segments)
    assert.equal(eventsOf(first.dir).filter((e) => e.type === 'run_end').length, 1)
    assert.equal((await check(sealed.bundle)).verdict, tail === 'success' ? 'REPRODUCED_COMPLETE' : 'REPRODUCED_INCOMPLETE')
    const paths = ['bundle.json', 'attestation.json', 'journal.jsonl'].map((f) => join(first.dir, f))
    const before = paths.map((p) => readFileSync(p))
    await assert.rejects(resume(first, fake, { attestation: true }), /already|stopped|finished/)
    assert.deepEqual(paths.map((p) => readFileSync(p)), before)
    assert.equal(fake.calls.length, 0)
  }
})

test('terminal reasons must agree with replay, including denial of a permitted retry', async (t) => {
  for (const step of [deny, thrown('TimeoutError'), httpError(403)]) {
    const { bundle } = await partial(t, step)
    const copy = structuredClone(bundle)
    copy.run.stops = copy.run.stops.length ? [] : [{ reason: 'timeout', at: copy.run.finished_at }]
    assert.equal((await check(copy)).verdict, 'MISMATCH')
  }
  const limited = await runLive(liveManifest({ limits: { spend_ceiling_usd: 1 } }), fakeFetch(httpError(429), deny).fetch)
  t.after(() => { for (const path of [limited.dir, limited.stateDir]) rmSync(path, { recursive: true, force: true }) })
  assert.equal(limited.stop, 'spend_ceiling')
  assert.equal((await check(limited.bundle)).verdict, 'REPRODUCED_INCOMPLETE')
  limited.bundle.run.stops[0].reason = 'http_attempt_limit'
  assert.equal((await check(limited.bundle)).verdict, 'MISMATCH')
})

test('a damaged complete event is refused without truncating the original torn tail', async (t) => {
  const first = await partial(t, deny)
  const events = eventsOf(first.dir).slice(0, 3)
  events[1].reserved_pusd++
  writeEvents(first.dir, events, '{"incomplete"')
  const file = join(first.dir, 'journal.jsonl')
  const before = readFileSync(file)
  const fake = fakeFetch(deny)
  await assert.rejects(resume(first, fake), /reservation/)
  assert.equal(fake.calls.length, 0)
  assert.deepEqual(readFileSync(file), before)
})

test('an interrupted UTF-8 character in the torn tail is measured in original bytes', async (t) => {
  const first = await partial(t, deny)
  const events = eventsOf(first.dir).slice(0, 3)
  writeEvents(first.dir, events)
  writeFileSync(join(first.dir, 'journal.jsonl'), Buffer.from([0x7b, 0x22, 0xe2, 0x82]), { flag: 'a' })
  const fake = fakeFetch(deny)
  const { bundle } = await resume(first, fake)
  assert.equal(bundle.run.segments.at(-1).torn_bytes, 4)
  assert.equal(fake.calls.length, 11)
  assert.equal((await check(bundle)).verdict, 'REPRODUCED_COMPLETE')
})

test('a recovery marks its own segment, including a second crash just after recovery', async (t) => {
  const first = await partial(t, deny)
  const [start, reserve, result, second, secondResult] = eventsOf(first.dir)
  const crash = { ...result, outcome: 'uncertain_after_crash', headers: {}, http_status: null, latency_ms: null,
    response_b64: null, response_sha256: null, charged_pusd: reserve.reserved_pusd, charge_basis: 'retained_reservation' }
  for (const events of [
    [{ ...start, recovered_uncertain: 1 }, reserve, result],
    [start, reserve, crash, second, secondResult],
    [start, reserve, crash, { ...start, recovered_uncertain: 2 }],
  ]) {
    writeEvents(first.dir, events)
    const fake = fakeFetch(deny)
    await assert.rejects(resume(first, fake), /recovery|recovered_uncertain/)
    assert.equal(fake.calls.length, 0)
  }
  writeEvents(first.dir, [start, reserve, crash])
  const fake = fakeFetch(deny)
  const resumed = await resume(first, fake)
  assert.deepEqual(resumed.bundle.run.segments.map((s) => s.recovered_uncertain), [0, 1])
  assert.equal(fake.calls.length, 11)
  assert.equal((await check(resumed.bundle)).verdict, 'REPRODUCED_INCOMPLETE')
})

test('a published run needs an identity, a finish timestamp and plausible crash counts', async (t) => {
  const { bundle } = await partial(t, deny)
  for (const edit of [
    (run) => { run.run_id = '' },
    (run) => { run.run_id = ' \t ' },
    (run) => { run.finished_at = null },
    (run) => { run.segments[0].started_at = 'invalid' },
    (run) => { run.segments[0].recovered_uncertain = 1 },
    (run) => { run.segments.push({ ...run.segments[0], recovered_uncertain: 1 }) },
  ]) {
    const copy = structuredClone(bundle)
    edit(copy.run)
    assert.equal((await check(copy)).verdict, 'MISMATCH', String(edit))
  }
})

test('a torn tail after run_end cannot be published as a clean journal', async (t) => {
  const first = await partial(t, deny)
  writeEvents(first.dir, eventsOf(first.dir), '{"type":"reserve"')
  const fake = fakeFetch(deny)
  await assert.rejects(resume(first, fake, { attestation: true }), /unexpected bytes after run_end/)
  assert.equal(fake.calls.length, 0)
})
