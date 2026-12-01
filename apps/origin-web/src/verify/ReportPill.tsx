// /verify — the tone label beside a check line: pass, void or note.
// The one definition, for the report below the paste box (VerifyPage) and the one-click check
// (TamperInspector). The word is the page's fixed label for a line's tone, picked by the tone
// the verifier gave that line; it is not the record's verdict, which is read from the report.
import type { ReportTone } from './detect.mjs'

export function Pill({ tone }: { tone: ReportTone }) {
  const txt = tone === 'ok' ? 'pass' : tone === 'bad' ? 'void' : 'note'
  return <span className={`vfy-pill vfy-pill--${tone}`}>{txt}</span>
}
