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
    const r = await cli([join(BREAK, entry.file), '--json', '--now', entry.now, ...(entry.strict ? ['--strict'] : [])])
    return { entry, r, ms: Date.now() - started }
  }))
  for (const { entry, r, ms } of results) {
    const label = `${entry.file}${entry.strict ? ' --strict' : ''} at ${entry.now}`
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
      [fresh, '--max-bytes', '-1'], [fresh, '--max-bytes', '100'], ['--battery', 'nope'], [join(dir, 'no-observed-at.json'), '--now-from-record']]) {
      const r = await cli(args)
      assert.equal(r.code, 64, args.join(' '))
      assert.equal(r.stdout, '', args.join(' '))
    }
    const r = await cli([join(dir, 'no-observed-at.json'), '--now-from-record'])
    assert.match(r.stderr, /^--now-from-record needs the record's completeness\.freshness\.observed_at, and this record states none; pass --now instead\./)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the clock, the pin and the size limit are stated as the CLI used them', async () => {
  const fresh = join(BREAK, 'record-moderate-fresh.json')
  const own = await cli([fresh, '--now-from-record'])
  assert.equal(own.code, 0)
  assert.match(own.stdout.split('\n')[0], / · clock 2026-11-20T12:00:00\.000Z \(the record's own observed_at\)$/)
  assert.match(own.stdout, /checked against the record's own observed_at/)
  const device = await cli([fresh])
  assert.match(device.stdout.split('\n')[0], /\(device clock\)$/)
  const pinned = await cli([fresh, '--now', '2026-11-20T13:00:00Z', '--pin', 'abc123'])
  assert.equal(pinned.code, 0, 'a reference-check record stays UNTRUSTED with a pin, as on /verify')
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

test('with module.register absent (an old Node), the CLI exits 64 and says what it needs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'verify-record-'))
  try {
    writeFileSync(join(dir, 'no-register.mjs'), "import module from 'node:module'\ndelete module.register\n")
    const r = await run(['--import', join(dir, 'no-register.mjs'), CLI, join(BREAK, 'record-moderate-fresh.json')])
    assert.equal(r.code, 64)
    assert.equal(r.stderr, 'verify-record needs Node 20.6 or newer.\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the README output block is a real run of the README command, byte for byte except the commit', async () => {
  const readme = readFileSync(join(APP, 'README.md'), 'utf8')
  const command = readme.match(/^node apps\/origin-web\/scripts\/verify-record\.mjs .+$/m)[0]
  const block = readme.match(/<!-- verify-record output[^\n]*-->\n```text\n([\s\S]*?)```/)[1]
  const r = await run(command.split(' ').slice(1))
  assert.equal(r.code, 0)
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
      assert.equal(fresh.code, 0, node)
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
