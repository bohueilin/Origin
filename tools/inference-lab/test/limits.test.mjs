import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { test } from 'node:test'
import { retryWait } from '../lib/audit.mjs'
import { pusdPerToken, usdToPusd } from '../lib/budget.mjs'
import { canonical } from '../lib/oracle.mjs'
import { verifyBundle } from '../verify.mjs'
import { completion, fakeFetch, httpError, liveManifest, runLive } from './fixtures.mjs'

const deny = completion('{"decision":"deny"}')
const verify = (b) => verifyBundle(Buffer.from(canonical(b)), { approvedSha256: b.manifest_sha256 })
function cleanup(t, { dir, stateDir }) {
  t.after(() => { for (const d of [dir, stateDir]) rmSync(d, { recursive: true, force: true }) })
}

test('only exact currency units are allowed, including very small rates and ceilings', () => {
  for (const fn of [pusdPerToken, usdToPusd]) {
    for (const bad of [1e-14, Infinity, NaN, 1e20, -1, '1']) assert.throws(() => fn(bad), TypeError)
  }
  assert.equal(pusdPerToken(0.000001), 1)
  assert.equal(pusdPerToken(0.000249), 249)
  assert.equal(usdToPusd(0.29), 290_000_000_000)
})

test('a monetary overflow stops with the raw report and a verifiable retained reservation', async (t) => {
  const usage = { prompt_tokens: 300, completion_tokens: 50_000_000_000 }
  const fake = fakeFetch(completion('{"decision":"deny"}', { usage }))
  const run = await runLive(liveManifest(), fake.fetch)
  cleanup(t, run)
  assert.equal(fake.calls.length, 1)
  assert.equal(run.stop, 'usage_cost_out_of_range')
  const [a] = run.bundle.attempts
  assert.equal(a.charged_pusd, a.reserved_pusd)
  assert.deepEqual(JSON.parse(Buffer.from(a.response.b64, 'base64')).usage, usage)
  assert.equal((await verify(run.bundle)).verdict, 'REPRODUCED_INCOMPLETE')
})

test('only an absent Retry-After uses the default. Invalid or ambiguous values cannot authorize a retry', () => {
  const { limits } = liveManifest().inputs.pilot
  const failed = { started_at: '2026-12-01T00:00:00.000Z', latency_ms: 500, outcome: 'http_error', http_status: 503, attempt_no: 1 }
  const wait = (headers) => retryWait({ ...failed, response: { headers } }, limits)
  assert.equal(wait({}), 10)
  for (const value of ['-1', '1.5', '+1', '', 'sometime', '0, 999', '2026-01-01', 'Sun, 30 Feb 2025 00:00:00 GMT', 42, null]) {
    assert.equal(wait({ 'retry-after': value }), null, String(value))
  }
  for (const seconds of [0, 1, 30, 31]) {
    const expected = seconds > 30 ? null : seconds
    assert.equal(wait({ 'retry-after': String(seconds) }), expected)
    const date = new Date(Date.parse(failed.started_at) + seconds * 1000).toUTCString()
    assert.equal(wait({ 'retry-after': date }), expected)
  }
})

test('the transport records one redirect response and never follows it', async (t) => {
  const requests = []
  const run = await runLive(liveManifest(), async (_, init) => {
    requests.push(init.redirect)
    return httpError(307, { location: 'https://example.invalid/' })()
  })
  cleanup(t, run)
  assert.deepEqual(requests, ['manual'])
  assert.equal(run.stop, 'http_307')
  assert.equal((await verify(run.bundle)).verdict, 'REPRODUCED_INCOMPLETE')
})

test('retry metadata and byte encodings cannot silently bypass the shared audit', async (t) => {
  const run = await runLive(liveManifest(), fakeFetch(httpError(429, { 'retry-after': '1' }), deny).fetch)
  cleanup(t, run)
  for (const edit of [
    (a) => { a.response.headers = { 'Retry-After': '3600' } },
    (a) => { a.response.headers['retry-after'] = 'NaN' },
    (a) => { a.latency_ms = null },
    (a) => { a.response.b64 += '?' },
    (a) => { a.started_at = 'invalid' },
  ]) {
    const copy = structuredClone(run.bundle)
    edit(copy.attempts[0])
    assert.equal((await verify(copy)).verdict, 'MISMATCH', String(edit))
  }
})

test('replayed bytes and kept headers fit the same limits as captured replies', async (t) => {
  const run = await runLive(liveManifest(), fakeFetch(deny).fetch)
  cleanup(t, run)
  const { bytesSha256 } = await import('../lib/record.mjs')
  for (const location of ['body', 'header']) {
    const altered = structuredClone(run.bundle)
    const { response } = altered.attempts[0]
    if (location === 'body') {
      const bytes = Buffer.concat([Buffer.from(response.b64, 'base64'), Buffer.alloc(65536, 32)])
      response.b64 = bytes.toString('base64')
      response.sha256 = bytesSha256(bytes)
    } else response.headers['x-request-id'] = 'a'.repeat(8192)
    assert.equal((await verify(altered)).verdict, 'MISMATCH')
  }
})

test('a displayed budget bound never rounds down by a fraction of a microdollar', async () => {
  const { formatUsd } = await import('../lib/budget.mjs')
  for (const [pusd, displayed] of [
    [0, '$0.000000'], [1, '$0.000000000001'], [660224100000, '$0.6602241'],
    [5807100000, '$0.0058071'], [2421037400000, '$2.4210374'], [Number.MAX_SAFE_INTEGER, '$9007.199254740991'],
  ]) assert.equal(formatUsd(pusd), displayed)
})
