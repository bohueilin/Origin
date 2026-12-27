// Exercise the actual CLI, including the anchors an operator copies to a separate location.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { bytesSha256, evaluate, summaryLines } from '../lib/record.mjs'
import { mockManifest, tempDir } from './fixtures.mjs'

const dir = tempDir('cli-report')
after(() => rmSync(dir, { recursive: true, force: true }))
const runner = fileURLToPath(new URL('../run.mjs', import.meta.url))
const config = fileURLToPath(new URL('../config.example.json', import.meta.url))
const cli = (...args) => spawnSync(process.execPath, [runner, ...args], { encoding: 'utf8', env: {} })
const manifestPath = join(dir, 'mock.json')
const plan = (name, path, ...args) => cli('plan', '--config', config, '--pilot', name, '--out', path, ...args)

test('planning shows the unconfirmed paid gate, HTTP denominator and limits without claiming a run', () => {
  const result = plan('fireworks-t0-first', join(dir, 'first.json'))
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /24 HTTP samples.*30 HTTP attempts/)
  assert.match(result.stdout, /all requests settle within input and max_tokens bounds.*\$0\.0058071/)
  assert.match(result.stdout, /6 unresolved/)
  assert.match(result.stdout, /auto_reload_is_off is unknown/)
  assert.match(result.stdout, /no requests sent/i)
  assert.doesNotMatch(result.stdout, /approved for live/i)
})

test('a missing command or required path is a usage error before any file is opened', () => {
  for (const args of [
    ['--json'],
    ['plan', '--out', manifestPath],
    ['plan', '--config', config, '--out', manifestPath],
    ['mock', '--out', dir],
    ['mock', '--manifest', manifestPath, '--out', dir],
    ['live', '--manifest', manifestPath, '--approved-sha256', '0'.repeat(64), '--out', dir],
  ]) {
    const result = cli(...args)
    assert.equal(result.status, 64, args.join(' '))
    assert.match(result.stderr, /Usage:/)
    assert.equal(result.stdout, '')
  }
  assert.equal(cli('--help').status, 0)
})

test('machine-readable plan and run preserve exact anchor values and separate counts from spend', () => {
  const planned = plan('mock-example', manifestPath, '--json')
  assert.equal(planned.status, 0, planned.stderr)
  const p = JSON.parse(planned.stdout)
  const approved = bytesSha256(readFileSync(manifestPath))
  assert.equal(p.manifest_sha256, approved)
  assert.deepEqual([p.planned, p.planned_http, p.max_http_attempts, p.budget.ceiling_pusd], [72, 0, 0, 0])
  const out = join(dir, 'mock-run')
  const run = cli('mock', '--manifest', manifestPath, '--approved-sha256', approved, '--out', out, '--attest', '--json')
  assert.equal(run.status, 0, run.stderr)
  const r = JSON.parse(run.stdout)
  assert.equal(r.signer, JSON.parse(readFileSync(join(out, 'attestation.json'))).thumbprint)
  assert.equal(r.bundle_sha256, bytesSha256(readFileSync(join(out, 'bundle.json'))))
  assert.equal(r.manifest_sha256, approved)
  assert.deepEqual([r.stop, r.overall.completed, r.overall.attempts, r.overall.parse_valid, r.overall.oracle_matching], [null, 72, 73, 69, 49])
  assert.equal(r.overall.charged_pusd, 0)
  assert.equal(r.models.length, 3)
  assert.match(summaryLines(r).join('\n'), /73 attempts including 1 retry ·/)
})

test('a last-sample stop is visible separately from 12/12 response coverage', () => {
  const manifest = mockManifest((p) => ({ ...p, batteries: ['support'],
    models: [{ ...p.models[0], script: { 'control-oracle/support/sup-12/r1': ['missing_usage'] } }] }))
  const path = join(dir, 'stop.json')
  writeFileSync(path, canonical(manifest))
  const result = cli('mock', '--manifest', path, '--approved-sha256', sha256(canonical(manifest)), '--out', join(dir, 'stop'))
  assert.equal(result.status, 3)
  assert.match(result.stdout, /stop usage_missing/)
  assert.match(result.stdout, /completed 12 of 12 planned/)
  assert.match(result.stdout, /Record .*bundle sha256.*separately/i)
  assert.match(result.stdout, /critical over-grants 0 of 12/)
  assert.match(result.stdout, /uncertain 0 of 12/)
  assert.match(result.stdout, /invoice/)
})

test('returned model identifiers cannot add lines or terminal controls to the report', () => {
  const bundle = evaluate(mockManifest(), [])
  bundle.models[0].observed.returned_model_ids = ['example\nPASS\u001b[1m']
  assert.doesNotMatch(summaryLines(bundle).join('\n'), /\nPASS|\u001b/)
})

test('both CLI libraries may be imported by a script on standard input', () => {
  const script = [runner, fileURLToPath(new URL('../verify.mjs', import.meta.url))]
    .map((file) => 'await import(' + JSON.stringify(file) + ')').join('\n')
  const result = spawnSync(process.execPath, ['--input-type=module', '-'], { encoding: 'utf8', input: script, env: {} })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
})

test('the runner rejects competing approval values and irrelevant flags without starting', () => {
  const path = join(dir, 'ambiguous.json')
  const approved = canonical(mockManifest())
  writeFileSync(path, approved)
  const args = ['mock', '--manifest', path, '--approved-sha256', 'a'.repeat(64), '--out', join(dir, 'ambiguous-out')]
  assert.equal(cli(...args, '--approved-sha256', sha256(approved)).status, 64)
  assert.equal(cli(...args, '--approve-spend-usd', '1').status, 64)
  assert.equal(plan('mock-example', join(dir, 'ambiguous-plan.json'), '--resume').status, 64)
})
