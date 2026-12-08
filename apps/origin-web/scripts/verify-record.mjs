#!/usr/bin/env node
// verify-record: /verify's checks from a terminal. It runs the page's own verifier
// (src/verify/detect.mjs) and prints the page's lines, grouped as the page groups them; it adds no
// verification logic of its own. Node alone suffices: a resolve hook finds the workspace packages
// in this repository, so no install is needed. It makes no network request.
import module from 'node:module'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { OTHER_EXITS, VERDICTS } from './lib/verdictTerms.mjs'
import { resolve as workspaceResolve } from './lib/workspace-resolve.mjs'

const USAGE = 64
const HERE = dirname(fileURLToPath(import.meta.url))
// Importing this file (the parity gate does) runs nothing and installs no hook.
const IS_COMMAND = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)

// Run as a command, the hook goes in before the verifier's modules load. registerHooks is
// process-wide, so an importer keeps its own resolution. The check names the API, not a version.
if (IS_COMMAND) {
  if (typeof module.registerHooks !== 'function') {
    console.error('verify-record needs module.registerHooks, which this Node does not provide.')
    process.exit(USAGE)
  }
  module.registerHooks({ resolve: workspaceResolve })
}

const { NotVerifiable, KIND_LABELS, hexPoint, parseArtifact, verifyArtifact } = await import('../src/verify/detect.mjs')
const { GROUP_TITLES, codeWords, groupReport, lineLabel } = await import('../src/verify/reportGroups.mjs')
const { MAX_VERIFY_BYTES, tooLargeMessage } = await import('../src/verify/siteRecordSize.mjs')
const { canonical } = await import('@origin/evidence/env-evidence')
const { ACTION_RUN_SCHEMA_VERSIONS } = await import('@origin/evidence/action-run-evidence')

export const MANIFEST = resolve(HERE, '../src/verify/fixtures/break/manifest.json')

const HELP = `Usage:
  node apps/origin-web/scripts/verify-record.mjs <file|-> [--now ISO | --now-from-record] [--pin THUMBPRINT] [--json] [--accept-untrusted] [--max-bytes N]
  node apps/origin-web/scripts/verify-record.mjs --battery <support-gym-v1|iam-gym-v1> [--out FILE]
  node apps/origin-web/scripts/verify-record.mjs --selftest

Runs the checks /verify runs, with the same code, and prints the page's lines; where the page
draws a scorecard for a reproduced result, this prints the verifier's one-line result. Tested on
Node 22 and 25. No install, no network.

A record is fresh for the window it declares (30 days for a record made on /reference-check).
After that it reads VOID; pass --now to check it as of another time.

  --now ISO            check freshness against this time instead of this device's clock
  --now-from-record    use the record's own completeness.freshness.observed_at (a claim, not a trusted time)
  --pin THUMBPRINT     require this signer thumbprint (Origin Attestations only, as on /verify)
  --json               print one canonical JSON object instead of lines
  --accept-untrusted   exit 0 when the verdict is UNTRUSTED; the printed verdict does not change
  --strict             accepted for older scripts; UNTRUSTED already exits 4
  --max-bytes N        raise the 262,144-byte limit /verify applies

Exit codes and verdicts (scripts/lib/verdictTerms.mjs):
${VERDICTS.map((v) => `  ${String(v.exit).padEnd(3)} ${v.verdict}: ${v.meaning}`).join('\n')}
${OTHER_EXITS.map((o) => `  ${String(o.exit).padEnd(3)} ${o.when}`).join('\n')}

Exit 0 is not a deployment authorization gate. Automation that needs signer trust needs a separate per-format acceptance or key-pin policy.`

const EXIT = Object.fromEntries(VERDICTS.map((v) => [v.verdict, v.exit]))
const TONE = { ok: 'PASS', bad: 'FAIL', info: 'NOTE' }

export function commit() {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: HERE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'unknown'
  } catch {
    return 'unknown'
  }
}

/**
 * Check one input as /verify does. `clock` is { iso, name } (name: how freshness lines name the
 * clock; undefined keeps the page's "this device's clock"). Returns the verdict, the exit code and
 * either the page's report or the page's NOT VERIFIABLE sentence.
 */
export async function checkRecord(bytes, { clock, pin, maxBytes = MAX_VERIFY_BYTES, acceptUntrusted = false } = {}) {
  const refuse = (error, detail = null) => ({ verdict: 'NOT VERIFIABLE', exit: EXIT['NOT VERIFIABLE'], report: { verdict: 'NOT VERIFIABLE', error, detail } })
  if (bytes.length > maxBytes) return refuse(tooLargeMessage(bytes.length))
  const parsed = parseArtifact(bytes.toString('utf8'))
  if (!parsed.ok) return refuse(parsed.error)
  let report
  try {
    report = await verifyArtifact(parsed.value, { now: clock.iso, ...(clock.name ? { clockName: clock.name } : {}), ...(pin ? { expectedThumbprint: pin } : {}) })
  } catch (e) {
    if (e instanceof NotVerifiable) return refuse(e.message, e.detail)
    throw e
  }
  // The only way a verdict other than VALID exits 0.
  const exit = acceptUntrusted && report.verdict === 'UNTRUSTED' ? 0 : EXIT[report.verdict]
  return { verdict: report.verdict, exit, report }
}

/** The first failed check: the one the report names, else the label of its first failed line. */
export const firstFailed = (report) => report.failed?.check ?? report.lines?.find((line) => line.tone === 'bad')?.label ?? null

/** The --json output: canonical() of what was checked, with which clock, and the page's report. */
export const jsonOutput = ({ commit: c, bytes, clock, report }) => canonical({
  verifier: { commit: c, schema_versions: ACTION_RUN_SCHEMA_VERSIONS },
  input: { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length },
  clock: { iso: clock.iso, source: clock.source },
  report,
})

/**
 * The human output: the page's lines, grouped as the page groups them, then the verdict and scope.
 * A stated result is the verifier's one line (label and text); the page draws a reproduced one as
 * its scorecard instead, which this does not copy.
 */
export function humanOutput({ commit: c, bytes, clock, pin, report: raw }, paint = (_, s) => s) {
  // A record's own text can hold terminal escapes or bidi controls: each prints as its U+XXXX code.
  const plain = (s) => s.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu, hexPoint)
  const report = JSON.parse(JSON.stringify(raw), (_, v) => (typeof v === 'string' ? plain(v) : v))
  clock = { ...clock, iso: plain(clock.iso) }
  const out = [`verify-record ${c} · input sha256 ${createHash('sha256').update(bytes).digest('hex')} · ${bytes.length} bytes · clock ${clock.iso} (${clock.source})${bytes.length > MAX_VERIFY_BYTES ? ' · the page would refuse this input' : ''}`]
  if (pin) out.push(`pinned thumbprint ${pin}`)
  if (report.verdict === 'NOT VERIFIABLE') {
    out.push('', `${paint('bad', 'NOT VERIFIABLE')} · ${report.error}`)
    return out.join('\n')
  }
  const line = (l) => `${paint(l.tone, TONE[l.tone])}  ${lineLabel(report.kind, l.label)} — ${l.text}`
  const groups = groupReport(report)
  // The page's label says "in this tab"; a terminal says "by this command".
  if (report.result) out.push('', report.result.label ? `${report.result.label.replace('in this tab', 'by this command')} ${report.result.text}` : report.result.text, ...(report.result.notTested ? [report.result.notTested] : []))
  out.push('', report.headline)
  if (groups.open.length) out.push('', ...groups.open.map(line))
  for (const [title, lines] of [[GROUP_TITLES.checked, groups.checked], [GROUP_TITLES.notes, groups.notes]]) {
    if (lines.length) out.push('', `${title} (${lines.length})`, ...lines.map((l) => `  ${line(l)}`))
  }
  const tone = report.ok ? 'ok' : report.verdict === 'VOID' ? 'bad' : 'info'
  const format = report.code != null ? codeWords(report.kind, report.code) : KIND_LABELS[report.kind]
  // The page's UNRECOGNIZED scope speaks of the tab; a terminal keeps only "Nothing was verified."
  out.push('', [paint(tone, report.verdict), format, report.formatScope].filter(Boolean).join(' · '), `What this establishes: ${report.scope.replace(' — and nothing you pasted left this tab.', '.')}`)
  return out.join('\n')
}

/** Colour only on a terminal, and not when NO_COLOR is set to a non-empty value (an empty one does not count). */
export const wantsColour = (isTTY, env) => Boolean(isTTY) && !env.NO_COLOR

// Every committed break fixture, checked as the manifest says, against the outcome it records.
export async function selftest() {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
  const misses = []
  for (const entry of manifest.fixtures) {
    const bytes = readFileSync(resolve(dirname(MANIFEST), entry.file))
    const result = await checkRecord(bytes, { clock: { iso: entry.now, name: 'the --now time' }, acceptUntrusted: entry.accept_untrusted === true })
    const failed = firstFailed(result.report)
    if (result.verdict !== entry.verdict || result.exit !== entry.exit || failed !== entry.first_failed) {
      misses.push(`${entry.file}: ${result.verdict} exit ${result.exit} first failed ${failed}; the manifest says ${entry.verdict} exit ${entry.exit} first failed ${entry.first_failed}`)
    }
  }
  return { total: manifest.fixtures.length, misses }
}

function usage(message) {
  console.error(`${message}\nRun with --help for usage.`)
  process.exit(USAGE)
}

async function main() {
  let args
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        now: { type: 'string' }, 'now-from-record': { type: 'boolean' }, pin: { type: 'string' }, json: { type: 'boolean' },
        strict: { type: 'boolean' }, 'accept-untrusted': { type: 'boolean' }, 'max-bytes': { type: 'string' }, battery: { type: 'string' }, out: { type: 'string' },
        selftest: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
      },
    })
  } catch (e) {
    return usage(e instanceof Error ? e.message : String(e))
  }
  const { values: o, positionals } = args
  if (o.help) return console.log(HELP)
  if (o.strict && o['accept-untrusted']) return usage('Give --strict or --accept-untrusted, not both.')

  if (o.selftest) {
    const { total, misses } = await selftest()
    for (const miss of misses) console.log(`FAIL  ${miss}`)
    console.log(`selftest: ${total - misses.length} of ${total} fixtures give the outcome the manifest records`)
    process.exit(misses.length ? 1 : 0)
  }

  if (o.battery !== undefined) {
    const { BATTERY_IDS, batteryBytes } = await import('./batteries.mjs')
    if (!BATTERY_IDS.includes(o.battery)) return usage(`--battery takes ${BATTERY_IDS.join(' or ')}.`)
    const bytes = batteryBytes(o.battery)
    if (o.out) writeFileSync(o.out, bytes)
    console.log(`${o.battery} · sha256 ${createHash('sha256').update(bytes).digest('hex')} · ${bytes.length} bytes${o.out ? ` · written to ${o.out}` : ''}`)
    return
  }

  if (positionals.length !== 1) return usage('Give one file to check, or - to read standard input.')
  if (o.now !== undefined && o['now-from-record']) return usage('Give --now or --now-from-record, not both.')
  let maxBytes = MAX_VERIFY_BYTES
  if (o['max-bytes'] !== undefined) {
    maxBytes = Number(o['max-bytes'])
    // Only raises: a lower limit would print the page's refusal sentence, which names 256 KB.
    if (!Number.isSafeInteger(maxBytes) || maxBytes < MAX_VERIFY_BYTES) return usage('--max-bytes takes a whole number of bytes, and can only raise the 262,144-byte limit.')
  }
  let bytes
  try {
    bytes = readFileSync(positionals[0] === '-' ? 0 : positionals[0])
  } catch (e) {
    return usage(`Cannot read ${positionals[0]}: ${e instanceof Error ? e.message : String(e)}`)
  }

  // The device clock by default, as on /verify.
  let clock = { iso: new Date().toISOString(), source: 'device clock', name: undefined }
  if (o.now !== undefined) {
    const ms = Date.parse(o.now)
    if (!Number.isFinite(ms)) return usage(`--now takes an ISO time such as 2026-12-01T00:00:00Z; got ${o.now}.`)
    clock = { iso: new Date(ms).toISOString(), source: '--now', name: 'the --now time' }
  } else if (o['now-from-record']) {
    const parsed = parseArtifact(bytes.toString('utf8'))
    if (!parsed.ok) return usage('--now-from-record needs a JSON record, and this input is not JSON; pass --now instead.')
    const observed = parsed.value?.completeness?.freshness?.observed_at
    if (typeof observed !== 'string' || !Number.isFinite(Date.parse(observed))) {
      return usage('--now-from-record needs the record\'s completeness.freshness.observed_at, and this record states none; pass --now instead.')
    }
    clock = { iso: observed, source: "the record's own observed_at", name: "the record's own observed_at" }
  }

  const result = await checkRecord(bytes, { clock, pin: o.pin, maxBytes, acceptUntrusted: o['accept-untrusted'] })
  const run = { commit: commit(), bytes, clock, pin: o.pin, report: result.report }
  if (o.json) console.log(jsonOutput(run))
  else {
    const colour = wantsColour(process.stdout.isTTY, process.env)
    const codes = { ok: 32, bad: 31, info: 33 }
    console.log(humanOutput(run, colour ? (tone, s) => `\x1b[${codes[tone]}m${s}\x1b[0m` : undefined))
  }
  process.exit(result.exit)
}

if (IS_COMMAND) await main()
