// Release 8: a browser test's time limit of 60 s or more carries its reason in a comment directly above it.
//   node --test scripts/test-limits.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const E2E = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'e2e')
const LIMIT = /\b(?:test|testInfo)\.setTimeout\(\s*([\d_]+)\s*\)|\btest\.slow\(/

/** Every limit of 60 s or more (test.slow() is three times 30 s) with no // comment on the line above. */
function unexplained(name, text) {
  const lines = text.split('\n')
  return lines.flatMap((line, i) => {
    const m = line.match(LIMIT)
    if (!m || (m[1] && Number(m[1].replaceAll('_', '')) < 60_000)) return []
    return lines[i - 1]?.trim().startsWith('//') ? [] : [`${name}:${i + 1}: ${line.trim()}`]
  })
}

test('every browser test limit of 60 s or more has a reason directly above it', () => {
  const files = readdirSync(E2E).filter((f) => f.endsWith('.ts'))
  assert.ok(files.length > 0, 'no browser test files found')
  assert.deepEqual(files.flatMap((f) => unexplained(f, readFileSync(join(E2E, f), 'utf8'))), [])
})

test('the scan finds a long limit with no reason, and passes one with a reason or under 60 s', () => {
  assert.deepEqual(unexplained('a.spec.ts', "test('x', async () => {\n  test.setTimeout(90_000)\n})"), ['a.spec.ts:2: test.setTimeout(90_000)'])
  assert.deepEqual(unexplained('b.spec.ts', 'const a = 1\n  test.slow()'), ['b.spec.ts:2: test.slow()'])
  assert.deepEqual(unexplained('c.spec.ts', '  testInfo.setTimeout(60000) // a reason on the same line is not above it'), ['c.spec.ts:1: testInfo.setTimeout(60000) // a reason on the same line is not above it'])
  assert.deepEqual(unexplained('d.spec.ts', '  // Slow: 84 page loads, about 28 s here.\n  test.setTimeout(120_000)'), [])
  assert.deepEqual(unexplained('e.spec.ts', '  test.setTimeout(45_000)\n  window.setTimeout(done, 90_000)'), [])
})
