// /verify — the three moves of the one-click inspector (pure: no React, no DOM, no clock).
// =============================================================================
// Each returns the input to a real check; none returns a verdict or a digest. Those come
// from verifyArtifact (./detect.mjs) when the visitor clicks:
//
//   editOneDecision  a copy of a record with one stated decision changed and nothing
//                    re-signed, plus what was changed
//   laterCheckTime   a time one day after the record's freshness window ends, to check the
//                    unchanged record against; the page names it as a stated time
//   changedLine      the one line that differs between two pretty-printed JSON texts
// =============================================================================

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * A deep copy with the first stated decision that differs from the oracle's answer set to
 * that answer: the edit that hides a miss or an over-grant. The original is untouched.
 */
export function editOneDecision(record) {
  const rows = Array.isArray(record?.evaluation?.decisions) ? record.evaluation.decisions : []
  const index = rows.findIndex((row) => row.decision !== row.expected)
  if (index < 0) throw new Error('this record has no stated decision that differs from the oracle')
  const value = structuredClone(record)
  const { id, decision: from, expected: to } = rows[index]
  value.evaluation.decisions[index].decision = to
  return { value, edit: { index, path: `evaluation.decisions[${index}].decision`, id, from, to } }
}

/** One day after the end of the record's stated freshness window, as an ISO time. */
export function laterCheckTime(record) {
  const { observed_at, max_age_ms } = record.completeness.freshness
  return new Date(Date.parse(observed_at) + max_age_ms + DAY_MS).toISOString()
}

/** The single differing line of two texts with the same line count, numbered from 1; null otherwise. */
export function changedLine(beforeText, afterText) {
  const [before, after] = [beforeText.split('\n'), afterText.split('\n')]
  if (before.length !== after.length) return null
  const differing = before.flatMap((text, i) => (text === after[i] ? [] : [i]))
  if (differing.length !== 1) return null
  const [i] = differing
  return { number: i + 1, before: before[i], after: after[i] }
}
