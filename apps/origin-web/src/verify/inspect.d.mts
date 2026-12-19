// Type surface for inspect.mjs — the /verify one-click inspector's three pure moves.

export interface DecisionEdit {
  /** Index into evaluation.decisions. */
  index: number
  /** The edited field, as a path into the record. */
  path: string
  /** The request id of the edited row. */
  id: string
  from: string
  to: string
}

/** A deep copy with the first decision that differs from the oracle's answer set to that answer. Throws when no row differs. */
export function editOneDecision(record: unknown): { value: unknown; edit: DecisionEdit }
/** One day after the end of the record's stated freshness window, as an ISO time. */
export function laterCheckTime(record: unknown): string
/** The single differing line of two texts with the same line count, numbered from 1; null otherwise. */
export function changedLine(beforeText: string, afterText: string): { number: number; before: string; after: string } | null
