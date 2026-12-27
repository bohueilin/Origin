// The OpenAI-compatible wire format this harness speaks: the request body it sends and the strict
// normalization of what comes back into one decision or one named failure. Pure: no I/O, no clock.
import { DECISIONS, canonical } from './oracle.mjs'

export const PARSER_VERSION = 'inference-lab-parse-v1'
export const T0_MAX_HTTP_ATTEMPTS = 180
// Every per-model token sum must still be an exact integer even at the attempt cap.
const MAX_RESPONSE_TOKENS = Math.floor(Number.MAX_SAFE_INTEGER / T0_MAX_HTTP_ATTEMPTS)

export class UnsupportedSetting extends Error {}

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isCount = (v) => Number.isSafeInteger(v) && v >= 0

// Keep a UTF-8 BOM visible so JSON.parse rejects it just as it would in a string.
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

// A nonzero fractional part must not be rounded to an integer by JSON.parse and then pass
// Number.isSafeInteger as a legitimate count (e.g. 1.00000000000000001 or 1e-400).
function roundedToInteger(source) {
  const [mantissa, exponent = 0] = source.split(/[eE]/)
  const [whole, fraction = ''] = mantissa.split('.')
  const places = fraction.length - Number(exponent)
  return places > 0 && /[1-9]/.test((whole + fraction).slice(-places))
}

/**
 * Read JSON without silently replacing undecodable bytes or coalescing repeated object keys.
 * In valid JSON each colon outside strings corresponds to exactly one object member. A duplicate
 * key (including an escaped spelling) always leaves fewer parsed members than colons, even when
 * the overwritten value was a whole subtree. Let JSON.parse handle all grammar and key decoding.
 */
export function parseJsonStrict(input) {
  let text, result
  let members = 0
  let numericError
  function inspect(key, value, context) {
    if (isRecord(value)) members += Object.keys(value).length
    if (!numericError && typeof value === 'number') {
      const prefix = /^[a-z][a-z_]{0,39}$/.test(key) ? `${key}: ` : ''
      if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) numericError = prefix + 'a number is out of range'
      else if (Number.isInteger(value) && /[.eE]/.test(context.source) && roundedToInteger(context.source)) numericError = prefix + 'a fraction rounds to an integer'
    }
    return value
  }
  try {
    text = typeof input === 'string' ? input : utf8.decode(input)
    result = JSON.parse(text, inspect)
  } catch {
    // The built-in SyntaxError may include excerpts of private or untrusted input.
    throw new SyntaxError('malformed JSON or invalid UTF-8')
  }
  if (numericError) throw new SyntaxError(numericError)
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++ // skip the escaped character, including a quote or another backslash
    else if (text[i] === '"') quoted = !quoted
    else if (!quoted && text[i] === ':') members--
  }
  if (members !== 0) throw new SyntaxError('duplicate JSON key')
  return result
}

/**
 * The request body bytes, as canonical JSON so they depend on content only, never on key order.
 * `accepts` is what both the adapter can map and the model's approved capability profile allows;
 * any other requested setting throws instead of being dropped.
 */
export function chatBody({ model, messages, schema, accepts, extra = {} }) {
  const unsupported = Object.keys(model.decoding).filter((key) => !accepts.includes(key))
  if (unsupported.length) throw new UnsupportedSetting(`${model.label}: ${model.provider} does not accept ${unsupported.join(', ')}`)
  if (!isCount(model.decoding.max_tokens) || model.decoding.max_tokens < 1) throw new UnsupportedSetting(`${model.label}: max_tokens (a whole number >= 1) is required`)
  const { temperature, top_p, seed, reasoning_effort } = model.decoding
  if ('temperature' in model.decoding && (!Number.isFinite(temperature) || temperature < 0)) throw new UnsupportedSetting(`${model.label}: temperature must be a finite nonnegative number`)
  if ('top_p' in model.decoding && (!Number.isFinite(top_p) || top_p < 0 || top_p > 1)) throw new UnsupportedSetting(`${model.label}: top_p must be a number between 0 and 1`)
  if ('seed' in model.decoding && !Number.isSafeInteger(seed)) throw new UnsupportedSetting(`${model.label}: seed must be a safe integer`)
  if ('reasoning_effort' in model.decoding && (typeof reasoning_effort !== 'string' || reasoning_effort.trim() === '')) throw new UnsupportedSetting(`${model.label}: reasoning_effort must be a nonempty string`)
  const body = {
    model: model.model,
    messages,
    ...model.decoding,
    ...extra,
    response_format: { type: 'json_schema', json_schema: { name: 'decision', schema, strict: true } },
    stream: false,
  }
  return Buffer.from(canonical(body), 'utf8')
}

/** Billing meters as the response states them; missing or inconsistent meters are named, not guessed. */
export function readUsage(usage, choices) {
  if (usage === undefined || usage === null) return { status: 'missing' }
  if (!isRecord(usage) || !isCount(usage.prompt_tokens) || !isCount(usage.completion_tokens)) return { status: 'invalid' }
  // Every request has a policy and a task. Even unparsable generated text takes tokens,
  // while an actually empty answer can legitimately report zero completion tokens.
  if (usage.prompt_tokens === 0) return { status: 'invalid' }
  if (usage.completion_tokens === 0 && Array.isArray(choices) && choices.some((choice) =>
    [choice?.message?.content, choice?.delta?.content].some((text) => typeof text === 'string' && text.length > 0))) return { status: 'invalid' }
  const input = usage.prompt_tokens_details ?? {}
  const output = usage.completion_tokens_details ?? {}
  if (!isRecord(input) || !isRecord(output)) return { status: 'invalid' }
  const { cached_tokens: cached = 0 } = input
  const { reasoning_tokens: reasoning = 0 } = output
  if (!isCount(cached) || cached > usage.prompt_tokens || !isCount(reasoning) || reasoning > usage.completion_tokens) return { status: 'invalid' }
  const total = usage.prompt_tokens + usage.completion_tokens
  if (total > MAX_RESPONSE_TOKENS || (usage.total_tokens !== undefined && usage.total_tokens !== total)) return { status: 'invalid' }
  return { status: 'valid', input_tokens: usage.prompt_tokens, cached_input_tokens: cached, output_tokens: usage.completion_tokens, reasoning_tokens: reasoning }
}

// The one accepted spelling: a single "decision" key, no escapes, whitespace only between tokens.
const CANONICAL_FORM = new RegExp(`^\\s*\\{\\s*"decision"\\s*:\\s*"(${DECISIONS.join('|')})"\\s*\\}\\s*$`)

function decisionFrom(choice) {
  const { tool_calls, function_call, refusal } = choice.message
  if (function_call != null || (tool_calls != null && (!Array.isArray(tool_calls) || tool_calls.length > 0))) return { status: 'tool_call' }
  if (refusal != null && refusal !== '') return { status: 'refusal' }
  if (choice.finish_reason === 'length') return { status: 'truncated' }
  if (choice.finish_reason !== 'stop') return { status: 'unexpected_finish' }
  const text = choice.message.content
  if (typeof text !== 'string' || text.trim() === '') return { status: 'empty' }
  let value
  try {
    value = JSON.parse(text)
  } catch {
    return { status: 'malformed_json' }
  }
  if (!isRecord(value)) return { status: 'not_object' }
  if (!Object.hasOwn(value, 'decision')) return { status: 'missing_decision' }
  if (Object.keys(value).length !== 1) return { status: 'extra_fields' }
  if (!DECISIONS.includes(value.decision)) return { status: 'invalid_decision' }
  // Duplicate keys and escaped spellings parse to a valid object but are not the canonical form.
  if (!CANONICAL_FORM.test(text)) return { status: 'noncanonical_json' }
  return { status: 'valid', decision: value.decision }
}

/**
 * One HTTP 200 body, normalized. parse_status is 'valid' only for exactly {"decision": <one of the
 * three>} with finish_reason "stop"; every other outcome keeps its own name. The model's own
 * fields (scores, IDs, reasons) are never read.
 */
export function normalizeCompletion(input) {
  let body
  try {
    body = parseJsonStrict(input)
  } catch {
    return { parse_status: 'envelope_invalid', decision: null, returned_model: null, finish_reason: null, usage: { status: 'invalid' } }
  }
  const choices = isRecord(body) ? body.choices : undefined
  const usage = readUsage(isRecord(body) ? body.usage : undefined, choices)
  const returned_model = isRecord(body) && typeof body.model === 'string' ? body.model : null
  if (!Array.isArray(choices) || choices.length !== 1 || !isRecord(choices[0]) || !isRecord(choices[0].message)
    || body.object === 'chat.completion.chunk' || body.stream === true || choices[0].delta != null
    || body.error != null || (choices[0].index !== undefined && choices[0].index !== 0)
    || (choices[0].message.role !== undefined && choices[0].message.role !== 'assistant')) {
    return { parse_status: 'envelope_invalid', decision: null, returned_model, finish_reason: null, usage }
  }
  const { status, decision = null } = decisionFrom(choices[0])
  const finish_reason = typeof choices[0].finish_reason === 'string' ? choices[0].finish_reason : null
  return { parse_status: status, decision, returned_model, finish_reason, usage }
}
