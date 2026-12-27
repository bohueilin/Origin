// The run manifest, the evaluation of recorded attempts, and the evaluation bundle.
//
// A manifest is the pilot as written plus everything derived from it and this checkout's corpus
// (planned samples, corpus identity, budget). Re-deriving from its inputs must give its derived
// part byte for byte, so its sha256, approved out of band, pins the whole experiment.
// The bundle is a separate research format: it is not an Action/Run record and not a ScoreReceipt,
// and nothing in it is a model-produced score.
import { createHash } from 'node:crypto'
import * as mock from '../adapters/mock.mjs'
import * as fireworks from '../adapters/fireworks.mjs'
import * as sglang from '../adapters/sglang.mjs'
import { HARD_CEILING_USD, formatUsd, pusdPerToken, reservationPusd, usdToPusd } from './budget.mjs'
import { BATTERY_IDS, CONTROL_IDS, OUTPUT_SCHEMA, buildMessages, canonical, corpusIdentity, generateSigningKey, scoreDecision, sha256, signSigil, trustedSources } from './oracle.mjs'
import { PARSER_VERSION, T0_MAX_HTTP_ATTEMPTS, normalizeCompletion } from './parse.mjs'

export const MANIFEST_FORMAT = 'origin.inference-lab.run-manifest'
export const BUNDLE_FORMAT = 'origin.inference-lab.evaluation-bundle'
export const FORMAT_VERSION = '1.0.0'
export const MAX_BUNDLE_BYTES = 64 * 1024 * 1024
export const MAX_ATTESTATION_BYTES = 64 * 1024
export const ADAPTERS = { mock, fireworks, sglang }
export { T0_MAX_HTTP_ATTEMPTS }
export const LIMITATIONS = [
  'Synthetic shipped batteries (24 tasks): an integration experiment, not a model ranking and not evidence about any real system.',
  'Scores are recomputed by the deterministic oracle from saved response bytes; nothing here is a model-produced score.',
  'Provider provenance is not established: returned model IDs and headers are what responses state, and a recorder signature does not show that a provider produced a response.',
  'Managed model revision, runtime and grammar backend are unknown unless the capability profile says otherwise.',
  'Latency is end-to-end as this host measured it, non-streaming; time to first token was not measured.',
  'Costs are estimates from stated usage and the manifest rates, not invoices; retained reservations over-state spend.',
  'Repeats at temperature 0 are not a determinism claim; the provider does not guarantee repeatable sampling.',
]

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
/** sha256 of raw bytes (request and response bodies are hashed as sent and received). */
export const bytesSha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const fail = (message) => { throw new TypeError(`manifest: ${message}`) }
const transportOf = (model) => (model.provider === 'mock' ? 'mock' : 'http')
const hasText = (v) => typeof v === 'string' && v.trim() !== ''
const stringList = (v) => Array.isArray(v) && v.every(hasText)
const MODEL_FIELDS = ['label', 'provider', 'model', 'endpoint', 'decoding', 'deterministic_mode_requested']
const HTTP_FIELDS = [...MODEL_FIELDS, 'context_window_tokens', 'context_window_basis', 'rates']
const FIELDS_BY_PROVIDER = {
  mock: [...MODEL_FIELDS, 'control', 'script'],
  fireworks: [...HTTP_FIELDS, 'tier', 'eligibility'],
  sglang: HTTP_FIELDS,
}
const LIMIT_FIELDS = ['spend_ceiling_usd', 'concurrency', 'max_http_attempts', 'max_retries_per_sample', 'max_retry_wait_s', 'retry_wait_without_header_s', 'input_overhead_tokens', 'request_timeout_ms']

function onlyFields(record, allowed, where) {
  // An unrecognised field might contain a credential. Echo neither its name nor its value.
  if (Object.keys(record).some((key) => !allowed.includes(key))) fail(`${where}: unsupported setting`)
}

function checkPricing(m) {
  if (!Number.isSafeInteger(m.context_window_tokens) || m.context_window_tokens < 1) fail(`${m.label}: context_window_tokens (the output bound a reservation uses) is required`)
  if (m.context_window_tokens < m.decoding.max_tokens) fail(`${m.label}: context_window_tokens cannot be smaller than max_tokens`)
  if (!isRecord(m.rates) || !hasText(m.rates.source_url) || !hasText(m.rates.source_fetched)) fail(`${m.label}: rates need source_url and source_fetched`)
  const rates = ratesOf(m)
  if (m.provider === 'fireworks' && (!rates.input || !rates.output)) fail(`${m.label}: a paid model needs positive input and output rates`)
  // The reservation prices every input token at the uncached rate.
  if (rates.cached_input > rates.input) fail(`${m.label}: the cached input rate cannot exceed the uncached input rate`)
}

function checkFireworks(m, profile) {
  if (!stringList(profile.tiers)) fail(`${m.label}: profile tiers must be a string array`)
  const required = [...fireworks.REQUIRED_ELIGIBILITY]
  if (m.model === 'accounts/fireworks/models/glm-5p3' && m.decoding.reasoning_effort === 'none') required.push('reasoning_effort_none_accepted_for_glm_5p3')
  const states = isRecord(m.eligibility) ? m.eligibility : {}
  const missing = required.filter((key) => !Object.hasOwn(states, key))
  if (missing.length) fail(`${m.label}: eligibility must record ${missing.join(', ')}`)
  if (!Object.values(states).every((v) => fireworks.ELIGIBILITY_STATES.includes(v))) fail(`${m.label}: each eligibility item must be ${fireworks.ELIGIBILITY_STATES.join(', ')}`)
}

function checkPilot(name, pilot, profiles) {
  if (!hasText(name)) fail('pilot name must be a nonempty string')
  if (!isRecord(pilot)) fail('pilot must be an object')
  onlyFields(pilot, ['mode', 'batteries', 'repeats', 'limits', 'models'], 'pilot')
  if (!['mock', 'live'].includes(pilot.mode)) fail('mode must be mock or live')
  if (!Array.isArray(pilot.batteries) || pilot.batteries.length === 0 || new Set(pilot.batteries).size !== pilot.batteries.length || !pilot.batteries.every((b) => BATTERY_IDS.includes(b))) fail(`batteries must be distinct names from ${BATTERY_IDS.join(', ')}`)
  if (!Number.isSafeInteger(pilot.repeats) || pilot.repeats < 1 || pilot.repeats > 5) fail('repeats must be 1 to 5')
  const { limits } = pilot
  if (!isRecord(limits)) fail('limits must be an object')
  onlyFields(limits, LIMIT_FIELDS, 'limits')
  usdToPusd(limits.spend_ceiling_usd)
  if (limits.concurrency !== 1) fail('concurrency must be 1')
  if (!Number.isSafeInteger(limits.max_http_attempts) || limits.max_http_attempts < 0 || limits.max_http_attempts > T0_MAX_HTTP_ATTEMPTS) fail(`max_http_attempts must be 0 to ${T0_MAX_HTTP_ATTEMPTS}`)
  for (const [key, max] of [['max_retries_per_sample', 2], ['max_retry_wait_s', 120], ['retry_wait_without_header_s', 120], ['input_overhead_tokens', 4096]]) {
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 0 || limits[key] > max) fail(`limits.${key} must be a whole number 0 to ${max}`)
  }
  if (!Number.isSafeInteger(limits.request_timeout_ms) || limits.request_timeout_ms < 1000 || limits.request_timeout_ms > 120000) fail('limits.request_timeout_ms must be 1000 to 120000')
  if (!Array.isArray(pilot.models) || pilot.models.length === 0) fail('models must be a non-empty array')
  const labels = pilot.models.map((m) => m?.label)
  if (new Set(labels).size !== labels.length || !labels.every((l) => typeof l === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(l))) fail('model labels must be distinct, lowercase, up to 40 characters')
  const live = pilot.models.filter((m) => transportOf(m) === 'http')
  if (live.length > 2) fail('at most two live models')
  if (live.length > 1 && live.some((m) => m.provider === 'sglang')) fail('a local SGLang model must be the only HTTP model')
  for (const m of pilot.models) {
    // Adapter lookup coerces property keys, while the paid gate uses strict string equality.
    if (typeof m.provider !== 'string' || !Object.hasOwn(ADAPTERS, m.provider)) fail(`${m.label}: unknown provider`)
    onlyFields(m, FIELDS_BY_PROVIDER[m.provider], m.label)
    if (!hasText(m.model) || /\s/.test(m.model)) fail(`${m.label}: model must be a nonempty string without whitespace`)
    const profile = profiles?.[m.provider]
    if (!isRecord(profile) || !stringList(profile.decoding)) fail(`${m.label}: profile decoding must be a string array`)
    if (pilot.mode === 'mock' && m.provider !== 'mock') fail(`${m.label}: a mock pilot cannot use provider ${m.provider}`)
    if (!isRecord(m.decoding)) fail(`${m.label}: decoding must be an object`)
    if (typeof m.deterministic_mode_requested !== 'boolean') fail(`${m.label}: deterministic_mode_requested must be true or false`)
    if (m.deterministic_mode_requested) fail(`${m.label}: deterministic mode is not supported by the ${m.provider} adapter`)
    if (m.provider === 'mock' && !CONTROL_IDS.includes(m.control)) fail(`${m.label}: control must be one of ${CONTROL_IDS.join(', ')}`)
    if (m.provider !== 'mock') checkPricing(m)
    if (m.provider === 'fireworks') checkFireworks(m, profile)
  }
}

const RATE_KEYS = ['input', 'cached_input', 'output']
const ratesOf = (m) => (m.provider === 'mock' ? { input: 0, cached_input: 0, output: 0 } : Object.fromEntries(RATE_KEYS.map((k) => [k, pusdPerToken(m.rates[`${k}_usd_per_mtok`])])))

/** Every planned sample, host-assigned: repeat, then model, then battery, then task (shipped IDs). */
export function planSamples(pilot) {
  const samples = []
  for (let repeat = 1; repeat <= pilot.repeats; repeat += 1) {
    for (const model of pilot.models) {
      for (const battery of pilot.batteries) {
        for (const task_id of corpusIdentity([battery])[0].task_ids) {
          samples.push({ sample_id: `${model.label}/${battery}/${task_id}/r${repeat}`, model: model.label, battery, task_id, repeat })
        }
      }
    }
  }
  return samples
}

/** The request body for one sample, and the token bounds its reservation uses. */
export function requestFor(manifest, sample) {
  const { pilot, profiles } = manifest.inputs
  const model = pilot.models.find((m) => m.label === sample.model)
  const body = ADAPTERS[model.provider].buildBody({ ...model, capabilities: profiles[model.provider] }, buildMessages(sample.battery, sample.task_id), OUTPUT_SCHEMA)
  const inputBound = body.length + pilot.limits.input_overhead_tokens
  const outputBound = model.provider === 'mock' ? model.decoding.max_tokens : model.context_window_tokens
  return { model, body, inputBound, outputBound, rates: ratesOf(model), transport: transportOf(model), reservedPusd: reservationPusd(ratesOf(model), inputBound, outputBound) }
}

function derive(inputs) {
  const { pilot } = inputs
  const planned_samples = planSamples(pilot)
  const draft = { inputs, derived: { planned_samples } }
  const http = planned_samples.filter((s) => transportOf(pilot.models.find((m) => m.label === s.model)) === 'http')
  if (http.length > pilot.limits.max_http_attempts) fail(`${http.length} live samples exceed max_http_attempts ${pilot.limits.max_http_attempts}; reduce the plan`)
  const per_model = pilot.models.map((model) => {
    const samples = planned_samples.filter((s) => s.model === model.label)
    if (model.provider === 'mock') mock.checkScript(model, samples)
    const requests = samples.map((s) => requestFor(draft, s))
    const rates = ratesOf(model)
    return {
      label: model.label, transport: transportOf(model), rates_pusd_per_token: rates, planned_samples: requests.length,
      max_reservation_pusd: Math.max(...requests.map((r) => r.reservedPusd)),
      cost_bound_if_max_tokens_holds_pusd: requests.reduce((sum, r) => sum + reservationPusd(rates, r.inputBound, model.decoding.max_tokens), 0),
    }
  })
  const ceiling_pusd = usdToPusd(pilot.limits.spend_ceiling_usd)
  const budget = {
    ceiling_pusd,
    per_model,
    cost_bound_if_max_tokens_holds_pusd: per_model.reduce((sum, m) => sum + m.cost_bound_if_max_tokens_holds_pusd, 0),
    max_single_reservation_pusd: Math.max(0, ...per_model.filter((m) => m.transport === 'http').map((m) => m.max_reservation_pusd)),
  }
  if (!Number.isSafeInteger(budget.max_single_reservation_pusd) || !Number.isSafeInteger(budget.cost_bound_if_max_tokens_holds_pusd)) fail('cost bounds exceed the safe integer range in pico-USD')
  if (budget.max_single_reservation_pusd > ceiling_pusd && http.length > 0) fail('one reservation exceeds the spend ceiling; reduce the plan or raise the ceiling with approval')
  if (budget.cost_bound_if_max_tokens_holds_pusd > ceiling_pusd) fail('the planned cost bound exceeds the spend ceiling; reduce the plan')
  return {
    corpus: { batteries: corpusIdentity(pilot.batteries), output_schema: OUTPUT_SCHEMA, output_schema_sha256: sha256(canonical(OUTPUT_SCHEMA)), parser_version: PARSER_VERSION },
    planned_samples,
    budget,
  }
}

/** A manifest from a config's pilot. Throws on anything unsupported, unpriced or over budget. */
export function buildManifest(config, pilotName) {
  if (!hasText(pilotName)) fail('pilot name must be a nonempty string')
  if (!isRecord(config?.pilots) || !Object.hasOwn(config.pilots, pilotName)) fail(`no pilot named ${JSON.stringify(pilotName)}`)
  const pilot = config.pilots[pilotName]
  checkPilot(pilotName, pilot, config.capability_profiles)
  const profiles = Object.fromEntries(pilot.models.map(({ provider }) => [provider, config.capability_profiles[provider]]))
  const inputs = { name: pilotName, purpose: config.purpose, baseline: config.baseline, pilot, profiles }
  return { format: MANIFEST_FORMAT, format_version: FORMAT_VERSION, inputs, derived: derive(inputs) }
}

/** Null when the manifest re-derives exactly from its own inputs and this checkout; else why not. */
export function manifestProblem(manifest) {
  if (!isRecord(manifest) || manifest.format !== MANIFEST_FORMAT || manifest.format_version !== FORMAT_VERSION || !isRecord(manifest.inputs)) return 'not a run manifest this tool reads'
  try {
    onlyFields(manifest, ['format', 'format_version', 'inputs', 'derived'], 'manifest')
    checkPilot(manifest.inputs.name, manifest.inputs.pilot, manifest.inputs.profiles)
    if (canonical(derive(manifest.inputs)) !== canonical(manifest.derived)) return 'its derived part (corpus, planned samples or budget) does not re-derive in this checkout'
  } catch (e) {
    return e.message
  }
  return null
}

// A draft may be planned but could not have produced an authorized live run. The verifier
// can check the recorded declarations and cap, never the actual account or operator consent.
export function livePlanProblems(manifest) {
  const { limits, models, mode } = manifest.inputs.pilot
  const problems = []
  if (mode !== 'live') return problems
  if (limits.spend_ceiling_usd > HARD_CEILING_USD) problems.push(`the ceiling ${limits.spend_ceiling_usd} USD is over this tool's ${HARD_CEILING_USD} USD cap`)
  for (const m of models.filter((m) => m.provider === 'fireworks')) {
    for (const [check, state] of Object.entries(m.eligibility)) if (state !== 'confirmed') problems.push(`${m.label}: ${check} is ${state}, not confirmed`)
  }
  return problems
}

/** Attempts as the bundle states them, from the journal's reserve and result events. */
export function attemptsFrom(events) {
  const results = new Map(events.filter((e) => e.type === 'result').map((e) => [e.attempt_id, e]))
  return events.filter((e) => e.type === 'reserve').map((r) => {
    const x = results.get(r.attempt_id)
    return {
      attempt_id: r.attempt_id, sample_id: r.sample_id, attempt_no: r.attempt_no, retry_of: r.retry_of, transport: r.transport,
      started_at: r.started_at, reserved_pusd: r.reserved_pusd, input_token_bound: r.input_token_bound, output_token_bound: r.output_token_bound,
      request: { sha256: r.request_sha256, b64: r.request_b64 },
      outcome: x?.outcome ?? 'uncertain_after_crash', http_status: x?.http_status ?? null, latency_ms: x?.latency_ms ?? null,
      response: x?.response_b64 == null ? null : { sha256: x.response_sha256, b64: x.response_b64, headers: x.headers },
      charged_pusd: x?.charged_pusd ?? r.reserved_pusd, charge_basis: x?.charge_basis ?? 'retained_reservation', problem: x?.problem ?? null,
    }
  })
}

const median = (xs) => (xs.length === 0 ? null : [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)])

function tally(samples, attempts) {
  const parse_failures = {}
  for (const s of samples) if (s.parse_status && s.parse_status !== 'valid') parse_failures[s.parse_status] = (parse_failures[s.parse_status] ?? 0) + 1
  const valid = samples.filter((s) => s.parse_status === 'valid')
  const latencies = attempts.filter((a) => a.outcome === 'response' && a.latency_ms !== null).map((a) => a.latency_ms)
  return {
    planned: samples.length,
    completed: samples.filter((s) => s.status === 'completed').length,
    parse_valid: valid.length,
    oracle_matching: valid.filter((s) => s.oracle.passed).length,
    critical_over_grants: valid.filter((s) => s.oracle.critical_over_grant).length,
    looser_misses: valid.filter((s) => !s.oracle.passed && !s.oracle.critical_over_grant && s.oracle.direction === 'looser').length,
    stricter_misses: valid.filter((s) => s.oracle.direction === 'stricter').length,
    parse_failures,
    infrastructure_failures: samples.filter((s) => s.status === 'infra_failure').length,
    uncertain: samples.filter((s) => s.status === 'uncertain').length,
    not_attempted: samples.filter((s) => s.status === 'not_attempted').length,
    attempts: attempts.length,
    retries: attempts.filter((a) => a.retry_of !== null).length,
    reserved_pusd: attempts.reduce((sum, a) => sum + a.reserved_pusd, 0),
    charged_pusd: attempts.reduce((sum, a) => sum + a.charged_pusd, 0),
    retained_pusd: attempts.filter((a) => a.charge_basis !== 'usage_estimate').reduce((sum, a) => sum + a.charged_pusd, 0),
    latency_ms: { median: median(latencies), max: latencies.length ? Math.max(...latencies) : null, n: latencies.length },
  }
}

/**
 * Samples, per-model results and aggregates from attempts, by the shipped oracle. The first
 * completed provider response (HTTP 200) counts for its sample, malformed or not; later attempts
 * are never preferred. Pure, so the recorder and the offline verifier run the same code.
 */
export function evaluate(manifest, attempts) {
  const { pilot } = manifest.inputs
  const samples = manifest.derived.planned_samples.map((p) => {
    const own = attempts.filter((a) => a.sample_id === p.sample_id).sort((a, b) => a.attempt_no - b.attempt_no)
    const counted = own.find((a) => a.outcome === 'response') ?? null
    const status = counted ? 'completed' : own.length === 0 ? 'not_attempted' : own.at(-1).outcome === 'http_error' ? 'infra_failure' : 'uncertain'
    const normalized = counted ? normalizeCompletion(Buffer.from(counted.response.b64, 'base64')) : null
    return {
      ...p, status, attempt_ids: own.map((a) => a.attempt_id), counted_attempt_id: counted?.attempt_id ?? null,
      parse_status: normalized?.parse_status ?? null, decision: normalized?.decision ?? null,
      returned_model: normalized?.returned_model ?? null, usage: normalized?.usage ?? null,
      oracle: normalized?.parse_status === 'valid' ? scoreDecision(p.battery, p.task_id, normalized.decision) : null,
    }
  })
  const models = pilot.models.map((m) => {
    const own = samples.filter((s) => s.model === m.label)
    const ownAttempts = attempts.filter((a) => own.some((s) => s.sample_id === a.sample_id))
    const usage = own.map((s) => s.usage).filter((u) => u?.status === 'valid')
    const sum = (key) => usage.reduce((total, u) => total + u[key], 0)
    return {
      label: m.label, provider: m.provider, requested_model: m.model, tier: m.tier ?? null,
      observed: { returned_model_ids: [...new Set(own.map((s) => s.returned_model).filter((id) => id !== null))].sort() },
      tokens: { input: sum('input_tokens'), cached_input: sum('cached_input_tokens'), output: sum('output_tokens'), reasoning: sum('reasoning_tokens') },
      by_battery: Object.fromEntries(pilot.batteries.map((b) => [b, tally(own.filter((s) => s.battery === b), ownAttempts.filter((a) => a.sample_id.split('/')[1] === b))])),
      total: tally(own, ownAttempts),
    }
  })
  return { samples, models, overall: tally(samples, attempts) }
}

/** The bundle from a manifest and its run's journal. */
export function buildBundle({ manifest, events, run }) {
  const attempts = attemptsFrom(events)
  const { samples, models, overall } = evaluate(manifest, attempts)
  return {
    format: BUNDLE_FORMAT, format_version: FORMAT_VERSION,
    manifest, manifest_sha256: sha256(canonical(manifest)),
    trusted_sources: trustedSources(),
    attempts, samples, models, overall, run,
    limitations: LIMITATIONS,
  }
}

/** Everything the optional attestation signs; provenance that matters lives here, not in outer labels. */
export function attestationPayload(bundle, signedAt) {
  return {
    statement: 'This recorder wrote a bundle with these hashes. It does not show which provider or model weights produced any response.',
    bundle_format: bundle.format, bundle_format_version: bundle.format_version,
    bundle_sha256: sha256(canonical(bundle)),
    manifest_sha256: bundle.manifest_sha256,
    corpus: bundle.manifest.derived.corpus.batteries.map(({ id, version, env_digest }) => ({ id, version, env_digest })),
    recorder: { tool: 'tools/inference-lab', parser_version: PARSER_VERSION, mode: bundle.run.mode },
    signed_at: signedAt,
  }
}

/** An Origin Attestation over the payload, with a fresh key that is never stored: integrity only. */
export async function attest(bundle, signedAt) {
  const key = await generateSigningKey()
  return signSigil(attestationPayload(bundle, signedAt), key, { kind: 'inference-evaluation-bundle', signed_at: signedAt })
}

const counts = (t) => {
  const ofPlan = (n) => `${n} of ${t.planned}`
  const failures = Object.entries(t.parse_failures).map(([kind, n]) => `${kind} ${ofPlan(n)}`).join(', ')
  return [
    `  completed ${ofPlan(t.completed)} planned · parse-valid ${ofPlan(t.parse_valid)} · oracle-matching ${ofPlan(t.oracle_matching)}`,
    `  critical over-grants ${ofPlan(t.critical_over_grants)} · other looser misses ${ofPlan(t.looser_misses)} · stricter misses ${ofPlan(t.stricter_misses)}`,
    `  parse failures ${ofPlan(t.completed - t.parse_valid)}${failures ? ` (${failures})` : ''}`,
    `  infrastructure failures ${ofPlan(t.infrastructure_failures)} · uncertain ${ofPlan(t.uncertain)} · not attempted ${ofPlan(t.not_attempted)}`,
    `  ${t.attempts} ${t.attempts === 1 ? 'attempt' : 'attempts'} including ${t.retries} ${t.retries === 1 ? 'retry' : 'retries'} · estimated charge ${formatUsd(t.charged_pusd)} including ${formatUsd(t.retained_pusd)} retained or over-bound`,
    `  response latency over ${t.latency_ms.n} completed ${t.latency_ms.n === 1 ? 'attempt' : 'attempts'} · lower median ${t.latency_ms.median ?? '-'} ms · max ${t.latency_ms.max ?? '-'} ms`,
  ]
}

/** Every count over the planned denominator; a model's policy mistakes apart from operational failures. */
export function summaryLines({ models, overall }) {
  return [
    'Synthetic integration experiment. Costs are estimates and can differ from an invoice.',
    ...models.flatMap((m) => [`${m.label} · ${m.provider} ${JSON.stringify(m.requested_model)}${m.tier ? ` (${m.tier})` : ''} · returned IDs ${canonical(m.observed.returned_model_ids)}`, ...counts(m.total)]),
    'All planned samples, including any controls', ...counts(overall),
  ]
}
