// Spending admission, the write-ahead journal and crash recovery for one run directory.
//
// Money is whole pico-USD (1e-12 USD), so sums and comparisons are exact. Every attempt reserves
// a bound on its cost in the journal, fsynced, before its request is sent: input at the uncached
// rate for at most one token per request byte (plus a template allowance), and output for the
// model's whole context window, a bound that holds even if max_tokens does not cap reasoning.
// Only an HTTP 200 with valid usage inside those bounds settles down to its usage estimate; every
// other outcome keeps the full reservation, because the provider may still have billed it.
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, ftruncateSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { canonical } from './oracle.mjs'
import { parseJsonStrict } from './parse.mjs'

export const PUSD_PER_USD = 1e12
export const HARD_CEILING_USD = 5
const CAPTURE_FAILURES = ['response_too_large', 'credential_echo']

/** USD per million tokens → whole pico-USD per token (exact for rates with at most 6 decimals). */
export function pusdPerToken(usdPerMtok) {
  const pusd = Math.round(usdPerMtok * 1e6)
  if (!Number.isSafeInteger(pusd) || pusd < 0 || pusd / 1e6 !== usdPerMtok) {
    throw new TypeError(`rate ${usdPerMtok} USD per 1M tokens: give a number >= 0 with at most 6 decimals`)
  }
  return pusd
}

/** USD (at most 2 decimals, as a ceiling is written) → pico-USD. */
export function usdToPusd(usd) {
  const cents = Math.round(usd * 100)
  if (!Number.isSafeInteger(cents * 1e10) || cents < 0 || cents / 100 !== usd) throw new TypeError(`${usd} USD: give a number >= 0 with at most 2 decimals`)
  return cents * 1e10
}

// Never round a stated bound down, even by a fraction of a microdollar.
export function formatUsd(pusd) {
  if (!Number.isSafeInteger(pusd) || pusd < 0) throw new TypeError('expected a nonnegative integer pico-USD amount')
  const digits = String(pusd).padStart(13, '0')
  return '$' + digits.slice(0, -12) + '.' + digits.slice(-12, -6) + digits.slice(-6).replace(/0+$/, '')
}

export function reservationPusd(rates, inputTokenBound, outputTokenBound) {
  return inputTokenBound * rates.input + outputTokenBound * rates.output
}

export function usageCostPusd(rates, usage) {
  const uncached = usage.input_tokens - usage.cached_input_tokens
  return uncached * rates.input + usage.cached_input_tokens * rates.cached_input + usage.output_tokens * rates.output
}

/**
 * What one finished attempt counts against the ceiling, and the problem (if any) that must stop
 * the run: usage that is missing, ill-formed, outside the reserved bounds, or over max_tokens.
 */
export function settle({ outcome, usage, reservedPusd, inputBound, outputBound, maxTokens, rates, captureProblem }) {
  const retained = (problem) => ({ charged_pusd: reservedPusd, charge_basis: 'retained_reservation', problem })
  // A refused exchange has no retained response bytes. Its cause, like a timeout, is a
  // recorder statement. It can only retain the full reservation and end the run.
  if (outcome === 'network_error' && CAPTURE_FAILURES.includes(captureProblem)) return retained(captureProblem)
  if (outcome !== 'response') return retained(null)
  if (usage.status !== 'valid') return retained(`usage_${usage.status}`)
  const cost = usageCostPusd(rates, usage)
  // Leave room for any already-admitted charges even if the final usage report is enormous.
  // Keep the raw report, stop and decline to publish an inexact amount.
  if (!Number.isSafeInteger(cost + HARD_CEILING_USD * PUSD_PER_USD)) return retained('usage_cost_out_of_range')
  if (usage.input_tokens > inputBound || usage.output_tokens > outputBound) {
    return { charged_pusd: Math.max(cost, reservedPusd), charge_basis: 'usage_over_reservation', problem: 'usage_exceeds_reserved_bound' }
  }
  return { charged_pusd: cost, charge_basis: 'usage_estimate', problem: usage.output_tokens > maxTokens ? 'max_tokens_not_honored' : null }
}

/** Committed pico-USD (finished attempts), open attempts (reserved, no outcome yet) and HTTP attempts. */
export function ledger(events) {
  const finished = new Map(events.filter((e) => e.type === 'result').map((e) => [e.attempt_id, e]))
  let committed = 0
  let open = 0
  let httpAttempts = 0
  for (const e of events.filter((ev) => ev.type === 'reserve')) {
    if (e.transport === 'http') httpAttempts += 1
    if (finished.has(e.attempt_id)) committed += finished.get(e.attempt_id).charged_pusd
    else open += 1
  }
  return { committed, open, httpAttempts }
}

/** Whether one more attempt with this reservation may start. Concurrency is one: nothing may be open. */
export function admit(events, { ceilingPusd, maxHttpAttempts }, reservedPusd, transport) {
  const { committed, open, httpAttempts } = ledger(events)
  if (open > 0) return { ok: false, reason: 'an earlier attempt has no recorded outcome' }
  if (transport === 'http' && httpAttempts + 1 > maxHttpAttempts) return { ok: false, reason: 'http_attempt_limit' }
  if (committed + reservedPusd > ceilingPusd) return { ok: false, reason: 'spend_ceiling' }
  return { ok: true, reason: null }
}

const fsyncDir = (dir) => {
  const fd = openSync(dir, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

/** Persist each new directory entry, including newly created parents of the claim store. */
export function ensureDirectory(dir) {
  const first = mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!first) return
  for (let current = dir; ; current = dirname(current)) {
    fsyncDir(dirname(current))
    if (current === first || dirname(current) === current) break
  }
}

// The link publishes only a whole file and fails if a prior result already occupies the name.
export function publishExclusive(path, contents) {
  const dir = dirname(path)
  const pending = join(dir, `.${randomUUID()}.pending`)
  const fd = openSync(pending, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, contents)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    linkSync(pending, path)
    fsyncDir(dir)
  } finally {
    rmSync(pending)
  }
}

/**
 * The run's append-only journal. Each event is one canonical JSON line, written and fsynced before
 * the caller goes on. A crash can tear only the last write; a torn tail never finished, so the
 * request it would have preceded was never sent, and it is cut off before appending again.
 */
export function openJournal(dir, { resume }) {
  const path = join(dir, 'journal.jsonl')
  const exists = existsSync(path)
  if (exists && !resume) throw new Error(`${path} exists: pass --resume to continue that run, or choose a new --out`)
  if (!exists && resume) throw new Error(`nothing to resume: ${path} does not exist`)
  if (exists) {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('the journal must be a regular file without links')
  }
  const bytes = exists ? readFileSync(path) : Buffer.alloc(0)
  let position = bytes.lastIndexOf(10) + 1
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, position))
  const events = text.split('\n').slice(0, -1).map((line, i) => {
    try {
      return parseJsonStrict(line)
    } catch (e) {
      throw new Error(`journal line ${i + 1} is not unambiguous JSON (${e.message}); the run cannot be resumed`)
    }
  })
  const fd = openSync(path, exists ? 'r+' : 'wx', 0o600)
  // Make a new journal's directory entry durable too, so a power cut cannot lose the whole file.
  if (!exists) {
    try { fsyncDir(dir) } catch (e) { closeSync(fd); throw e }
  }
  const tornBytes = bytes.length - position
  let torn = tornBytes > 0
  return {
    events,
    tornBytes,
    append(event) {
      // Do not change a byte until the caller has audited and accepted the complete prefix.
      if (torn) { ftruncateSync(fd, position); torn = false }
      const line = Buffer.from(`${canonical(event)}\n`, 'utf8')
      // writeSync may write fewer bytes than asked: finish the line before anything is sent.
      for (let written = 0; written < line.length;) {
        const n = writeSync(fd, line, written, line.length - written, position + written)
        if (!n) throw new Error('journal write made no progress')
        written += n
      }
      fsyncSync(fd)
      position += line.length
      events.push(event)
    },
    close: () => closeSync(fd),
  }
}

/** After a crash: an attempt reserved with no outcome is uncertain. It keeps its reservation and is never re-sent. */
export function recoverUncertain(journal, at) {
  const finished = new Set(journal.events.filter((e) => e.type === 'result').map((e) => e.attempt_id))
  const open = journal.events.filter((e) => e.type === 'reserve' && !finished.has(e.attempt_id))
  for (const e of open) {
    journal.append({ type: 'result', attempt_id: e.attempt_id, outcome: 'uncertain_after_crash', http_status: null, headers: {}, response_b64: null, response_sha256: null, latency_ms: null, charged_pusd: e.reserved_pusd, charge_basis: 'retained_reservation', problem: null, at })
  }
  return open.length
}

// Reject blank IDs everywhere while keeping exact identity comparisons between records.
export const validRunId = (id) => typeof id === 'string' && id.trim().length > 0

/**
 * An approved live manifest covers one run. Its first run claims it, durably, in a state directory
 * outside the repository: the claim names one run ID and one canonical run directory, so a second
 * directory or a second process cannot start over with a fresh ceiling and attempt allowance.
 * Crash recovery resumes the claimed run. Deleting or rolling back the state directory defeats
 * this: it guards against mistakes, not against a deliberate local operator.
 */
export function claimApproval(stateDir, { manifestSha256, runDir, resume }) {
  const claims = join(stateDir, 'claims')
  if (!resume) ensureDirectory(claims)
  const path = join(claims, `${manifestSha256}.json`)
  const read = () => {
    if (!lstatSync(path).isFile()) throw new Error('the approval claim must be a regular file')
    const claim = parseJsonStrict(readFileSync(path))
    if (claim?.manifest_sha256 !== manifestSha256 || !validRunId(claim.run_id) || typeof claim.run_dir !== 'string') {
      throw new Error('invalid approval claim for this manifest')
    }
    return claim
  }
  if (resume) {
    if (!existsSync(path)) throw new Error(`manifest ${manifestSha256} has no claimed run to resume`)
    const claim = read()
    if (claim.run_dir !== runDir) throw new Error(`manifest ${manifestSha256} is claimed by the run in ${claim.run_dir}; resume it there`)
    return claim
  }
  // The claim is written whole and fsynced under a private name, then published by a hard link, which
  // fails if a claim exists. So no process, and no crash, ever sees a claim half-written.
  const claim = { manifest_sha256: manifestSha256, run_id: randomUUID(), run_dir: runDir }
  try {
    publishExclusive(path, `${canonical(claim)}\n`)
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    const held = read()
    throw new Error(`manifest ${manifestSha256} was already claimed by run ${held.run_id} in ${held.run_dir}: an approval covers one run. Resume that run, or approve a new manifest.`)
  }
  return claim
}

/** One run per directory at a time. A crash leaves the lock; the operator removes it deliberately. */
export function lockRun(dir) {
  const path = join(dir, 'run.lock')
  let fd
  try {
    fd = openSync(path, 'wx')
  } catch (e) {
    if (e.code === 'EEXIST') throw new Error(`${path} exists: a run may be active, or one crashed. Confirm none is running, delete the lock, then pass --resume.`)
    throw e
  }
  writeSync(fd, `${process.pid}\n`)
  closeSync(fd)
  return () => rmSync(path, { force: true })
}
