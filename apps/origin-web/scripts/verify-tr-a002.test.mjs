// Tamper test for scripts/verify-tr-a002.mjs. The published TR-A002 file passes; a copy with
// one event field edited fails; a copy with the top-level label edited still passes, because
// the file's top-level description (type, label, policy text and other descriptive fields)
// is outside the hash chain, as /proof states. Edited copies go to the OS temp folder only:
// nothing under public/proof/ is ever written.
//
//   node --test scripts/verify-tr-a002.test.mjs   (npm run proof:verify:test)
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKALIKES, rechained } from './lib/lookalikeNames.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const VERIFY = join(HERE, 'verify-tr-a002.mjs')
const PUBLISHED = resolve(HERE, '../public/proof/tr-a002.json')
const TMP = mkdtempSync(join(tmpdir(), 'tr-a002-test-'))

const verify = (...args) => spawnSync(process.execPath, [VERIFY, ...args], { encoding: 'utf8' })
const editedCopy = (name, edit) => {
  const trace = JSON.parse(readFileSync(PUBLISHED, 'utf8'))
  edit(trace)
  const file = join(TMP, name)
  writeFileSync(file, JSON.stringify(trace, null, 2))
  return file
}

// gates-all.sh reads the last "N passed" line as the suite's detail; node --test alone ends
// on a duration line.
const TOTAL = 6
let passed = 0
after(() => {
  rmSync(TMP, { recursive: true, force: true })
  console.log(passed === TOTAL ? `${passed} passed` : `${passed} passed, ${TOTAL - passed} failed`)
})

test('the published TR-A002 file verifies', () => {
  const r = verify()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /ALL CHECKS PASSED/)
  passed += 1
})

test('an edited event field fails the chain (exit 1)', () => {
  const file = editedCopy('edited-event.json', (trace) => {
    assert.equal(trace.events[0].side_effect.amount_usd, 480)
    trace.events[0].side_effect.amount_usd = 481
  })
  const r = verify(file)
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout, /^FAIL {2}event 1 event_hash/m)
  assert.match(r.stdout, /^2 CHECK\(S\) FAILED$/m)
  assert.doesNotMatch(r.stdout, /ALL CHECKS PASSED/)
  passed += 1
})

test('an edited top-level label still verifies: the description is outside the chain', () => {
  const file = editedCopy('edited-label.json', (trace) => {
    assert.equal(typeof trace.label, 'string')
    trace.label = 'Edited outside the chain.'
  })
  const r = verify(file)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /ALL CHECKS PASSED/)
  passed += 1
})

// Release 8, M9 (W01): a copy with one event edited and every hash recomputed re-derives, but its
// final_digest is not the published one. Under its own name, a look-alike or any other name, the
// verifier exits 1 and never prints the verified line.
const canonical = (value) => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  return JSON.stringify(value)
}
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex')

test('a re-chained copy fails under every name (exit 1)', () => {
  for (const [i, name] of ['TR-A002', 'TR-A002 ', 'TR\u2011A002', 'tr-a002', 'TR\u200B-A002', 'TR-A999'].entries()) {
    const file = editedCopy(`rechained-${i}.json`, (trace) => {
      trace.artifact = name
      trace.events[0].side_effect.amount_usd = 481
      let prev = '0'.repeat(64)
      for (const event of trace.events) {
        delete event.event_hash
        event.prev_hash = prev
        if (event.action === 'evidence.digest_sealed') event.chain_root = prev
        event.event_hash = sha256(canonical(event))
        prev = event.event_hash
      }
      trace.final_digest = prev
      trace.log_digest = sha256(canonical(trace.events.map((e) => e.event_hash)))
    })
    const r = verify(file)
    assert.equal(r.status, 1, JSON.stringify(name) + '\n' + r.stdout + r.stderr)
    assert.doesNotMatch(r.stdout, /TR-A002 hash chain verified/)
    assert.match(r.stdout, /^FAIL {2}final_digest is the published TR-A002 digest/m)
  }
  passed += 1
})

// Release 8, trace-name classes: this command checks the fixed published identity and digest, independently of
// the name classifier /verify and verify-record use.
test('verify-tr-a002.mjs compares the exact name and the published digest and imports no classifier', () => {
  const src = readFileSync(VERIFY, 'utf8')
  assert.deepEqual(src.match(/^import .*$/gm), [
    "import { createHash } from 'node:crypto'",
    "import { readFileSync, realpathSync } from 'node:fs'",
    "import { fileURLToPath } from 'node:url'",
    "import { dirname, resolve } from 'node:path'",
  ])
  assert.doesNotMatch(src, /classifyTraceName|traceNameTable|detect\.mjs|import\(/)
  assert.match(src, /check\('artifact is TR-A002', trace\.artifact === 'TR-A002'\)/)
  assert.match(src, /check\('final_digest is the published TR-A002 digest', trace\.final_digest === PUBLISHED_DIGEST\)/)
  passed += 1
})

// Release 8, T2A.5: the 22 look-alike names (escapes, in the shared fixture). The CLI's
// published-digest check is unconditional, so each re-chained copy exits 1.
test('a re-chained copy under each of 22 look-alike names fails (exit 1)', () => {
  const published = JSON.parse(readFileSync(PUBLISHED, 'utf8'))
  assert.equal(LOOKALIKES.length, 22)
  for (const [i, name] of LOOKALIKES.entries()) {
    const file = join(TMP, `lookalike-${i}.json`)
    writeFileSync(file, JSON.stringify(rechained(published, name), null, 2))
    const r = verify(file)
    assert.equal(r.status, 1, JSON.stringify(name) + '\n' + r.stdout + r.stderr)
    assert.match(r.stdout, /^FAIL {2}final_digest is the published TR-A002 digest/m)
  }
  passed += 1
})
