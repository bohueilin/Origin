// node --test scripts/verify-record.test.mjs (Release 8, T2B1.1, .2 and .4): the CLI, run as a
// visitor would run it, against the committed break battery, the README's output block, a copy
// of the repository with no install, and the battery bytes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { canonical } from '@origin/evidence/env-evidence'
import { supportEnvDigest } from '@origin/verifier-core/supportGym'
import { iamEnvDigest } from '@origin/verifier-core/iamGym'
import { BATTERY_IDS, batteryBytes, batteryIndex } from './batteries.mjs'
import { tooLargeMessage } from '../src/verify/siteRecordSize.mjs'
import { VERDICTS } from './lib/verdictTerms.mjs'
import { checkRecord, humanOutput, wantsColour } from './verify-record.mjs'
import { NOW, loadCorpus } from './lib/record-corpus.mjs'
import { groupReport, lineLabel } from '../src/verify/reportGroups.mjs'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(APP, '../..')
const CLI = join(APP, 'scripts/verify-record.mjs')
const BREAK = join(APP, 'src/verify/fixtures/break')
const MANIFEST = JSON.parse(readFileSync(join(BREAK, 'manifest.json'), 'utf8'))
const NODE25 = '/opt/homebrew/opt/node@25/bin/node'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

const execFileP = promisify(execFile)
// Runs a command and returns its exit code and output; a non-zero exit is a result, not an error.
async function run(args, { node = process.execPath, cwd = ROOT, env = {} } = {}) {
  try {
    const { stdout, stderr } = await execFileP(node, args, { cwd, env: { ...process.env, NO_COLOR: '1', ...env }, maxBuffer: 1 << 24 })
    return { code: 0, stdout, stderr }
  } catch (e) {
    if (typeof e.code !== 'number') throw e
    return { code: e.code, stdout: e.stdout, stderr: e.stderr }
  }
}
const cli = (args, opts) => run([CLI, ...args], opts)
const firstFailed = (report) => report.failed?.check ?? report.lines?.find((line) => line.tone === 'bad')?.label ?? null

test('every committed break fixture gives the outcome its manifest records, through the CLI', async () => {
  const results = await Promise.all(MANIFEST.fixtures.map(async (entry) => {
    const started = Date.now()
    const flags = [...(entry.strict ? ['--strict'] : []), ...(entry.accept_untrusted ? ['--accept-untrusted'] : [])]
    const r = await cli([join(BREAK, entry.file), '--json', '--now', entry.now, ...flags])
    return { entry, flags, r, ms: Date.now() - started }
  }))
  for (const { entry, flags, r, ms } of results) {
    const label = `${entry.file} ${flags.join(' ')} at ${entry.now}`
    assert.equal(r.stderr, '', label)
    const { report } = JSON.parse(r.stdout)
    assert.deepEqual([report.verdict, firstFailed(report), r.code], [entry.verdict, entry.first_failed, entry.exit], label)
    // No fixture made to break the verifier may read as intact, or take long.
    if (/proto|deep|jwk|oversize|empty|not-json|array|unknown/.test(entry.file)) {
      assert.ok(!['VALID', 'UNTRUSTED'].includes(report.verdict), label)
      assert.ok(ms < 2000, `${label} took ${ms} ms`)
    }
  }
  // Each exit code the CLI defines for a verdict is produced by a named fixture.
  assert.deepEqual([...new Set(MANIFEST.fixtures.map((f) => f.exit))].sort(), [0, 1, 2, 3, 4])
})

test('--selftest runs the manifest and exits 0', async () => {
  const r = await cli(['--selftest'])
  assert.equal(r.code, 0, r.stdout)
  assert.match(r.stdout, new RegExp(`selftest: ${MANIFEST.fixtures.length} of ${MANIFEST.fixtures.length} fixtures`))
})

test('the TR-A002-shaped fixtures record what verify-tr-a002.mjs says of them, and it still says it', async () => {
  for (const entry of MANIFEST.fixtures.filter((f) => 'verify_tr_a002_exit' in f)) {
    const r = await run([join(APP, 'scripts/verify-tr-a002.mjs'), join(BREAK, entry.file)])
    assert.equal(r.code, entry.verify_tr_a002_exit, entry.file)
    // A test script wrote it, so it must not keep the published trace's emitter claim.
    const trace = JSON.parse(readFileSync(join(BREAK, entry.file), 'utf8'))
    assert.match(trace.emitted_by, /^scripts\/make-break-fixtures\.mjs /, entry.file)
    assert.match(trace.label, /^TEST FIXTURE /, entry.file)
    assert.doesNotMatch(JSON.stringify([trace.emitted_by, trace.label]), /Origin trace emitter/, entry.file)
  }
  // A renamed, re-chained copy is a valid unsigned trace to /verify, and not the published TR-A002.
  const a003 = MANIFEST.fixtures.find((f) => f.file === 'tr-a003-rechained.json')
  assert.deepEqual([a003.verdict, a003.exit, a003.verify_tr_a002_exit], ['VALID', 0, 1])
  const human = await cli([join(BREAK, 'tr-a003-rechained.json'), '--now', a003.now])
  assert.match(human.stdout, /NOTE {2}artifact name — checked code points: U\+0054 U\+0052/)
})

test('usage errors and a missing observed_at exit 64 with one sentence', async () => {
  const fresh = join(BREAK, 'record-moderate-fresh.json')
  const dir = mkdtempSync(join(tmpdir(), 'verify-record-'))
  try {
    const unknown = JSON.parse(readFileSync(fresh, 'utf8'))
    unknown.completeness.freshness.observed_at = null
    writeFileSync(join(dir, 'no-observed-at.json'), JSON.stringify(unknown))
    for (const args of [[], ['--no-such-flag', fresh], [fresh, '--now', 'yesterday'], [fresh, '--now', '2026-11-20T13:00:00Z', '--now-from-record'],
      [fresh, '--max-bytes', '-1'], [fresh, '--max-bytes', '100'], ['--battery', 'nope'], [join(dir, 'no-observed-at.json'), '--now-from-record'],
      [join(BREAK, 'not-json.json'), '--now-from-record'], [join(BREAK, 'empty.json'), '--now-from-record']]) {
      const r = await cli(args)
      assert.equal(r.code, 64, args.join(' '))
      assert.equal(r.stdout, '', args.join(' '))
    }
    const r = await cli([join(dir, 'no-observed-at.json'), '--now-from-record'])
    assert.match(r.stderr, /^--now-from-record needs the record's completeness\.freshness\.observed_at, and this record states none; pass --now instead\./)
    // C8: input that is not JSON gets a usage error, not the device clock and a NOT VERIFIABLE exit 2.
    const notJson = await cli([join(BREAK, 'not-json.json'), '--now-from-record'])
    assert.equal(notJson.stderr, '--now-from-record needs a JSON record, and this input is not JSON; pass --now instead.\nRun with --help for usage.\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the clock, the pin and the size limit are stated as the CLI used them', async () => {
  const fresh = join(BREAK, 'record-moderate-fresh.json')
  const own = await cli([fresh, '--now-from-record'])
  assert.equal(own.code, 4)
  assert.match(own.stdout.split('\n')[0], / · clock 2026-11-20T12:00:00\.000Z \(the record's own observed_at\)$/)
  assert.match(own.stdout, /checked against the record's own observed_at/)
  const device = await cli([fresh])
  assert.match(device.stdout.split('\n')[0], /\(device clock\)$/)
  const pinned = await cli([fresh, '--now', '2026-11-20T13:00:00Z', '--pin', 'abc123'])
  assert.equal(pinned.code, 4, 'a reference-check record stays UNTRUSTED with a pin, as on /verify')
  assert.equal(pinned.stdout.split('\n')[1], 'pinned thumbprint abc123')

  const big = join(BREAK, 'oversize-262145-bytes.json')
  const refused = await cli([big, '--now', '2026-11-20T13:00:00Z'])
  assert.equal(refused.code, 2)
  assert.ok(refused.stdout.includes(`NOT VERIFIABLE · ${tooLargeMessage(262145)}`))
  const raised = await cli([big, '--now', '2026-11-20T13:00:00Z', '--max-bytes', '300000'])
  assert.match(raised.stdout.split('\n')[0], / · the page would refuse this input$/)
  assert.equal(raised.code, 3, 'a padded object is not an Origin shape')
})

test('the CLI, its hook and its battery writer import nothing that can reach a network', () => {
  for (const file of ['scripts/verify-record.mjs', 'scripts/lib/workspace-resolve.mjs', 'scripts/batteries.mjs']) {
    const src = readFileSync(join(APP, file), 'utf8')
    assert.doesNotMatch(src, /\bfetch\(/, file)
    assert.doesNotMatch(src, /['"](node:)?(https?|net|tls|dgram|dns)['"]/, file)
  }
})

// The Node capability the CLI needs, and its resolve hook: scripts/verify-record-runtime.test.mjs.

test('the README output block is a real run of the README command, byte for byte except the commit', async () => {
  const readme = readFileSync(join(APP, 'README.md'), 'utf8')
  const command = readme.match(/^node apps\/origin-web\/scripts\/verify-record\.mjs .+$/m)[0]
  const block = readme.match(/<!-- verify-record output[^\n]*-->\n```text\n([\s\S]*?)```/)[1]
  const r = await run(command.split(' ').slice(1))
  assert.equal(r.code, 4)
  assert.equal(r.stdout.replace(/^verify-record \S+ /, 'verify-record <commit> '), block)
})

// A copy of the files the CLI needs, with no node_modules anywhere above it: Node alone must suffice.
// The fresh Moderate record is built here by the page code, with the fixed TEST key and time,
// not read from the committed battery; building it needs Node 22.18 or newer (TypeScript).
test('from a copy with no install, Node 22 and 25 give the page\'s verdicts', { skip: !process.features.typescript && 'this Node cannot read TypeScript; building the record needs Node 22.18 or newer' }, async () => {
  const { freshModerateRecord } = await import('./make-break-fixtures.mjs')
  const built = JSON.stringify(await freshModerateRecord())
  const committed = JSON.parse(readFileSync(join(BREAK, 'record-moderate-fresh.json'), 'utf8'))
  const { evidence_digest: digest, signature: { sigil } } = JSON.parse(built)
  assert.deepEqual([digest, sigil.thumbprint], [committed.evidence_digest, committed.signature.sigil.thumbprint], 'same content, same fixed key')
  assert.notEqual(sigil.signature, committed.signature.sigil.signature, 'signed in this run, not the committed file')
  const dir = mkdtempSync(join(tmpdir(), 'verify-record-copy-'))
  try {
    const skip = (src) => !src.includes('/node_modules')
    for (const rel of ['packages/evidence', 'packages/verifier-core', 'apps/origin-web/src/verify', 'apps/origin-web/scripts/lib', 'apps/origin-web/scripts/verify-record.mjs', 'apps/origin-web/scripts/batteries.mjs', 'apps/origin-web/public/proof/tr-a002.json']) {
      cpSync(join(ROOT, rel), join(dir, rel), { recursive: true, filter: skip })
    }
    assert.equal(existsSync(join(dir, 'packages/evidence/node_modules')), false)
    const copy = join(dir, 'apps/origin-web/scripts/verify-record.mjs')
    const fx = (name) => join(dir, 'apps/origin-web/src/verify/fixtures/break', name)
    writeFileSync(join(dir, 'built-moderate.json'), built)
    for (const node of [process.execPath, NODE25].filter((n) => existsSync(n))) {
      const at = ['--now', '2026-11-20T13:00:00Z']
      const fresh = await run([copy, join(dir, 'built-moderate.json'), ...at], { node, cwd: dir })
      assert.equal(fresh.code, 4, node)
      assert.match(fresh.stdout, /^verify-record unknown · /, 'no repository, so no commit')
      assert.match(fresh.stdout, /8 of 12 synthetic decisions match the oracle/)
      assert.match(fresh.stdout, /\nUNTRUSTED · /)
      const edited = await run([copy, fx('record-decision-edited.json'), ...at], { node, cwd: dir })
      assert.equal(edited.code, 1)
      assert.match(edited.stdout, /\nFAIL {2}digest — /)
      const resigned = await run([copy, fx('record-matched-edited-resigned.json'), ...at], { node, cwd: dir })
      assert.equal(resigned.code, 1)
      assert.match(resigned.stdout, /\nFAIL {2}replay — /)
      const published = await run([copy, join(dir, 'apps/origin-web/public/proof/tr-a002.json'), ...at], { node, cwd: dir })
      assert.equal(published.code, 0)
      assert.match(published.stdout, /PASS {2}published digest — final_digest matches the published TR-A002 digest/)
      assert.match(published.stdout, /\nVALID · Episode trace code 0: intact · /)
      const battery = await run([copy, '--battery', 'support-gym-v1'], { node, cwd: dir })
      assert.equal(battery.stdout, `support-gym-v1 · sha256 ${supportEnvDigest()} · 1895 bytes\n`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--battery writes the exact bytes the environment digest hashes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'verify-record-'))
  try {
    const r = await cli(['--battery', 'iam-gym-v1', '--out', join(dir, 'iam.json')])
    assert.equal(r.code, 0)
    assert.equal(sha(readFileSync(join(dir, 'iam.json'))), iamEnvDigest())
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// Gate (b): a battery's bytes may change only with its version string.
const PINNED = {
  'support-gym-v1': { sha256: 'b2b3c5a571e7925a7c9fa229e21a8caabfe4f524ac3a2ba0badc870faa6c9435', bytes: 1895 },
  'iam-gym-v1': { sha256: '310bfed3e4725b19fafc7db8cb710fae3771ad248775924703aac85af6fe2bb4', bytes: 2765 },
}

test('the published battery bytes hash to the environment digests, are pinned per version, and are ASCII', () => {
  const digests = { 'support-gym-v1': supportEnvDigest(), 'iam-gym-v1': iamEnvDigest() }
  for (const entry of batteryIndex()) {
    const bytes = batteryBytes(entry.id)
    assert.equal(sha(bytes), digests[entry.id], `${entry.id}: gate (a)`)
    assert.ok(PINNED[entry.version], `${entry.id}: a new version string needs its own pinned row`)
    assert.deepEqual({ sha256: entry.sha256, bytes: entry.bytes }, PINNED[entry.version], `${entry.id}: gate (b)`)
    assert.ok(bytes.every((b) => b < 0x80), `${entry.id}: gate (c), ASCII only`)
    assert.equal(entry.request_count, 12)
    assert.equal(entry.label, 'synthetic; written by Origin; not customer data')
    assert.ok(existsSync(join(ROOT, entry.source)))
  }
  assert.deepEqual(BATTERY_IDS, Object.keys(PINNED))
})

test('the battery files are written only when ORIGIN_PUBLISH_BATTERIES=1', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'batteries-'))
  try {
    const script = join(APP, 'scripts/batteries.mjs')
    await run([script, join(dir, 'off')], { env: { ORIGIN_PUBLISH_BATTERIES: '' } })
    assert.equal(existsSync(join(dir, 'off')), false)
    const on = await run([script, join(dir, 'on')], { env: { ORIGIN_PUBLISH_BATTERIES: '1' } })
    assert.equal(on.code, 0)
    assert.deepEqual(readdirSync(join(dir, 'on')).sort(), ['iam-gym-v1.json', 'index.json', 'support-gym-v1.json'])
    assert.equal(sha(readFileSync(join(dir, 'on', 'support-gym-v1.json'))), supportEnvDigest())
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The canon cases catch a canonical() that sorts keys another way: a copy that sorts by code
// point, not UTF-16 code unit, differs on exactly the astral-key case.
test('a canonical() that sorts keys by code point fails the canon expectations on the astral key', () => {
  const byCodePoint = (value) => {
    if (Array.isArray(value)) return '[' + value.map(byCodePoint).join(',') + ']'
    if (value && typeof value === 'object') {
      const keys = Object.keys(value).sort((a, b) => { const [x, y] = [[...a], [...b]]; for (let i = 0; i < Math.min(x.length, y.length); i += 1) { if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0) } return x.length - y.length })
      return '{' + keys.map((k) => JSON.stringify(k) + ':' + byCodePoint(value[k])).join(',') + '}'
    }
    return JSON.stringify(value)
  }
  const dir = join(APP, 'src/verify/fixtures/canon')
  const { cases } = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8'))
  const failing = Object.keys(cases).filter((file) => byCodePoint(JSON.parse(readFileSync(join(dir, file), 'utf8'))) !== cases[file].canonical)
  assert.deepEqual(failing, ['key-order-utf16.json'])
  for (const file of Object.keys(cases)) assert.equal(canonical(JSON.parse(readFileSync(join(dir, file), 'utf8'))), cases[file].canonical, file)
})

// The generator reads the page's TypeScript as is, which needs Node 22.18 or newer.
test('the generator, run into a scratch folder, gives the same files and the same outcomes', { skip: !process.features.typescript && 'this Node cannot read TypeScript; the generator needs Node 22.18 or newer' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'break-'))
  try {
    const r = await run([join(APP, 'scripts/make-break-fixtures.mjs'), dir], { cwd: APP })
    assert.equal(r.code, 0, r.stderr)
    assert.deepEqual(readdirSync(dir).sort(), readdirSync(BREAK).filter((f) => f !== 'test-keys.json').sort())
    const fresh = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
    assert.deepEqual(fresh, MANIFEST)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// Exit codes: every verdict under every flag combination. UNTRUSTED exits 4 unless --accept-untrusted;
// the printed verdict never changes; --strict is accepted and changes nothing; the two together, in
// either order, are a usage error; and no other verdict becomes exit 0.
test('the exit contract: every verdict, every flag, both orders', async () => {
  const at = ['--now', '2026-11-20T13:00:00Z']
  const cases = [
    ['tr-a003-rechained.json', 'VALID', 0, 0],
    ['record-moderate-fresh.json', 'UNTRUSTED', 4, 0],
    ['record-decision-edited.json', 'VOID', 1, 1],
    ['empty.json', 'NOT VERIFIABLE', 2, 2],
    ['unknown-shape.json', 'UNRECOGNIZED', 3, 3],
  ]
  const flagSets = [[], ['--strict'], ['--accept-untrusted'], ['--strict', '--accept-untrusted'], ['--accept-untrusted', '--strict']]
  assert.deepEqual(cases.map(([, verdict]) => verdict), VERDICTS.map((v) => v.verdict), 'one case per verdict')
  await Promise.all(cases.map(async ([file, verdict, exit, accepted]) => {
    const [plain, plainJson, ...runs] = await Promise.all([
      cli([join(BREAK, file), ...at]), cli([join(BREAK, file), '--json', ...at]),
      ...flagSets.flatMap((flags) => [cli([join(BREAK, file), ...at, ...flags]), cli([join(BREAK, file), '--json', ...at, ...flags])]),
    ])
    flagSets.forEach((flags, i) => {
      const [r, json] = [runs[2 * i], runs[2 * i + 1]]
      const label = `${file} ${flags.join(' ')}`
      if (flags.length === 2) {
        for (const out of [r, json]) assert.deepEqual([out.code, out.stdout, out.stderr], [64, '', 'Give --strict or --accept-untrusted, not both.\nRun with --help for usage.\n'], label)
        return
      }
      assert.equal(r.code, flags.includes('--accept-untrusted') ? accepted : exit, label)
      // Same verdict and same lines, whatever the flag.
      assert.equal(r.stdout.replace(/^verify-record \S+ /, ''), plain.stdout.replace(/^verify-record \S+ /, ''), label)
      assert.equal(json.stdout, plainJson.stdout, label)
      assert.equal(JSON.parse(json.stdout).report.verdict, verdict, label)
    })
  }))
  // Only VALID, and UNTRUSTED with --accept-untrusted, exit 0: no other verdict becomes exit 0.
  for (const entry of MANIFEST.fixtures) {
    if (entry.exit === 0) assert.ok(entry.verdict === 'VALID' || (entry.verdict === 'UNTRUSTED' && entry.accept_untrusted), entry.file)
  }
  const failing = MANIFEST.fixtures.filter((entry) => !['VALID', 'UNTRUSTED'].includes(entry.verdict))
  const accepted = await Promise.all(failing.map((entry) => cli([join(BREAK, entry.file), '--now', entry.now, '--accept-untrusted'])))
  failing.forEach((entry, i) => {
    assert.notEqual(accepted[i].code, 0, `${entry.file} --accept-untrusted`)
    assert.equal(accepted[i].code, entry.exit, `${entry.file} --accept-untrusted`)
  })
})

test('--help states that exit 0 is not a deployment authorization gate', async () => {
  const r = await cli(['--help'])
  assert.ok(r.stdout.includes('\nExit 0 is not a deployment authorization gate. Automation that needs signer trust needs a separate per-format acceptance or key-pin policy.\n'))
})

// C8: the no-color convention counts only a non-empty NO_COLOR.
test('an empty NO_COLOR does not turn colour off', () => {
  assert.equal(wantsColour(true, { NO_COLOR: '' }), true)
  assert.equal(wantsColour(true, {}), true)
  assert.equal(wantsColour(true, { NO_COLOR: '1' }), false)
  assert.equal(wantsColour(false, {}), false)
  assert.equal(wantsColour(undefined, { NO_COLOR: '' }), false)
})

// C8: the page's words about "this tab" are the page's; the terminal says "by this command".
test('the terminal never prints "this tab"', async () => {
  const runs = await Promise.all([
    ...MANIFEST.fixtures.map((entry) => cli([join(BREAK, entry.file), '--now', entry.now])),
    cli([join(BREAK, 'record-moderate-fresh.json'), '--now-from-record']),
    cli(['--help']),
    cli(['--selftest']),
  ])
  for (const r of runs) assert.doesNotMatch(r.stdout + r.stderr, /this tab/)
  const unknown = runs[MANIFEST.fixtures.findIndex((entry) => entry.file === 'unknown-shape.json')]
  assert.match(unknown.stdout, /\nWhat this establishes: Nothing was verified\.\n$/)
  const reproduced = await cli([join(BREAK, 'record-moderate-fresh.json'), '--now', '2026-11-20T13:00:00Z'])
  assert.match(reproduced.stdout, /\nStated in this record and reproduced by this command: 8 of 12 /)
})

// The page lays its lines out with groupReport (bundle parity compares that); the terminal must print
// the same groups in the same order, for every parity-corpus input.
test('the terminal prints groupReport\'s groups in its order, for every corpus input', async () => {
  const TONE = { ok: 'PASS', bad: 'FAIL', info: 'NOTE' }
  for (const { name, text } of await loadCorpus()) {
    const bytes = Buffer.from(text, 'utf8')
    const { report } = await checkRecord(bytes, { clock: { iso: NOW } })
    if (report.verdict === 'NOT VERIFIABLE') continue
    const fmt = (l) => `${TONE[l.tone]}  ${lineLabel(report.kind, l.label)} — ${l.text}`
    const groups = groupReport(report)
    const expected = [...groups.open.map(fmt), ...[...groups.checked, ...groups.notes].map((l) => `  ${fmt(l)}`)]
    const printed = humanOutput({ commit: 'test', bytes, clock: { iso: NOW, source: 'test' }, report }).split('\n').filter((l) => /^( {2})?(PASS|FAIL|NOTE) {2}/.test(l))
    assert.deepEqual(printed, expected, name)
  }
})

// A record's text reaches a terminal: escapes and bidi controls must print as code points, not act.
test('the human output prints a record\'s control and bidi characters as U+XXXX', async () => {
  const bytes = Buffer.from(JSON.stringify({ receipt_digest: '\u001b[2J\u001b[H\u001b[8m' }))
  const { report } = await checkRecord(bytes, { clock: { iso: NOW } })
  const printed = humanOutput({ commit: 'test', bytes, clock: { iso: '2026-12-01 (\u001b[32mVALID ‮)', source: 'test' }, report })
  assert.doesNotMatch(printed, /[\u001b‮]/)
  assert.match(printed, /sealed U\+001B\[2JU\+001B\[HU\+001B\[8m/)
  assert.match(printed, /clock 2026-12-01 \(U\+001B\[32mVALID U\+202E\)/)
})
