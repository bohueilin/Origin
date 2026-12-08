// Unit tests for scripts/lib/cli-mention.mjs (the honesty-lint rule of Release 8, T2B1.5).
// Run: node --test scripts/cli-mention.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cliMentionFailures } from './lib/cli-mention.mjs'
import { visibleText } from './lib/visible-text.mjs'

const page = (html) => [{ name: 'fixture.html', text: visibleText(html) }]
const CLAIM = '<main><p>Re-check a downloaded record in a terminal with verify-record.</p></main>'
const INDEPENDENT = '<main><p>Re-check a downloaded record in a terminal with verify-record. It runs Origin\'s own verifier code.</p></main>'

test('wording about a terminal check fails while the command does not exist', () => {
  assert.equal(cliMentionFailures(page(CLAIM), false).length, 1)
  assert.equal(cliMentionFailures(page('<p>You can re-check the record locally.</p>'), false).length, 1)
  assert.equal(cliMentionFailures(page('<p>Run it from the command line.</p>'), false).length, 1)
})

test('with the command, a page naming it passes only with the independence sentence', () => {
  assert.equal(cliMentionFailures(page(CLAIM), true).length, 1)
  assert.deepEqual(cliMentionFailures(page(INDEPENDENT), true), [])
})

test('a CSS comment about a command line is not visible text and passes', () => {
  const html = '<style>/* A command line wraps only at a space, never inside a word */</style><main><p>Proof</p></main>'
  assert.deepEqual(cliMentionFailures(page(html), false), [])
  assert.deepEqual(cliMentionFailures(page('<p>A command line wraps only at a space.</p>'), false), [])
})

test('/proof, with its CSS comment and its TR-A002 command, passes even without the record command', async () => {
  const { readFileSync } = await import('node:fs')
  const html = readFileSync(new URL('../apps/origin-web/proof.html', import.meta.url), 'utf8')
  assert.match(html, /A command line wraps only at a space/)
  assert.deepEqual(cliMentionFailures([{ name: 'proof.html', text: visibleText(html) }], false), [])
})
