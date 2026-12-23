// The record format gate (Release 8, T2B2): docs/RECORD_FORMAT.md and the 1.1.0 JSON Schema
// against the code they describe.
//
//   node --test scripts/record-format.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { validateActionRunEvidence } from '@origin/evidence/action-run-evidence'
import { batteryBytes } from '../apps/origin-web/scripts/batteries.mjs'
import { checkText } from './lib/banned.mjs'
import { unsupportedKeywords, validate } from './lib/schema-subset.mjs'
import { PAGE, ROOT, SCHEMA, fieldRows, regenerate } from './record-format-fields.mjs'

const page = readFileSync(PAGE, 'utf8')
const schema = JSON.parse(readFileSync(SCHEMA, 'utf8'))
const BREAK = join(ROOT, 'apps/origin-web/src/verify/fixtures/break')
const manifest = JSON.parse(readFileSync(join(BREAK, 'manifest.json'), 'utf8'))

test('the worked example recomputes from the support battery', () => {
  const bytes = batteryBytes('support-gym-v1')
  const block = page.slice(page.indexOf('<!-- worked example'))
  assert.equal(block.match(/- bytes: `(\d+)`/)[1], String(bytes.length))
  assert.equal(block.match(/- first 120 characters: `(.+)`/)[1], bytes.toString('utf8').slice(0, 120))
  assert.equal(block.match(/- sha256: `([0-9a-f]{64})`/)[1], createHash('sha256').update(bytes).digest('hex'))
})

test('the generated field and verdict tables equal what the code generates now', () => {
  assert.equal(regenerate(page), page, 'run node scripts/record-format-fields.mjs and commit the result')
  // "used today" and "reserved" against a record the page's code made: a used field holds a value.
  const record = JSON.parse(readFileSync(join(BREAK, 'record-moderate-fresh.json'), 'utf8'))
  for (const [field, , today] of fieldRows().filter(([f]) => !f.includes('[]'))) {
    const value = field.split('.').reduce((v, k) => v?.[k], record)
    assert.equal(value === null, today !== 'used today', `${field} is ${JSON.stringify(value)} but the table says ${today}`)
  }
})

test('every file and file:line the page names exists', () => {
  const refs = [...page.matchAll(/`((?:apps|packages|scripts|docs|tools)\/[\w./-]+?)(?::(\d+))?`/g)]
  assert.ok(refs.length > 20, `only ${refs.length} references found`)
  for (const [, path, line] of refs) {
    const file = join(ROOT, path)
    assert.ok(existsSync(file), `${path} does not exist`)
    if (line) {
      const lines = readFileSync(file, 'utf8').split('\n')
      assert.ok(Number(line) <= lines.length && lines[Number(line) - 1].trim() !== '', `${path}:${line} is past the end or blank`)
    }
  }
  assert.ok(page.includes('apps/origin-web/docs/schemas/action-run-evidence-1.1.0.schema.json'), 'the page links the schema')
})

test('each evidence.ts digest row and each clock line points at the code it names', () => {
  const at = (path, line) => readFileSync(join(ROOT, path), 'utf8').split('\n')[Number(line) - 1]
  const rows = [...page.matchAll(/^\| `[\w.[\]]*?(\w+)`.*`(apps\/origin-web\/src\/reference-check\/evidence\.ts):(\d+)`/gm)]
  assert.equal(rows.length, 7)
  for (const [, field, path, line] of rows) assert.ok(at(path, line).includes(field), `${path}:${line} does not hold ${field}`)
  for (const [path, text] of [['apps/origin-web/src/verify/VerifyPage.tsx', 'new Date()'], ['apps/origin-web/src/reference-check/ReferenceCheckPage.tsx', 'maxAgeMs'], ['apps/origin-web/scripts/verify-record.mjs', 'new Date()']]) {
    const line = page.match(new RegExp(`${path.replaceAll('.', '\\.')}:(\\d+)`))[1]
    assert.ok(at(path, line).includes(text), `${path}:${line} does not hold ${text}`)
  }
})

test('the page reads as the Honesty Lock requires', () => {
  assert.deepEqual(checkText(page), [])
  assert.match(page, /reads \*\*UNTRUSTED\*\* when intact and inside its freshness\s+window[^.]*VOID past it/)
  assert.match(page, /reserved and are always `null` today/)
  assert.doesNotMatch(page, /\bproves?\b|\bcertifi|\bguarantee|\bindependent(ly)? verif/i)
})

// The schema gate: returns its failures. Every fixture the validator rejects for shape must fail
// the schema; every other 1.1.0 record must pass; shape breaks made here must fail both.
export function schemaGate(s) {
  const failures = unsupportedKeywords(s).map((k) => `unsupported keyword ${k}`)
  const shapeOk = (value) => validateActionRunEvidence(value).dimensions.structure
  for (const file of readdirSync(BREAK).filter((f) => f.endsWith('.json') && !['manifest.json', 'test-keys.json'].includes(f))) {
    let value
    try { value = JSON.parse(readFileSync(join(BREAK, file), 'utf8')) } catch { continue } // not JSON: nothing for a schema to judge
    const schemaOk = validate(s, value).length === 0
    if (!shapeOk(value) && schemaOk) failures.push(`${file}: the validator rejects its shape, the schema accepts it`)
    if (shapeOk(value) && value.schema_version === '1.1.0' && !schemaOk) failures.push(`${file}: a well-formed 1.1.0 record fails the schema: ${validate(s, value)[0]}`)
  }
  const base = JSON.parse(readFileSync(join(BREAK, 'record-moderate-fresh.json'), 'utf8'))
  const breaks = {
    'an extra top-level field': (r) => { r.extra = 1 },
    'an extra field in completeness.freshness': (r) => { r.completeness.freshness.zone = 'UTC' },
    'subject.run_id missing': (r) => { delete r.subject.run_id },
    'a digest in capitals': (r) => { r.subject.model_digest = r.subject.model_digest.toUpperCase() },
    'a reserved field set': (r) => { r.identity.tenant_id = 7 },
    // The canon/ case: 9007199254740993 parses to 2^53, past the largest safe integer.
    'evaluation.summary.total = 9007199254740993': (r) => { r.evaluation.summary.total = JSON.parse(readFileSync(join(ROOT, 'apps/origin-web/src/verify/fixtures/canon/max-safe-plus-two.json'), 'utf8')) },
  }
  for (const [name, edit] of Object.entries(breaks)) {
    const value = structuredClone(base)
    edit(value)
    if (shapeOk(value)) failures.push(`${name}: the validator accepts it, so it is not a shape break`)
    if (validate(s, value).length === 0) failures.push(`${name}: the schema accepts it`)
  }
  return failures
}

test('the 1.1.0 schema uses only checked keywords and agrees with the validator on shape', () => {
  assert.deepEqual(schemaGate(schema), [])
})

test('a schema with additionalProperties removed fails the gate', () => {
  const loose = JSON.parse(JSON.stringify(schema), (key, value) => (key === 'additionalProperties' ? undefined : value))
  assert.ok(schemaGate(loose).some((f) => f.includes('extra') && f.includes('the schema accepts it')))
})

test('schema-valid is not verified: the break fixtures the schema cannot judge', () => {
  const judged = [...new Set(manifest.fixtures.filter((e) => e.verdict === 'VOID' && e.file.startsWith('record-')).map((e) => e.file))]
  const cannot = judged.filter((file) => validate(schema, JSON.parse(readFileSync(join(BREAK, file), 'utf8'))).length === 0)
    .map((file) => `${file}: VOID, first failed ${manifest.fixtures.find((e) => e.file === file && e.verdict === 'VOID').first_failed}`)
  console.log(`schema-valid is not verified (${cannot.length}):\n${cannot.map((c) => `  ${c}`).join('\n')}`)
  // Signature, replay and freshness are beyond a schema: each must appear.
  for (const check of ['signature', 'replay', 'freshness', 'digest']) assert.ok(cannot.some((c) => c.endsWith(check)), `no ${check} fixture listed`)
})

test('every repository link the record pages and the explainer add points at a file in this tree', () => {
  const sources = ['apps/origin-web/src/shared/recheck.ts', 'apps/origin-web/reference-check-vs-runtime.html']
  const paths = sources.flatMap((s) => [...readFileSync(join(ROOT, s), 'utf8').matchAll(/blob\/(?:main|\$\{[^}]+\})\/([\w./-]+)/g)].map((m) => m[1]))
  for (const path of ['docs/RECORD_FORMAT.md', 'apps/origin-web/src/verify/detect.mjs']) assert.ok(paths.includes(path), `${path} is not linked`)
  for (const path of paths) assert.ok(existsSync(join(ROOT, path)), `${path} does not exist`)
})
