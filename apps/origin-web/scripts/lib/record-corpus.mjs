// The parity corpus (Release 8, T2B1.3) and what Node makes of each input. Shared by
// scripts/record-parity.mjs (Node) and tests/e2e/r8-t2b1-record-parity.spec.ts (the browsers).
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRecord, jsonOutput } from '../verify-record.mjs'
import { BATTERY_IDS, batteryBytes } from '../batteries.mjs'

const APP = resolve(fileURLToPath(import.meta.url), '../../..')
export const FIXTURES = join(APP, 'src/verify/fixtures')
export const NOW = '2026-11-20T13:00:00.000Z'
export const CLOCK_NAME = 'the --now time'

/** Every JSON file under src/verify/fixtures, the /verify examples and both batteries, as text. */
export async function loadCorpus() {
  const { exampleKinds, makeExample } = await import('../../src/verify/examples.mjs')
  const files = readdirSync(FIXTURES, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).sort()
  const corpus = files.map((f) => ({ name: `fixtures/${f}`, text: readFileSync(join(FIXTURES, f), 'utf8') }))
  // The examples carry fresh keys each run; both sides check the same text, made once here.
  for (const kind of exampleKinds) corpus.push({ name: `example:${kind}`, text: JSON.stringify(await makeExample(kind, { issuedAt: '2026-11-20T12:00:00.000Z' }), null, 2) })
  for (const id of BATTERY_IDS) corpus.push({ name: `battery:${id}`, text: batteryBytes(id).toString('utf8') })
  return corpus
}

/**
 * The comparable part of a report. An engine's own words cannot match across engines, so the
 * JSON parser's message and an unexpected error's detail are left out (both are shown to a
 * visitor; see the decision record). Everything else is compared byte for byte.
 */
export function comparable(report) {
  if (report.verdict !== 'NOT VERIFIABLE') return report
  return { verdict: report.verdict, error: report.error.startsWith('not valid JSON (') ? 'not valid JSON (the engine\'s message)' : report.error }
}

/** canonical(), its SHA-256 and the report, as Node and verify-record --json give them. */
export async function nodeResult(text, canonical, sha256) {
  let canon = null
  try { canon = canonical(JSON.parse(text.trim())) } catch (e) { canon = `throws ${e instanceof SyntaxError ? 'SyntaxError' : 'other'}` }
  const bytes = Buffer.from(text, 'utf8')
  const result = await checkRecord(bytes, { clock: { iso: NOW, name: CLOCK_NAME } })
  const json = JSON.parse(jsonOutput({ commit: 'parity', bytes, clock: { iso: NOW, source: '--now' }, report: result.report }))
  return { canonical: canon, sha256: canon.startsWith('throws') ? null : sha256(canon), report: canonical(comparable(json.report)) }
}
