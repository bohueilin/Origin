// A malformed request must fail at plan time and on re-derivation. No transport runs here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canonical, sha256 } from '../lib/oracle.mjs'
import { buildManifest, manifestProblem } from '../lib/record.mjs'
import { CONFIG } from './fixtures.mjs'

const FIRST = 'fireworks-t0-first'
const examples = Object.fromEntries(Object.keys(CONFIG.pilots).map((name) => [name, buildManifest(CONFIG, name)]))

// Exercise both entry points, including changes that leave every derived field intact.
function refuses(edit, reason, name = FIRST) {
  const config = structuredClone(CONFIG)
  const candidate = structuredClone(examples[name])
  edit(config.pilots[name], config.capability_profiles)
  edit(candidate.inputs.pilot, candidate.inputs.profiles)
  assert.throws(() => buildManifest(config, name), reason)
  assert.match(manifestProblem(candidate), reason)
}

test('an array cannot select the Fireworks adapter while escaping the paid checklist', () => {
  refuses(({ models }) => {
    models[2].provider = ['fireworks']
    delete models[2].eligibility
  }, /provider/)
})

test('GLM 5.3 requesting reasoning_effort none needs its own eligibility item, independent of label', () => {
  refuses(({ models }) => {
    models[3].label = 'second'
    delete models[3].eligibility.reasoning_effort_none_accepted_for_glm_5p3
  }, /eligibility must record reasoning_effort_none_accepted_for_glm_5p3/, 'fireworks-t0')
  const config = structuredClone(CONFIG)
  const name = 'fireworks-t0'
  config.pilots[name].models[3].eligibility.reasoning_effort_none_accepted_for_glm_5p3 = 'confirmed'
  const changed = buildManifest(config, name)
  assert.equal(manifestProblem(changed), null)
  assert.notEqual(sha256(canonical(changed)), sha256(canonical(examples[name])))
})

test('a paid pilot cannot claim that all token rates and its ceiling are zero', () => {
  refuses(({ models, limits }) => {
    Object.assign(models[2].rates, { input_usd_per_mtok: 0, cached_input_usd_per_mtok: 0, output_usd_per_mtok: 0 })
    limits.spend_ceiling_usd = 0
  }, /positive input and output/)
  for (const key of ['input_usd_per_mtok', 'output_usd_per_mtok']) {
    refuses(({ models }) => { models[2].rates[key] = 0 }, /positive input and output/)
  }
})

test('the uncached rate must bound cached input and the context must cover max_tokens', () => {
  refuses(({ models }) => { models[2].rates.cached_input_usd_per_mtok = 1 }, /cached input rate/)
  refuses(({ models }) => { models[2].context_window_tokens = 31 }, /context_window_tokens.*max_tokens/)
  refuses(({ models }) => { models[2].context_window_tokens = Number.MAX_SAFE_INTEGER }, /safe integer/)
  refuses(({ models }) => { models[2].rates.source_url = ' ' }, /source_url/)
})

test('model identity and pilot name are strings throughout planning and re-derivation', () => {
  refuses(({ models }) => { models[2].label = 7 }, /labels/)
  refuses(({ models }) => { models[2].model = null }, /model.*string/)
  refuses(({ models }) => { models[2].model = ' ' }, /model.*string/)
  assert.throws(() => buildManifest(CONFIG, [FIRST]), /pilot name/)
  const manifest = structuredClone(examples[FIRST])
  delete manifest.inputs.name
  assert.match(manifestProblem(manifest), /pilot name/)
})

test('capability lists cannot be strings that happen to contain a setting as a substring', () => {
  refuses((_, profiles) => { profiles.fireworks.decoding = 'max_tokens temperature reasoning_effort' }, /decoding.*array/)
  refuses((_, profiles) => { profiles.fireworks.tiers = 'no spot' }, /tiers.*array/)
})

test('a capability declaration cannot make the adapter send an unmapped deterministic mode', () => {
  refuses(({ models }, profiles) => {
    models[2].deterministic_mode_requested = true
    profiles.fireworks.deterministic_mode = 'supported'
  }, /deterministic mode is not supported/)
})

test('unmapped settings do not silently enter a manifest, or appear verbatim in an error', () => {
  const generic = (e) => /unsupported/.test(e.message) && !e.message.includes('sensitive')
  const config = structuredClone(CONFIG)
  config.pilots[FIRST].models[2]['sensitive-key'] = 'sensitive-value'
  assert.throws(() => buildManifest(config, FIRST), generic)
  refuses(({ models }) => { models[2].temperature = 0.8 }, /unsupported/)
  refuses(({ models }) => { models[2].script = {} }, /unsupported/)
  refuses(({ models }) => { models[0].tier = 'standard' }, /unsupported/)
  refuses(({ limits }) => { limits.max_spend = 1 }, /unsupported/)
  refuses((pilot) => { pilot.stream = true }, /unsupported/)
})

test('a mock script must name planned samples for that control and nonempty lists of known steps', () => {
  const id = 'control-oracle/support/sup-01/r1'
  for (const script of [
    { 'control-allow-all/support/sup-01/r1': ['ok'] },
    { [id]: 'malformed' }, { [id]: [] }, { [id]: ['typo'] }, { [id]: [['ok']] },
  ]) refuses(({ models }) => { models[0].script = script }, /mock script/, 'mock-example')
})

test('a loopback endpoint must be a string with a usable port', () => {
  for (const endpoint of [['http://127.0.0.1:30000/v1/chat/completions'], 'http://127.0.0.1:00/v1/chat/completions', 'http://[::1]:65536/v1/chat/completions']) {
    refuses(({ models }) => { models[2].endpoint = endpoint }, /SGLang endpoint/, 'sglang-mac')
  }
})

test('the loopback lane has a single HTTP model alongside its controls', () => {
  for (const source of ['sglang-mac', FIRST]) {
    refuses((pilot) => {
      pilot.repeats = 1
      pilot.limits.max_http_attempts = 60
      pilot.models.push({ ...CONFIG.pilots['sglang-mac'].models[2], label: 'other' })
    }, /SGLang.*only HTTP model/, source)
  }
})

test('an extra manifest field would make even an otherwise valid bundle fail its schema', () => {
  const manifest = structuredClone(examples[FIRST])
  manifest.unrecognised = true
  assert.match(manifestProblem(manifest), /unsupported/)
})
