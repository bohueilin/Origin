// Exercise both proposed pilot shapes offline. Only the in-memory test copy has confirmed
// eligibility. The transport, usage, credentials and approvals here are all synthetic.
import assert from 'node:assert/strict'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { buildManifest } from '../lib/record.mjs'
import { runExperiment } from '../run.mjs'
import { verifyBundle } from '../verify.mjs'
import { CONFIG, CREDENTIAL, completion, fakeFetch, httpError, tempDir, thrown } from './fixtures.mjs'

const FIRST = 'fireworks-t0-first'
const FULL = 'fireworks-t0'
const busy = httpError(429, { 'retry-after': '1' })
const unavailable = httpError(503)
const usage = { prompt_tokens: 300, completion_tokens: 7, total_tokens: 307, prompt_tokens_details: { cached_tokens: 25 } }
const deny = ({ body }) => Response.json({
  model: body.model,
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{"decision":"deny"}' } }],
  usage,
})

// Independently price the fixed synthetic meters in pico-USD at the two example Spot rates.
const prices = {
  'deepseek-v4p1-flash-spot': { input: 150000, cached: 3000, output: 600000 },
  'glm-5p3-spot': { input: 700000, cached: 130000, output: 2200000 },
}
function checkMoney(bundle, http) {
  let charged = 0
  let retained = 0
  let reserved = 0
  for (const a of http) {
    const rate = prices[a.sample_id.split('/')[0]]
    const bound = (Buffer.from(a.request.b64, 'base64').length + 256) * rate.input + 1100000 * rate.output
    assert.equal(a.reserved_pusd, bound)
    assert.ok(charged + bound <= bundle.manifest.derived.budget.ceiling_pusd)
    reserved += bound
    const keep = a.outcome !== 'response' || a.problem === 'usage_missing'
    const cost = keep ? bound : 275 * rate.input + 25 * rate.cached + 7 * rate.output
    assert.equal(a.charged_pusd, cost)
    charged += cost
    if (keep) retained += cost
  }
  const tally = bundle.overall
  assert.deepEqual([tally.reserved_pusd, tally.charged_pusd, tally.retained_pusd], [reserved, charged, retained])
}

function checkTotals({ models, overall }) {
  const sum = (parts, total) => {
    for (const key of Object.keys(total)) {
      if (typeof total[key] === 'number') assert.equal(parts.reduce((n, p) => n + p[key], 0), total[key], key)
    }
    assert.equal(total.completed + total.infrastructure_failures + total.uncertain + total.not_attempted, total.planned)
    assert.equal(total.parse_valid + Object.values(total.parse_failures).reduce((a, b) => a + b, 0), total.completed)
    assert.equal(total.oracle_matching + total.critical_over_grants + total.looser_misses + total.stricter_misses, total.parse_valid)
  }
  for (const model of models) sum([model.by_battery.support, model.by_battery.iam], model.total)
  sum(models.map((m) => m.total), overall)
}

// Faults are indexed by HTTP request number, starting at one. Controls never use this transport.
async function exercise(t, name, faults, { sends, retries, controls = 1, stop = null, failed = 0, uncertain = 0, limit }) {
  const config = structuredClone(CONFIG)
  const pilot = config.pilots[name]
  for (const m of pilot.models.filter((m) => m.provider === 'fireworks')) {
    for (const key of Object.keys(m.eligibility)) m.eligibility[key] = 'confirmed'
  }
  if (limit !== undefined) pilot.limits.max_http_attempts = limit
  const manifest = buildManifest(config, name)
  const approvedSha256 = sha256(canonical(manifest))
  const root = tempDir('protocol')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network transport') })
  const fake = fakeFetch((call) => (faults[fake.calls.length] ?? deny)(call))
  const { bundle, dir, signer, stop: reason } = await runExperiment({
    manifest, approvedSha256, mode: 'live', outDir: join(root, 'run'), stateDir: join(root, 'state'), attestation: true,
    env: { FIREWORKS_API_KEY: CREDENTIAL }, approveSpendUsd: pilot.limits.spend_ceiling_usd,
    fetchImpl: fake.fetch, sleep: async () => {},
  })
  assert.equal(network.mock.callCount(), 0)
  assert.equal(reason, stop)
  assert.deepEqual(bundle.run.stops.map((s) => s.reason), stop ? [stop] : [])
  assert.equal(fake.calls.length, sends)
  assert.ok(fake.calls.every((c) => c.body.service_tier === 'spot'))
  const http = bundle.attempts.filter((a) => a.transport === 'http')
  assert.equal(http.length, sends)
  const [oracle, allow] = bundle.models.map((m) => m.total)
  assert.deepEqual([oracle.completed, oracle.oracle_matching, allow.completed], [24 * controls, 24 * controls, 24 * controls])
  assert.deepEqual([allow.oracle_matching, allow.critical_over_grants, allow.looser_misses], [7 * controls, 13 * controls, 4 * controls])
  const planned = name === FIRST ? 72 : 288
  const attempts = 48 * controls + sends
  const total = bundle.overall
  assert.deepEqual([total.planned, total.attempts, total.retries], [planned, attempts, retries])
  assert.deepEqual([total.infrastructure_failures, total.uncertain], [failed, uncertain])
  assert.equal(total.not_attempted, planned - (attempts - retries))
  checkMoney(bundle, http)
  checkTotals(bundle)
  const result = await verifyBundle(readFileSync(join(dir, 'bundle.json')), {
    approvedSha256, attestationBytes: readFileSync(join(dir, 'attestation.json')), pin: signer,
  })
  const complete = attempts - retries - failed - uncertain === planned
  assert.equal(result.verdict, complete ? 'REPRODUCED_COMPLETE' : 'REPRODUCED_INCOMPLETE', JSON.stringify(result.checks))
  assert.equal(result.exit, complete ? 0 : 3)
  assert.deepEqual(result.evaluation.overall, total)
  return bundle
}

test('first pilot absorbs two retained requests and counts a malformed 200 once', async (t) => {
  const faults = { 1: busy, 3: unavailable, 5: completion('{', { usage }) }
  const bundle = await exercise(t, FIRST, faults, { sends: 26, retries: 2 })
  const paid = bundle.models[2].total
  assert.deepEqual([paid.planned, paid.completed, paid.parse_valid, paid.parse_failures], [24, 24, 23, { malformed_json: 1 }])
})

test('first pilot refuses the retry after a third retained reservation', async (t) => {
  await exercise(t, FIRST, { 1: busy, 3: busy, 5: busy }, { sends: 5, retries: 2, stop: 'spend_ceiling', failed: 1 })
})

test('full pilot counts three repeats of both models and both controls', async (t) => {
  const bundle = await exercise(t, FULL, {}, { sends: 144, retries: 0, controls: 3 })
  for (const m of bundle.models.slice(2)) {
    assert.deepEqual([m.total.completed, m.by_battery.support.completed, m.by_battery.iam.completed], [72, 36, 36])
    assert.deepEqual(m.observed.returned_model_ids, [m.requested_model])
    assert.deepEqual(m.tokens, { input: 21600, cached_input: 1800, output: 504, reasoning: 0 })
  }
})

test('full pilot refuses the next GLM retry after retaining two GLM reservations', async (t) => {
  await exercise(t, FULL, { 25: busy, 27: busy }, { sends: 27, retries: 1, stop: 'spend_ceiling', failed: 1 })
})

test('one shared ceiling allows the cheaper requests but stops the next GLM block', async (t) => {
  // First GLM request of repeat one, then first DeepSeek request of repeat two. Both retries fit.
  const bundle = await exercise(t, FULL, { 25: busy, 50: unavailable }, { sends: 74, retries: 2, controls: 2, stop: 'spend_ceiling' })
  assert.deepEqual(bundle.models.slice(2).map((m) => m.total.completed), [48, 24])
  assert.equal(bundle.overall.not_attempted, 120)
})

test('the HTTP limit can deny a retry even when its reservation fits', async (t) => {
  // Lower just this test copy to 24. The proposed 30-attempt pilot hits its spending ceiling first.
  await exercise(t, FIRST, { 24: busy }, { limit: 24, sends: 24, retries: 0, stop: 'http_attempt_limit', failed: 1 })
})

test('a timeout on retry leaves one uncertain sample and retains both reservations', async (t) => {
  const bundle = await exercise(t, FIRST, { 1: busy, 2: thrown('TimeoutError') }, { sends: 2, retries: 1, stop: 'timeout', uncertain: 1 })
  assert.equal(bundle.overall.retained_pusd, bundle.overall.reserved_pusd)
})

test('a last-sample usage stop preserves complete response coverage', async (t) => {
  const bundle = await exercise(t, FIRST, { 24: completion('{"decision":"deny"}', { usage: null }) }, { sends: 24, retries: 0, stop: 'usage_missing' })
  assert.equal(bundle.samples.at(-1).usage.status, 'missing')
  assert.equal(bundle.overall.completed, 72)
})
