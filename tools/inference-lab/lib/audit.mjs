// The accounting audit shared by the runner and the verifier. The runner applies it to a journal
// before it resumes (before any request), the verifier to a bundle. Each attempt is checked against
// the approved manifest: identity, retry linkage and wait, request bytes, reservation and charge recomputed
// from saved bytes, admission replayed in recorded order, and no attempt after a durable result
// that had to stop the run. One implementation, so a run cannot continue past what verification
// would reject.
import { admit, settle, usdToPusd, validRunId } from './budget.mjs'
import { canonical } from './oracle.mjs'
import { normalizeCompletion } from './parse.mjs'
import { bytesSha256, requestFor } from './record.mjs'

const RETRYABLE = [429, 503]
export const KEPT_HEADERS = ['content-type', 'retry-after', 'x-request-id', 'fireworks-server-time-to-first-token', 'fireworks-server-processing-time']
export const MAX_RESPONSE_BYTES = 64 * 1024
export const headersFit = (headers) => Buffer.byteLength(canonical(headers)) <= 8192
const validHeaders = (headers) => isRecord(headers) && Object.entries(headers).every(([name, value]) =>
  KEPT_HEADERS.includes(name) && typeof value === 'string' && !/[\r\n\0]/.test(value)) && headersFit(headers)
const timestamp = (s) => typeof s === 'string' && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s

function retryAfterSeconds(value, arrivedMs) {
  if (typeof value !== 'string') return null
  if (/^[0-9]+$/.test(value)) return Number(value)
  // Date.parse also accepts negative numbers, decimals and local dates. Require the UTC
  // HTTP-date spelling, including a valid calendar date and matching weekday.
  const at = Date.parse(value)
  return Number.isFinite(at) && new Date(at).toUTCString() === value ? Math.max(0, Math.ceil((at - arrivedMs) / 1000)) : null
}

/**
 * Seconds to wait before retrying a failed attempt, read from its record, or null when the manifest
 * does not allow that retry. Retry-After is seconds or an HTTP date; a date is measured from when the
 * response arrived (started_at + latency_ms), so the runner and the verifier compute the same wait.
 */
export function retryWait(failed, limits) {
  if (failed.outcome !== 'http_error' || !RETRYABLE.includes(failed.http_status) || failed.attempt_no > limits.max_retries_per_sample) return null
  const headers = failed.response?.headers
  if (!validHeaders(headers) || !timestamp(failed.started_at) || !Number.isFinite(failed.latency_ms) || failed.latency_ms < 0) return null
  const arrived = Date.parse(failed.started_at) + failed.latency_ms
  const wait = Object.hasOwn(headers, 'retry-after') ? retryAfterSeconds(headers['retry-after'], arrived) : limits.retry_wait_without_header_s
  return wait !== null && wait <= limits.max_retry_wait_s ? wait : null
}
const OUTCOMES = ['response', 'http_error', 'timeout', 'network_error', 'uncertain_after_crash']
const BASES = ['usage_estimate', 'usage_over_reservation', 'retained_reservation']
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v) => typeof v === 'string'
const hex = (v) => str(v) && /^[0-9a-f]{64}$/.test(v)
const count = (v) => Number.isSafeInteger(v) && v >= 0
const orNull = (check) => (v) => v === null || check(v)
const oneOf = (values) => (v) => values.includes(v)

// Every journal event, field by field: no field missing, none extra, every value of its type.
const EVENT_FIELDS = {
  run_start: { run_id: validRunId, manifest_sha256: hex, mode: oneOf(['mock', 'live']), node: str, platform: str, torn_bytes: count, recovered_uncertain: count, at: timestamp },
  reserve: {
    attempt_id: str, sample_id: str, attempt_no: count, retry_of: orNull(str), transport: oneOf(['mock', 'http']), reserved_pusd: count,
    input_token_bound: count, output_token_bound: count, request_sha256: hex, request_b64: str, started_at: timestamp,
  },
  result: {
    attempt_id: str, outcome: oneOf(OUTCOMES), http_status: orNull(count), headers: validHeaders, response_b64: orNull(str), response_sha256: orNull(hex),
    latency_ms: orNull(Number.isFinite), charged_pusd: count, charge_basis: oneOf(BASES), problem: orNull(str), at: timestamp,
  },
  stop: { reason: str, at: timestamp },
  run_end: { at: timestamp },
}

/**
 * The stop that a finished attempt forces on the run, or null. A final non-200 (one not followed
 * by its own retry) stops it, as do a timeout, a network error and a response whose usage or
 * length broke the rules. A crash is recovered by --resume, so it does not.
 */
export function stopAfter(attempt, problem, next) {
  if (attempt.outcome === 'response') return problem
  if (attempt.outcome === 'timeout' || attempt.outcome === 'network_error') return problem ?? attempt.outcome
  if (attempt.outcome === 'http_error') return next?.retry_of === attempt.attempt_id ? null : `http_${attempt.http_status}`
  return null
}

/** Structure and order of a run journal. A crash may leave one reservation open, as the last event. */
export function journalProblems(manifestSha256, events, mode) {
  if (!events.length) return ['missing run_start']
  const problems = []
  const seen = new Set()
  let open = null
  let runId = null
  let inSegment = false
  events.forEach((event, i) => {
    const at = `journal event ${i + 1}`
    const fields = isRecord(event) && str(event.type) && Object.hasOwn(EVENT_FIELDS, event.type) ? EVENT_FIELDS[event.type] : undefined
    if (!fields) return problems.push(`${at}: not a known event`)
    const keys = Object.keys(event).filter((k) => k !== 'type')
    if (event.type === 'stop' && events[i + 1] !== undefined && events[i + 1]?.type !== 'run_end') problems.push(`${at}: a stop must be followed by run_end`)
    if (event.type === 'run_end' && i !== events.length - 1) problems.push(`${at}: nothing may follow run_end`)
    const recovery = events[i - 1]?.type === 'result' && events[i - 1].outcome === 'uncertain_after_crash'
    if (recovery && event.type !== 'run_start') problems.push(`${at}: recovery must start a new segment`)
    const bad = [...Object.keys(fields).filter((k) => !keys.includes(k) || !fields[k](event[k])), ...keys.filter((k) => !Object.hasOwn(fields, k))]
    if (bad.length) return problems.push(`${at} (${event.type}): ${bad.join(', ')} missing, extra or of the wrong type`)
    if (i === 0 && event.type !== 'run_start') problems.push(`${at}: a journal starts with run_start`)
    if (open && !(event.type === 'result' && event.attempt_id === open)) problems.push(`${at}: ${open} has no result before the next event`)
    if (event.type !== 'run_start' && !inSegment) problems.push(`${at}: ${event.type} outside a run segment`)
    inSegment = event.type !== 'run_end'
    if (event.type === 'run_start') {
      if (event.recovered_uncertain !== Number(recovery)) problems.push(`${at}: recovered_uncertain disagrees with the preceding result`)
      if (i === 0 && event.torn_bytes) problems.push(`${at}: torn bytes on the first segment`)
      if (event.manifest_sha256 !== manifestSha256) problems.push(`${at}: written for another manifest`)
      if (event.mode !== mode) problems.push(`${at}: wrong run mode`)
      if (runId !== null && event.run_id !== runId) problems.push(`${at}: another run ID`)
      runId = event.run_id
    } else if (event.type === 'reserve') {
      // A resumed segment never retries an attempted sample. The attempt list alone
      // cannot reveal a run_start between the failure and its retry.
      if (event.retry_of !== null && events[i - 1]?.type !== 'result') problems.push(`${at}: a retry must follow its result in the same segment`)
      if (seen.has(event.attempt_id)) problems.push(`${at}: attempt ${event.attempt_id} reserved twice`)
      if (events.slice(0, i).some((e) => e?.type === 'stop')) problems.push(`${at}: a reservation after the run stopped`)
      seen.add(event.attempt_id)
      open = event.attempt_id
      return
    } else if (event.type === 'result') {
      if (event.attempt_id !== open) problems.push(`${at}: a result for ${event.attempt_id}, which is not the open reservation`)
      if (event.response_b64 === null && (event.response_sha256 !== null || Object.keys(event.headers).length)) problems.push(`${at}: response metadata without bytes`)
      if (event.response_b64 !== null && event.response_sha256 === null) problems.push(`${at}: response without a digest`)
    }
    open = null
  })
  return problems
}

/**
 * The attempt-level audit against the approved manifest. Returns the problems found and the stop
 * that the last recorded attempt forces (what a resumed run must honour before sending anything).
 */
export function auditAttempts(manifest, attempts) {
  const { limits } = manifest.inputs.pilot
  const samples = manifest.derived.planned_samples
  const planned = new Map(samples.map((s) => [s.sample_id, s]))
  if (attempts.length > samples.length * (1 + limits.max_retries_per_sample)) {
    return { problems: ['more attempts than the manifest allows'], stop: null }
  }
  const admission = { ceilingPusd: usdToPusd(limits.spend_ceiling_usd), maxHttpAttempts: limits.max_http_attempts }
  const replay = []
  const problems = []
  let cursor = 0
  const seen = new Set()
  const history = new Map()
  let stop = null
  attempts.forEach((a, i) => {
    if (stop) problems.push(`${a.attempt_id}: sent after the run had to stop (${stop})`)
    const sample = planned.get(a.sample_id)
    if (!sample) return problems.push(`${a.attempt_id}: sample ${a.sample_id} is not planned`)
    if (a.attempt_id !== `${a.sample_id}#${a.attempt_no}`) problems.push(`${a.attempt_id}: the ID does not name its sample and attempt number`)
    if (seen.has(a.attempt_id)) problems.push(`${a.attempt_id}: a duplicate attempt ID`)
    seen.add(a.attempt_id)
    const previous = history.get(a.sample_id) ?? []
    if (a.attempt_no === 1) {
      const next = samples[cursor++]
      if (a.sample_id !== next?.sample_id) problems.push(`${a.attempt_id}: out of plan order, expected ${next?.sample_id ?? 'the end of the plan'}`)
    } else if (!i || attempts[i - 1].attempt_id !== a.retry_of) problems.push(`${a.attempt_id}: retry must immediately follow its predecessor`)
    if (a.attempt_no !== previous.length + 1) problems.push(`${a.attempt_id}: attempt ${a.attempt_no} follows ${previous.length} recorded attempts`)
    if (a.attempt_no > 1) {
      const last = previous.at(-1)
      if (!last || a.retry_of !== last.attempt_id) problems.push(`${a.attempt_id}: not linked to attempt ${a.attempt_no - 1}`)
      else if (last.outcome !== 'http_error' || !RETRYABLE.includes(last.http_status)) problems.push(`${a.attempt_id}: a retry after ${last.outcome}${last.http_status ? ` ${last.http_status}` : ''}, which may not be retried`)
      else if (last.attempt_no <= limits.max_retries_per_sample && retryWait(last, limits) === null) problems.push(`${a.attempt_id}: a retry the manifest's wait limit would have refused (Retry-After ${JSON.stringify(last.response?.headers?.['retry-after'] ?? null)}, max_retry_wait_s ${limits.max_retry_wait_s})`)
      if (a.attempt_no - 1 > limits.max_retries_per_sample) problems.push(`${a.attempt_id}: more retries than the approved ${limits.max_retries_per_sample}`)
    } else if (a.retry_of !== null) problems.push(`${a.attempt_id}: a first attempt cannot be a retry`)
    if (previous.some((b) => b.outcome === 'response')) problems.push(`${a.attempt_id}: an attempt after a completed response (no best-of-retry selection)`)
    history.set(a.sample_id, [...previous, a])

    const expected = requestFor(manifest, sample)
    const admitted = admit(replay, admission, expected.reservedPusd, expected.transport)
    if (!admitted.ok) problems.push(`${a.attempt_id}: could not have been admitted under the manifest (${admitted.reason})`)
    const request = Buffer.from(a.request.b64, 'base64')
    if (request.toString('base64') !== a.request.b64) problems.push(`${a.attempt_id}: noncanonical request base64`)
    if (bytesSha256(request) !== a.request.sha256) problems.push(`${a.attempt_id}: request bytes do not match their sha256`)
    if (!request.equals(expected.body)) problems.push(`${a.attempt_id}: request differs from the approved prompt and configuration`)
    if (a.transport !== expected.transport || a.reserved_pusd !== expected.reservedPusd || a.input_token_bound !== expected.inputBound || a.output_token_bound !== expected.outputBound) problems.push(`${a.attempt_id}: transport or reservation differs from the manifest's`)
    const shapeOk = { response: a.http_status === 200 && a.response !== null, http_error: Number.isSafeInteger(a.http_status) && a.http_status > 200 && a.http_status <= 599 && a.response !== null }[a.outcome] ?? (a.http_status === null && a.response === null)
    if (!shapeOk) return problems.push(`${a.attempt_id}: outcome ${a.outcome} does not fit its status and response`)
    if (!timestamp(a.started_at) || (a.outcome === 'uncertain_after_crash' ? a.latency_ms !== null : !Number.isFinite(a.latency_ms) || a.latency_ms < 0)) problems.push(`${a.attempt_id}: invalid start time or latency`)
    if (a.response && !validHeaders(a.response.headers)) problems.push(`${a.attempt_id}: invalid recorded headers`)
    const body = a.response ? Buffer.from(a.response.b64, 'base64') : null
    if (body?.length > MAX_RESPONSE_BYTES) problems.push(`${a.attempt_id}: response exceeds the capture limit`)
    if (body && body.toString('base64') !== a.response.b64) problems.push(`${a.attempt_id}: noncanonical response base64`)
    if (body && bytesSha256(body) !== a.response.sha256) problems.push(`${a.attempt_id}: response bytes do not match their sha256`)
    const usage = a.outcome === 'response' ? normalizeCompletion(body).usage : null
    const charge = settle({ outcome: a.outcome, captureProblem: a.problem, usage, reservedPusd: expected.reservedPusd, inputBound: expected.inputBound, outputBound: expected.outputBound, maxTokens: expected.model.decoding.max_tokens, rates: expected.rates })
    if (a.charged_pusd !== charge.charged_pusd || a.charge_basis !== charge.charge_basis || a.problem !== charge.problem) problems.push(`${a.attempt_id}: the charge does not recompute (stated ${JSON.stringify(a.charged_pusd)} ${a.charge_basis}, recomputed ${charge.charged_pusd} ${charge.charge_basis})`)
    // Replay with the recomputed charge, so a misstated one cannot open room for a later attempt.
    replay.push({ type: 'reserve', attempt_id: a.attempt_id, transport: expected.transport }, { type: 'result', attempt_id: a.attempt_id, charged_pusd: charge.charged_pusd })
    stop = stop ?? stopAfter(a, charge.problem, attempts[i + 1])
  })
  // A retry may be permitted by the status and wait but refused by admission. Likewise
  // the next planned sample may be unaffordable. No reserve is written for either refusal.
  const last = attempts.at(-1)
  const retry = last && retryWait(last, limits) !== null
  const next = retry ? planned.get(last.sample_id) : !stop && samples[cursor]
  if (!problems.length && next) {
    const request = requestFor(manifest, next)
    const decision = admit(replay, admission, request.reservedPusd, request.transport)
    if (!decision.ok) stop = decision.reason
  }
  return { problems, stop, exhausted: cursor === samples.length }
}

/** A finished run either exhausted its plan or stopped for the reason replay establishes. */
export function terminalProblems(audit, stops) {
  if (audit.problems.length) return []
  if (stops.length !== (audit.stop ? 1 : 0) || (audit.stop && stops[0]?.reason !== audit.stop)) {
    return [`recorded stop does not match replay (expected ${audit.stop ?? 'no stop'})`]
  }
  return !audit.stop && !audit.exhausted ? ['run_end before the plan finished without a stopping condition'] : []
}

/** Independent clocks and host labels cannot be authenticated from these fields. Their
 * representation and recovery counts still have to agree with the recorder's protocol. */
export function runProblems({ run, attempts }) {
  const problems = []
  if (!validRunId(run.run_id)) problems.push('missing run ID')
  if (!timestamp(run.finished_at) || run.stops.some((s) => !timestamp(s.at)) || run.segments.some((s) => !timestamp(s.started_at))) {
    problems.push('invalid segment, stop or finish timestamp')
  }
  const recovered = attempts.filter((a) => a.outcome === 'uncertain_after_crash').length
  const first = run.segments[0]
  if (first.torn_bytes || first.recovered_uncertain || run.segments.some((s) => s.recovered_uncertain > 1) ||
      run.segments.reduce((total, s) => total + s.recovered_uncertain, 0) !== recovered) {
    problems.push('run segments disagree with recorded crash recoveries')
  }
  return problems
}
