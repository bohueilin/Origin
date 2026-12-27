#!/usr/bin/env node
// inference-lab run: plan a manifest, then run an approved manifest against the mock transport or,
// with an explicit spend confirmation, a live provider. Writes a journal and an evaluation bundle
// outside this repository. Concurrency is one; every attempt is reserved before it is sent.
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { consoleText, parseOptions } from './lib/cli.mjs'
import * as mock from './adapters/mock.mjs'
import { KEPT_HEADERS, MAX_RESPONSE_BYTES, auditAttempts, headersFit, journalProblems, retryWait, terminalProblems } from './lib/audit.mjs'
import { HARD_CEILING_USD, admit, claimApproval, ensureDirectory, formatUsd, lockRun, openJournal, publishExclusive, recoverUncertain, settle, usdToPusd } from './lib/budget.mjs'
import { canonical, keyThumbprint, sha256 } from './lib/oracle.mjs'
import { normalizeCompletion, parseJsonStrict } from './lib/parse.mjs'
import { ADAPTERS, attemptsFrom, attest, buildBundle, buildManifest, bytesSha256, livePlanProblems, manifestProblem, requestFor, summaryLines } from './lib/record.mjs'

const REPO = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
// A linked worktree can itself live below another checkout. Protect both even through aliases.
const SOURCES = [REPO]
for (let p = dirname(REPO); dirname(p) !== p; p = dirname(p)) {
  if (existsSync(join(p, '.git'))) SOURCES.push(p)
}
// T0's per-run cap. Raising it is a reviewed code change, never a flag or a manifest field.
export { HARD_CEILING_USD }

export function refuseInsideRepo(path) {
  const full = resolve(path)
  // Resolve links in the nearest existing ancestor *before* creating anything below it.
  let ancestor = full
  while (!lstatSync(ancestor, { throwIfNoEntry: false })) ancestor = dirname(ancestor)
  const actual = resolve(realpathSync(ancestor), relative(ancestor, full))
  if ([full, actual].some((p) => SOURCES.some((source) => p === source || p.startsWith(source + sep)))) throw new Error(`${full} is inside this repository; write runs and manifests outside tracked source`)
  return actual
}

/** The approved manifest: its exact bytes must hash to the approved sha256 and be canonical JSON. */
export function loadManifest(bytes, approvedSha256) {
  if (!/^[0-9a-f]{64}$/.test(approvedSha256 ?? '')) throw new Error('--approved-sha256 takes the 64-hex sha256 the owner approved')
  const actual = bytesSha256(bytes)
  if (actual !== approvedSha256) throw new Error(`the manifest's sha256 is ${actual}, not the approved ${approvedSha256}`)
  const manifest = parseJsonStrict(bytes)
  if (canonical(manifest) !== bytes.toString('utf8')) throw new Error('the manifest is not canonical JSON, so its file sha256 is not its identity')
  const problem = manifestProblem(manifest)
  if (problem) throw new Error(`manifest: ${problem}`)
  return manifest
}

/** Every reason a live run may not start. Credentials are checked for presence only. */
export function liveRefusals(manifest, env, approveSpendUsd) {
  const { limits, models } = manifest.inputs.pilot
  const refusals = livePlanProblems(manifest)
  if (approveSpendUsd !== limits.spend_ceiling_usd) refusals.push(`--approve-spend-usd must state the manifest's ceiling, ${limits.spend_ceiling_usd}`)
  const paid = models.filter((m) => m.provider === 'fireworks')
  const key = env[ADAPTERS.fireworks.AUTH_ENV]
  if (paid.length > 0 && (typeof key !== 'string' || !key || /\s/.test(key))) refusals.push(`${ADAPTERS.fireworks.AUTH_ENV} is not set or contains whitespace`)
  return refusals
}

// This pilot asks for one tiny decision object. Bound actual decoded bytes even when
// Content-Length is missing or wrong. Leaving the iterator cancels the rest of the stream.
async function capture(res, authorization) {
  const headers = Object.fromEntries(KEPT_HEADERS.filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)]))
  const chunks = []
  let n = 0
  if (res.body) {
    for await (const chunk of res.body) {
      n += chunk.byteLength
      if (n > MAX_RESPONSE_BYTES) return { problem: 'response_too_large' }
      chunks.push(chunk)
    }
  }
  if (!headersFit(headers)) return { problem: 'response_too_large' }
  const bytes = Buffer.concat(chunks)
  if (authorization) {
    const key = authorization.slice('Bearer '.length)
    // Check one layer of JSON escapes anywhere in the captured text, including
    // ignored fields, duplicate keys and error bodies that cannot be normalized.
    const echoes = (text) => text.includes(key) || (text.includes('\\') &&
      text.replace(/\\(?:u[0-9a-fA-F]{4}|["\\/bfnrt])/g, (escape) => JSON.parse('"' + escape + '"')).includes(key))
    if (echoes(bytes.toString('utf8')) || Object.values(headers).some(echoes)) return { problem: 'credential_echo' }
  }
  return { headers, bytes }
}

async function send({ request, sample, attemptNo, env, fetchImpl, timeoutMs, started }) {
  const { model } = request
  const fetchFn = model.provider === 'mock' ? mock.fetchFor(model, sample, attemptNo) : fetchImpl
  const headers = ADAPTERS[model.provider].headers(env)
  const elapsed = () => Math.round((performance.now() - started) * 10) / 10
  try {
    const res = await fetchFn(model.endpoint, { method: 'POST', redirect: 'manual', headers, body: request.body, signal: AbortSignal.timeout(timeoutMs) })
    const { bytes, headers: kept, problem } = await capture(res, headers.authorization)
    if (problem) return { outcome: 'network_error', http_status: null, headers: {}, bytes: null, captureProblem: problem, latency_ms: elapsed() }
    return { outcome: res.status === 200 ? 'response' : 'http_error', http_status: res.status, headers: kept, bytes, latency_ms: elapsed() }
  } catch (e) {
    const outcome = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network_error'
    return { outcome, http_status: null, headers: {}, bytes: null, latency_ms: elapsed() }
  }
}

/** One planned sample. Returns null to go on, or the reason the whole run must stop. */
async function runSample(ctx, sample) {
  const { manifest, journal, limits, now } = ctx
  const request = requestFor(manifest, sample)
  let retryOf = null
  for (let attemptNo = 1; ; attemptNo += 1) {
    const admitted = admit(journal.events, { ceilingPusd: usdToPusd(limits.spend_ceiling_usd), maxHttpAttempts: limits.max_http_attempts }, request.reservedPusd, request.transport)
    if (!admitted.ok) return admitted.reason
    const attempt_id = `${sample.sample_id}#${attemptNo}`
    // Start both clocks together. Excluding the reservation fsync from latency would
    // put the recorded arrival too early and could refuse a valid HTTP-date retry.
    const started = performance.now()
    const started_at = now()
    journal.append({
      type: 'reserve', attempt_id, sample_id: sample.sample_id, attempt_no: attemptNo, retry_of: retryOf, transport: request.transport,
      reserved_pusd: request.reservedPusd, input_token_bound: request.inputBound, output_token_bound: request.outputBound,
      request_sha256: bytesSha256(request.body), request_b64: request.body.toString('base64'), started_at,
    })
    const sent = await send({ request, sample, attemptNo, env: ctx.env, fetchImpl: ctx.fetchImpl, timeoutMs: limits.request_timeout_ms, started })
    const at = now()
    // Wall timestamps store whole milliseconds. On an HTTP error align the recorded
    // arrival to that clock if it agrees with measured elapsed time within one tick.
    // This preserves a date exactly at the retry limit across a fractional tick. A
    // larger clock correction must not manufacture time for a retry.
    if (sent.outcome === 'http_error') {
      const wallElapsed = Date.parse(at) - Date.parse(started_at)
      if (wallElapsed >= 0 && Math.abs(wallElapsed - sent.latency_ms) <= 1) sent.latency_ms = wallElapsed
    }
    const usage = sent.outcome === 'response' ? normalizeCompletion(sent.bytes).usage : null
    const settled = settle({ outcome: sent.outcome, captureProblem: sent.captureProblem, usage, reservedPusd: request.reservedPusd, inputBound: request.inputBound, outputBound: request.outputBound, maxTokens: request.model.decoding.max_tokens, rates: request.rates })
    journal.append({
      type: 'result', attempt_id, outcome: sent.outcome, http_status: sent.http_status, headers: sent.headers,
      response_b64: sent.bytes ? sent.bytes.toString('base64') : null, response_sha256: sent.bytes ? bytesSha256(sent.bytes) : null,
      latency_ms: sent.latency_ms, ...settled, at,
    })
    // The first completed response counts for its sample, malformed or not: never retried.
    if (sent.outcome === 'response') return settled.problem
    // A timeout or network error may still have been billed: uncertain, stop, never re-send.
    if (sent.outcome !== 'http_error') return settled.problem ?? sent.outcome
    // Decided from the durable record, exactly as the audit and the verifier will read it.
    const wait = retryWait(attemptsFrom(journal.events).at(-1), limits)
    if (wait === null) return `http_${sent.http_status}`
    await ctx.sleep(wait * 1000)
    retryOf = attempt_id
  }
}

function runSummary(events, mode) {
  return {
    run_id: events.find((e) => e.type === 'run_start').run_id,
    mode,
    segments: events.filter((e) => e.type === 'run_start').map(({ at, node, platform, torn_bytes, recovered_uncertain }) => ({ started_at: at, node, platform, torn_bytes, recovered_uncertain })),
    stops: events.filter((e) => e.type === 'stop').map(({ reason, at }) => ({ reason, at })),
    finished_at: events.findLast((e) => e.type === 'run_end')?.at ?? null,
  }
}

/** Where live runs claim their approvals: outside the repository, shared by every run directory. */
export const defaultStateDir = () => process.env.INFERENCE_LAB_STATE_DIR || join(homedir(), '.inference-lab')

/**
 * Runs (or resumes) one manifest into outDir. A live run first claims its approval (see
 * claimApproval). A resumed journal is audited against the manifest before anything is sent, and a
 * stop that a durable result forces is honoured even if the crash kept it from being written. A
 * resumed run never re-sends a sample that has any attempt: an attempt cut off by a crash is
 * recorded as uncertain and keeps its reservation.
 */
export async function runExperiment({ manifest, approvedSha256, outDir, mode, resume = false, attestation = false, stateDir = null, env = {}, approveSpendUsd = null, fetchImpl = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => new Date().toISOString() }) {
  // The programmatic entry point must observe the same checks as the CLI. Take a private
  // snapshot so the caller cannot change the plan while we await the first response.
  manifest = structuredClone(manifest)
  const problem = manifestProblem(manifest)
  if (problem) throw new Error(`manifest: ${problem}`)
  const { pilot } = manifest.inputs
  if (pilot.mode !== mode) throw new Error(`this is a ${pilot.mode} manifest; run it with the ${pilot.mode} command`)
  const manifest_sha256 = sha256(canonical(manifest))
  if (mode === 'live') {
    const refusals = liveRefusals(manifest, env, approveSpendUsd)
    if (approvedSha256 !== manifest_sha256) refusals.push('the approved manifest sha256 is missing or does not match')
    if (refusals.length) throw new Error(`live run refused:\n  ${refusals.join('\n  ')}`)
    if (!stateDir) throw new Error('a live run needs a state directory for its approval claim')
  }
  const dir = refuseInsideRepo(outDir)
  if (mode === 'live') {
    stateDir = refuseInsideRepo(stateDir)
    refuseInsideRepo(join(stateDir, 'claims'))
  }
  if (!resume) ensureDirectory(dir)
  const unlock = lockRun(dir)
  let journal = null
  try {
    const output = join(dir, 'bundle.json')
    const signature = join(dir, 'attestation.json')
    const existing = lstatSync(output, { throwIfNoEntry: false })
    const signed = lstatSync(signature, { throwIfNoEntry: false })
    if (!resume && lstatSync(join(dir, 'journal.jsonl'), { throwIfNoEntry: false })) throw new Error(`${dir} already holds a run journal: pass --resume to continue that run, or choose a new --out`)
    if (!resume && (existing || signed)) throw new Error('this directory already contains evidence. Choose a new --out')
    const claim = mode === 'live' ? claimApproval(stateDir, { manifestSha256: manifest_sha256, runDir: dir, resume }) : null
    journal = openJournal(dir, { resume })
    const problems = resume ? journalProblems(manifest_sha256, journal.events, mode) : []
    const stops = journal.events.filter((e) => e?.type === 'stop')
    const ended = journal.events.at(-1)?.type === 'run_end'
    if (ended && journal.tornBytes) problems.push('unexpected bytes after run_end')
    if (!problems.length) {
      const audit = auditAttempts(manifest, attemptsFrom(journal.events))
      problems.push(...audit.problems)
      if (ended || stops.length) problems.push(...terminalProblems(audit, stops))
    }
    if (problems.length) throw new Error(`the journal cannot be resumed; nothing was sent:\n  ${problems.slice(0, 8).join('\n  ')}`)
    const runId = journal.events.find((e) => e.type === 'run_start')?.run_id ?? claim?.run_id ?? randomUUID()
    if (claim && claim.run_id !== runId) throw new Error(`this directory holds run ${runId}, but the approval was claimed by run ${claim.run_id}`)
    const sealOnly = ended && attestation && existing?.isFile() && !signed
    if ((existing || signed) && !sealOnly) {
      if (stops.length) throw new Error(`this run stopped (${stops[0].reason}); a stopped run is not resumed`)
      throw new Error('this directory already contains published evidence. Do not resume a finished run')
    }
    // A crash can happen between the stop, run_end and publication. In that case the only
    // permitted work is finalization. Never append a run segment or send another request.
    let stop = stops[0]?.reason ?? null
    if (!ended && !stop) {
      stop = await continueRun({ manifest, journal, runId, manifest_sha256, mode, env, fetchImpl, sleep, now })
      if (stop) journal.append({ type: 'stop', reason: stop, at: now() })
    }
    if (!ended) journal.append({ type: 'run_end', at: now() })
    const bundle = buildBundle({ manifest, events: journal.events, run: runSummary(journal.events, mode) })
    const encoded = Buffer.from(canonical(bundle))
    if (sealOnly && (existing.size !== encoded.length || !encoded.equals(readFileSync(output)))) {
      throw new Error('the published bundle differs from the journal replay. Refusing to sign')
    }
    const sigil = attestation ? await attest(bundle, now()) : null
    if (!sealOnly) publishExclusive(output, encoded)
    if (sigil) publishExclusive(signature, canonical(sigil))
    return { bundle, stop, dir, signer: sigil && (await keyThumbprint(sigil.pubkey_jwk)) }
  } finally {
    try { journal?.close() } finally { unlock() }
  }
}

async function continueRun({ manifest, journal, runId, manifest_sha256, mode, env, fetchImpl, sleep, now }) {
  // A second crash may have left a durable recovery just before writing run_start.
  const recovered = journal.events.at(-1)?.outcome === 'uncertain_after_crash' ? 1 : recoverUncertain(journal, now())
  journal.append({ type: 'run_start', run_id: runId, manifest_sha256, mode, node: process.version, platform: `${process.platform}-${process.arch}`, torn_bytes: journal.tornBytes, recovered_uncertain: recovered, at: now() })
  // A durable result may force a stop that a crash kept from being written: honour it first.
  let stop = auditAttempts(manifest, attemptsFrom(journal.events)).stop
  const attempted = new Set(journal.events.filter((e) => e.type === 'reserve').map((e) => e.sample_id))
  const ctx = { manifest, journal, limits: manifest.inputs.pilot.limits, env, fetchImpl, sleep, now }
  for (const sample of manifest.derived.planned_samples) {
    if (stop) break
    if (attempted.has(sample.sample_id)) continue
    stop = await runSample(ctx, sample)
  }
  return stop
}

const USAGE = `Usage:
  node tools/inference-lab/run.mjs plan --config FILE --pilot NAME --out MANIFEST [--json]
  node tools/inference-lab/run.mjs mock --manifest FILE --approved-sha256 HEX --out DIR [--resume] [--attest] [--json]
  node tools/inference-lab/run.mjs live --manifest FILE --approved-sha256 HEX --out DIR --approve-spend-usd N [--resume] [--attest] [--json]

plan writes a canonical manifest and prints its sha256; nothing runs and nothing is sent.
mock runs the deterministic controls and scripted faults; no network.
live sends requests and can spend money: it needs the approved sha256, a confirmed eligibility
record for every paid model, the provider key in the environment, and --approve-spend-usd equal
to the manifest's ceiling (at most ${HARD_CEILING_USD} USD). A live manifest covers one run: its first
run claims it in INFERENCE_LAB_STATE_DIR (default ~/.inference-lab), and only --resume of that run
directory may continue it. Output and state paths must be outside this repository.
Exit: 0 finished without a stop, 3 stopped (bundle written), 1 refused or failed, 64 usage.
Verify response coverage separately. Record the manifest hash, bundle hash and signer outside the run.`

function showPlan(manifest, path, json) {
  const { budget, planned_samples } = manifest.derived
  const planned_http = budget.per_model.filter((m) => m.transport === 'http').reduce((n, m) => n + m.planned_samples, 0)
  const { max_http_attempts } = manifest.inputs.pilot.limits
  const manifest_sha256 = sha256(canonical(manifest))
  const unresolved = livePlanProblems(manifest)
  if (json) {
    console.log(canonical({ manifest_sha256, pilot: manifest.inputs.name, mode: manifest.inputs.pilot.mode,
      planned: planned_samples.length, planned_http, max_http_attempts, budget, unresolved }))
    return
  }
  console.log([
    `manifest ${path}`, `sha256 ${manifest_sha256}`,
    `${planned_samples.length} planned samples · ${planned_http} HTTP samples · at most ${max_http_attempts} HTTP attempts`,
    `admission ceiling ${formatUsd(budget.ceiling_pusd)} · largest single reservation ${formatUsd(budget.max_single_reservation_pusd)}`,
    `usage bound if all requests settle within input and max_tokens bounds, before retries ${formatUsd(budget.cost_bound_if_max_tokens_holds_pusd)}`,
    'Plan only. No requests sent. Save the manifest hash separately for review.',
    ...(unresolved.length ? [`Live run blocked · ${unresolved.length} unresolved checks`, ...unresolved.map((r) => `  ${r}`)] : []),
  ].map(consoleText).join('\n'))
}

function showRun({ bundle, stop, dir, signer }, json) {
  const bundle_sha256 = sha256(canonical(bundle))
  const { manifest_sha256, models, overall, run } = bundle
  if (json) {
    console.log(canonical({ manifest_sha256, bundle_sha256, signer, run_id: run.run_id, mode: run.mode, stop, models, overall }))
    return
  }
  console.log([
    `bundle ${join(dir, 'bundle.json')}`, `bundle sha256 ${bundle_sha256}`, `manifest sha256 ${manifest_sha256}`,
    ...(signer ? [`attestation ${join(dir, 'attestation.json')} · signer ${signer}`] : []),
    `Record the bundle sha256${signer ? ' and signer' : ''} separately beside the approved manifest hash.`,
    `stop ${stop ?? 'none'} · response coverage ${overall.completed} of ${overall.planned} planned`,
    ...(stop ? ['A stopping condition fired. Review the cause even if every response was captured.'] : []),
    ...(overall.completed < overall.planned ? ['Incomplete evidence. Missing responses remain in the planned denominator.'] : []),
    '', ...summaryLines(bundle),
  ].map(consoleText).join('\n'))
}

async function main() {
  let args
  try {
    args = parseOptions({
      config: { type: 'string' }, pilot: { type: 'string' }, out: { type: 'string' }, manifest: { type: 'string' }, json: { type: 'boolean' },
      'approved-sha256': { type: 'string' }, 'approve-spend-usd': { type: 'string' }, resume: { type: 'boolean' }, attest: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    })
  } catch (e) {
    console.error(`${e.message}\n\n${USAGE}`)
    process.exit(64)
  }
  const { values: o, positionals: [command, ...rest] } = args
  if (o.help || process.argv.length === 2) return console.log(USAGE)
  const irrelevant = command === 'plan' ? ['resume', 'attest', 'manifest', 'approved-sha256', 'approve-spend-usd'] : ['config', 'pilot']
  if (command === 'mock') irrelevant.push('approve-spend-usd')
  const required = command === 'plan' ? ['config', 'pilot'] : ['manifest', 'approved-sha256']
  if (command === 'live') required.push('approve-spend-usd')
  if (rest.length || !['plan', 'mock', 'live'].includes(command) || !o.out ||
      required.some((flag) => !o[flag]) || irrelevant.some((flag) => Object.hasOwn(o, flag))) {
    console.error(USAGE)
    process.exit(64)
  }
  try {
    if (command === 'plan') {
      const manifest = buildManifest(parseJsonStrict(readFileSync(o.config)), o.pilot)
      const path = refuseInsideRepo(o.out)
      publishExclusive(path, canonical(manifest))
      showPlan(manifest, path, o.json)
      return
    }
    const manifest = loadManifest(readFileSync(o.manifest), o['approved-sha256'])
    const amount = o['approve-spend-usd']
    if (amount !== undefined && !/^\d+(\.\d{1,2})?$/.test(amount)) throw new Error('--approve-spend-usd requires a decimal amount in USD')
    const approveSpendUsd = amount === undefined ? null : Number(amount)
    const result = await runExperiment({ manifest, approvedSha256: o['approved-sha256'], outDir: o.out, mode: command, resume: o.resume, attestation: o.attest, stateDir: defaultStateDir(), env: process.env, approveSpendUsd })
    showRun(result, o.json)
    process.exitCode = result.stop ? 3 : 0
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e))
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1] !== '-' && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
