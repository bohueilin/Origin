// Release 8: a browser test's time limit of 60 s or more carries its reason in a comment directly above it.
//   node --test scripts/test-limits.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TESTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests')
const LIMIT = /\b(?:test|testInfo)\.setTimeout\(([^)]*)\)|\.configure\(.*\btimeout:\s*([^,}]*)|\btest\.slow\(/

/**
 * Every limit of 60 s or more with no // comment on the line above. test.slow() is three times
 * 30 s, 0 turns the limit off, and a value that is not a number literal is counted as long.
 */
function unexplained(name, text) {
  const lines = text.split('\n')
  return lines.flatMap((line, i) => {
    const m = line.match(LIMIT)
    if (!m) return []
    const value = (m[1] ?? m[2])?.trim() ?? ''
    const ms = /^[\d_]+$/.test(value) ? Number(value.replaceAll('_', '')) : Infinity
    if (ms > 0 && ms < 60_000) return []
    return lines[i - 1]?.trim().startsWith('//') ? [] : [`${name}:${i + 1}: ${line.trim()}`]
  })
}

test('every browser test limit of 60 s or more has a reason directly above it', () => {
  for (const dir of ['e2e', 'csp', 'bundle']) {
    const files = readdirSync(join(TESTS, dir)).filter((f) => f.endsWith('.ts'))
    assert.ok(files.length > 0, `no browser test files found in tests/${dir}`)
    assert.deepEqual(files.flatMap((f) => unexplained(`${dir}/${f}`, readFileSync(join(TESTS, dir, f), 'utf8'))), [])
  }
})

test('the scan finds a long limit with no reason, and passes one with a reason or under 60 s', () => {
  assert.deepEqual(unexplained('a.spec.ts', "test('x', async () => {\n  test.setTimeout(90_000)\n})"), ['a.spec.ts:2: test.setTimeout(90_000)'])
  assert.deepEqual(unexplained('b.spec.ts', 'const a = 1\n  test.slow()'), ['b.spec.ts:2: test.slow()'])
  assert.deepEqual(unexplained('c.spec.ts', '  testInfo.setTimeout(60000) // a reason on the same line is not above it'), ['c.spec.ts:1: testInfo.setTimeout(60000) // a reason on the same line is not above it'])
  assert.deepEqual(unexplained('d.spec.ts', '  // Slow: 84 page loads, about 28 s here.\n  test.setTimeout(120_000)'), [])
  assert.deepEqual(unexplained('e.spec.ts', '  test.setTimeout(45_000)\n  window.setTimeout(done, 90_000)'), [])
  assert.deepEqual(unexplained('f.spec.ts', '  test.setTimeout(0)'), ['f.spec.ts:1: test.setTimeout(0)'])
  assert.deepEqual(unexplained('g.spec.ts', '  testInfo.setTimeout(testInfo.timeout * 3)'), ['g.spec.ts:1: testInfo.setTimeout(testInfo.timeout * 3)'])
  assert.deepEqual(unexplained('h.spec.ts', '  test.describe.configure({ timeout: 300_000 })'), ['h.spec.ts:1: test.describe.configure({ timeout: 300_000 })'])
  assert.deepEqual(unexplained('i.spec.ts', "  test.describe.configure({ mode: 'serial', timeout: 20_000 })"), [])
})
