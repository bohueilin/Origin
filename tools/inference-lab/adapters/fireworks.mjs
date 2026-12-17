// Fireworks serverless chat completions (OpenAI-compatible). What this relies on, from Fireworks'
// public docs read on 2026-12-08: `service_tier: "spot"` selects Spot, Standard needs no field,
// and Spot never falls back to Standard on its own; `response_format` accepts `json_schema`;
// usage states prompt, completion, cached and reasoning tokens. Weights revision, runtime and
// grammar backend are provider-managed and stay unknown. The endpoint is fixed so the key can
// only ever go to Fireworks.
import { UnsupportedSetting, chatBody } from '../lib/parse.mjs'

export const ENDPOINT = 'https://api.fireworks.ai/inference/v1/chat/completions'
export const AUTH_ENV = 'FIREWORKS_API_KEY'
const MAPPABLE = ['temperature', 'max_tokens', 'top_p', 'seed', 'reasoning_effort']
const TIERS = { standard: {}, spot: { service_tier: 'spot' } }
// What the owner confirms by hand before a paid run; each is recorded in the manifest.
export const REQUIRED_ELIGIBILITY = ['account_is_spot_eligible_tier_3_plus', 'model_listed_for_this_account_serverless', 'prepaid_credits_apply_to_spot', 'auto_reload_is_off', 'monthly_spend_limit_set', 'token_controls_bound_billing']
export const ELIGIBILITY_STATES = ['confirmed', 'unverified', 'unknown']

export function buildBody(model, messages, schema) {
  if (model.endpoint !== ENDPOINT) throw new UnsupportedSetting(`${model.label}: the Fireworks endpoint is ${ENDPOINT}`)
  // The tier is the manifest's, verbatim. No code path rewrites it, so a refused Spot request can
  // never turn into a Standard one.
  if (!Object.hasOwn(TIERS, model.tier) || !model.capabilities.tiers.includes(model.tier)) throw new UnsupportedSetting(`${model.label}: tier ${JSON.stringify(model.tier)} is not supported`)
  return chatBody({ model, messages, schema, accepts: MAPPABLE.filter((k) => model.capabilities.decoding.includes(k)), extra: TIERS[model.tier] })
}

/** Request headers. The key is read here and nowhere else, and is never logged or recorded. */
export function headers(env) {
  const key = env[AUTH_ENV]
  if (typeof key !== 'string' || key === '') throw new Error(`${AUTH_ENV} is not set`)
  return { 'content-type': 'application/json', authorization: `Bearer ${key}` }
}
