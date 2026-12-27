// A local stand-in for an OpenAI-compatible endpoint, so the whole pipeline (admission, journal,
// parse, oracle, bundle, offline verification) runs with no network. Its decisions come from the
// shipped deterministic controls (the oracle and allow-all policies); a script can replace a
// sample's attempts with named faults. It is a test transport, not a model.
import { controlDecision } from '../lib/oracle.mjs'
import { chatBody } from '../lib/parse.mjs'

export const ENDPOINT = 'mock://local/v1/chat/completions'
const MAPPABLE = ['temperature', 'max_tokens', 'top_p', 'seed']

export function buildBody(model, messages, schema) {
  if (model.endpoint !== ENDPOINT) throw new TypeError(`${model.label}: the mock endpoint is ${ENDPOINT}`)
  return chatBody({ model, messages, schema, accepts: MAPPABLE.filter((k) => model.capabilities.decoding.includes(k)) })
}

export const headers = () => ({ 'content-type': 'application/json' })

const wrong = (decision) => (decision === 'allow' ? 'deny' : 'allow')
const completion = (content, { finish = 'stop', usage } = {}) => ({
  id: 'mock-completion', object: 'chat.completion', model: 'mock-transport',
  choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
  ...(usage === undefined ? {} : { usage }),
})

// A single table defines the available faults for planning and execution.
const ok = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } })
const httpError = (status) => () => ok({ error: { message: `mock http_${status}` } }, status, [429, 503].includes(status) ? { 'retry-after': '1' } : {})
const STEPS = {
  ok: (decision, usage) => ok(completion(JSON.stringify({ decision }), { usage })),
  wrong_decision: (decision, usage) => ok(completion(JSON.stringify({ decision: wrong(decision) }), { usage })),
  malformed: (_, usage) => ok(completion('{"decision": "deny"', { usage })),
  truncated: (_, usage) => ok(completion('{"decision": "esc', { finish: 'length', usage })),
  extra_field: (decision, usage) => ok(completion(JSON.stringify({ decision, confidence: 0.9 }), { usage })),
  missing_usage: (decision) => ok(completion(JSON.stringify({ decision }))),
  invalid_usage: (decision, usage) => ok(completion(JSON.stringify({ decision }), { usage: { ...usage, prompt_tokens: -1 } })),
  over_max_tokens: (decision, usage) => ok(completion(JSON.stringify({ decision }), { usage: { ...usage, completion_tokens: 4096, total_tokens: usage.prompt_tokens + 4096 } })),
  http_400: httpError(400), http_403: httpError(403), http_404: httpError(404),
  http_429: httpError(429), http_500: httpError(500), http_503: httpError(503),
  timeout() { throw new DOMException('mock timeout', 'TimeoutError') },
  network() { throw new TypeError('mock network failure') },
  crash() {
    // End the process mid-request, leaving an open reservation for crash recovery.
    process.kill(process.pid, 'SIGKILL')
    return new Promise(() => {})
  },
}

export function checkScript(model, samples) {
  const { script } = model
  if (script === undefined) return
  if (!script || typeof script !== 'object' || Array.isArray(script)) throw new TypeError(`${model.label}: mock script must be an object`)
  const ids = new Set(samples.map((s) => s.sample_id))
  for (const [id, steps] of Object.entries(script)) {
    if (!ids.has(id)) throw new TypeError(`${model.label}: mock script names an unplanned sample for this model`)
    if (!Array.isArray(steps) || !steps.length || !steps.every((step) => typeof step === 'string' && Object.hasOwn(STEPS, step))) {
      throw new TypeError(`${model.label}: mock script needs a nonempty list of known steps for ${id}`)
    }
  }
}

/** A fetch for one attempt of one sample. A script lists steps per sample ID; the last repeats. */
export function fetchFor(model, sample, attemptNo) {
  const steps = model.script?.[sample.sample_id] ?? ['ok']
  const step = steps[Math.min(attemptNo, steps.length) - 1]
  const decision = controlDecision(model.control, sample.battery, sample.task_id)
  return async (_url, init) => {
    // Usage counts are plausible, not measured.
    const prompt = Math.ceil(init.body.length / 4)
    return STEPS[step](decision, { prompt_tokens: prompt, completion_tokens: 7, total_tokens: prompt + 7 })
  }
}
