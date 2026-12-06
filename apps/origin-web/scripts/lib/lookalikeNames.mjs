// Names that read as TR-A002 to the eye but are not the ASCII string "TR-A002" (Release 8, T2A.5).
// Written as escapes, never literal characters: a literal invisible or look-alike character does not
// survive a patch or a review. Shared by the page-logic test, the CLI test and the /verify e2e.
export const LOOKALIKES = [
  '\u0422R-A002', '\u03A4R-A002', 'TR-\u0410002', 'TR-\u0391002', '\uFF34\uFF32\uFF0D\uFF21\uFF10\uFF10\uFF12',
  'TR-\u200DA002', 'TR-A002 ', 'tr-a002', '\u{1D413}R-A002', 'TR\u2011A002', 'TR\u2212A002', 'TR-AO02',
  'TR-\u034FA002', 'TR-A002\uFE0F', 'TR-A002\u3164', '\u0442r-a002', 'TR-A\u041E02', 'TR-A00\uFF12',
  'TR\u2013A002', 'TR-A0O2', 'tr-ao02', 'TR-A002\u200B',
]

import { createHash } from 'node:crypto'

const canonical = (value) => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  return JSON.stringify(value)
}
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex')

/** A copy of the published trace renamed to `name`, with event 1's amount edited 480 -> 481 and every hash recomputed. */
export function rechained(published, name) {
  const trace = structuredClone(published)
  trace.artifact = name
  trace.events[0].side_effect.amount_usd = 481
  let prev = '0'.repeat(64)
  for (const event of trace.events) {
    delete event.event_hash
    event.prev_hash = prev
    if (event.action === 'evidence.digest_sealed') event.chain_root = prev
    event.event_hash = sha256(canonical(event))
    prev = event.event_hash
  }
  trace.final_digest = prev
  trace.log_digest = sha256(canonical(trace.events.map((e) => e.event_hash)))
  return trace
}
