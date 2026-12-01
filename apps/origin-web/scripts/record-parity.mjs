// The parity gate, Node side (Release 8, T2B1.3; run in `npm run gates`). For every corpus input:
// canonical(JSON.parse(text)), its SHA-256 (node:crypto) and the report verify-record --json gives
// at a fixed clock. It checks the hand-written expectations in src/verify/fixtures/canon/, and that
// scripts/verify-tr-a002.mjs's own canonical copy agrees with the shared one on every input. The
// browsers' side is tests/e2e/r8-t2b1-record-parity.spec.ts, over the same corpus.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical } from '@origin/evidence/env-evidence'
import { canonical as trA002Canonical } from './verify-tr-a002.mjs'
import { FIXTURES, loadCorpus, nodeResult } from './lib/record-corpus.mjs'

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex')

/** The first byte offset at which two strings' UTF-8 bytes differ, or -1. */
export function firstDifference(a, b) {
  const [x, y] = [Buffer.from(String(a), 'utf8'), Buffer.from(String(b), 'utf8')]
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) if (x[i] !== y[i]) return i
  return -1
}

export async function nodeParity() {
  const corpus = await loadCorpus()
  const expected = JSON.parse(readFileSync(join(FIXTURES, 'canon/expected.json'), 'utf8')).cases
  const failures = []
  const differ = (name, runtime, what, got, want) => {
    const at = firstDifference(got, want)
    if (at >= 0) failures.push(`${name} (${runtime}): ${what} differs at byte ${at}`)
  }
  const results = {}
  for (const { name, text } of corpus) {
    const r = await nodeResult(text, canonical, sha256)
    results[name] = r
    let own
    try { own = trA002Canonical(JSON.parse(text.trim())) } catch (e) { own = `throws ${e instanceof SyntaxError ? 'SyntaxError' : 'other'}` }
    differ(name, 'node, verify-tr-a002.mjs canonical', 'canonical', own, r.canonical)
    const file = name.replace(/^fixtures\/canon\//, '')
    if (expected[file]) {
      differ(name, 'node', 'canonical against canon/expected.json', r.canonical, expected[file].canonical)
      differ(name, 'node', 'sha256 against canon/expected.json', r.sha256, expected[file].sha256)
    }
  }
  const missing = Object.keys(expected).filter((file) => !results[`fixtures/canon/${file}`])
  for (const file of missing) failures.push(`canon/${file} is in expected.json but not in the corpus`)
  return { count: corpus.length, failures, results }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { count, failures } = await nodeParity()
  for (const failure of failures) console.log(`FAIL  ${failure}`)
  console.log(failures.length ? `record-parity: ${failures.length} difference(s) over ${count} inputs` : `record-parity: Node agrees with the canon expectations and with verify-tr-a002.mjs's canonical on all ${count} inputs`)
  process.exit(failures.length ? 1 : 0)
}
