// /verify — the one-click check (Release 8, M2).
// =============================================================================
// Signs a synthetic record in this tab (./examples.mjs, the page's own example) and re-checks
// it with verifyArtifact (./detect.mjs), the verifier the paste box uses. Four buttons: make
// an intact record, edit one stated decision without re-signing, check the unchanged record
// against a stated later time, restore the intact record.
//
// The verdict word, the first failed check, both digests, the check lines and the scope note
// are read from the report at click time; the edited field and the changed JSON line are read
// from the two records. This file holds no verdict word in any letter case and no digest
// (src/verify/inspect.test.ts reads it to check). The one fixed word beside a result is the
// page's own tone label on each check line (./ReportPill), picked by that line's tone.
//
// The later check does not pretend time passed: it passes the verifier a stated time, names
// that time in every line, and prints the device clock's reading beside it as not used.
// =============================================================================
import { useRef, useState } from 'react'
import { supportTasks } from '@origin/verifier-core/supportGym'
import { verifyArtifact } from './detect.mjs'
import type { VerifyReport } from './detect.mjs'
import { makeExample } from './examples.mjs'
import { changedLine, editOneDecision, laterCheckTime } from './inspect.mjs'
import type { DecisionEdit } from './inspect.mjs'
import { Pill } from './ReportPill'

type View = 'intact' | 'edited' | 'later'
type Made = { completeness: { freshness: { observed_at: string; max_age_ms: number } } }
interface Check {
  view: View
  /** The record as signed; the other views are checks of it or of an edited copy. */
  intact: Made
  checked: unknown
  edit: DecisionEdit | null
  report: VerifyReport
  /** The device clock's reading at the click. */
  device: string
  /** The stated later time, when the check used one. */
  stated: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000
const SHOWN_CHECKS = ['digest', 'signature', 'freshness']
const days = (ms: number) => { const n = Math.round(ms / DAY_MS); return `${n} day${n === 1 ? '' : 's'}` }
const pretty = (value: unknown) => JSON.stringify(value, null, 2)

// Two lines either side of the changed one, which shows as its old and its new text.
// A phone has no room for the eight spaces a decision is indented by, so there the stylesheet
// leaves out the indent every shown line starts with (.vfi-diff__indent) and shows the note
// that says how many spaces that is. Every character that is drawn is drawn as it is.
function Excerpt({ text, change }: { text: string; change: { number: number; before: string; after: string } }) {
  const lines = text.split('\n')
  const first = Math.max(1, change.number - 2)
  const context = lines.slice(first - 1, Math.min(lines.length, change.number + 2))
  const indent = Math.min(...[...context, change.before].map((line) => line.search(/\S|$/)))
  const row = (number: number, line: string, was?: boolean) => (
    <div key={`${number}${was === undefined ? '' : was ? '-' : '+'}`} className={`vfi-diff__row${was === undefined ? '' : was ? ' is-was' : ' is-now'}`} data-change={was === undefined ? undefined : was ? 'was' : 'now'}>
      <span className="vfi-diff__no">{number}</span>
      <span className="vfi-diff__mark">{was === undefined ? '' : <><span aria-hidden="true">{was ? '−' : '+'}</span><span className="sr-only">{was ? 'was' : 'now'}</span></>}</span>
      <code><span className="vfi-diff__indent">{line.slice(0, indent)}</span>{line.slice(indent)}</code>
    </div>
  )
  return (
    <>
      <div className="vfi-diff" role="group" aria-label={`Line ${change.number} of the record's JSON, as signed and as edited`}>
        {context.flatMap((line, i) => (first + i === change.number ? [row(change.number, change.before, true), row(change.number, change.after, false)] : [row(first + i, line)]))}
      </div>
      {indent > 0 ? <p className="vfi-diff__note">Each line is shown without its first {indent} spaces.</p> : null}
    </>
  )
}

// linked: a record arrived in the page's link, so this panel's numbers are labelled as an example.
export function TamperInspector({ linked = false }: { linked?: boolean }) {
  const [check, setCheck] = useState<Check | null>(null)
  const [busy, setBusy] = useState(false)
  // One check at a time. `busy` disables the buttons once React has rendered it; the ref also
  // holds for a second activation in the same task, which a script can make before that render.
  const running = useRef(false)
  const [error, setError] = useState<string | null>(null)

  // `renew` signs a new record; otherwise the shown one is checked again, signed first if none is.
  const run = async (view: View, renew = false) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      const intact = !renew && check ? check.intact : (await makeExample('action-run')) as Made
      const edited = view === 'edited' ? editOneDecision(intact) : null
      const stated = view === 'later' ? laterCheckTime(intact) : null
      const checked = edited ? edited.value : intact
      const device = new Date().toISOString()
      // The device clock decides freshness unless a later time is stated; the lines then name that time.
      const report = await verifyArtifact(checked, stated ? { now: stated, clockName: `the stated check time ${stated}` } : { now: device })
      setCheck({ view, intact, checked, edit: edited?.edit ?? null, report, device, stated })
    } catch (e) {
      setCheck(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const view = check?.view ?? null
  const canRestore = view === 'edited' || view === 'later'
  const report = check?.report
  const text = check ? pretty(check.checked) : ''
  const change = check?.edit ? changedLine(pretty(check.intact), text) : null
  const { observed_at: observed, max_age_ms: windowMs } = check?.intact.completeness.freshness ?? { observed_at: '', max_age_ms: 0 }

  return (
    <section className="product-panel vfi" aria-labelledby="vfi-title">
      <div className="workspace-heading">
        <p className="workspace-eyebrow">One-click check · synthetic record</p>
        {linked ? <p className="vfy-example-tag">Example, not the record in your link</p> : null}
        <h2 id="vfi-title">Try it on a record made in this tab</h2>
        <p className="section__lede">This signs a synthetic record in this tab, then re-checks it with the same verifier as the box below. Every value shown is computed when you click.</p>
      </div>
      <div className="vfi-steps" role="group" aria-label="One-click checks">
        {/* aria-current, not aria-pressed: these are not toggles. A second press runs the check again, and the first signs a new record. */}
        {/* While a check runs all four are aria-disabled, so a press that starts nothing reads as unavailable.
            aria-disabled, not disabled: a button keeps keyboard focus through its own check, and Restore after it restores.
            The muted look is keyed to data-unavailable, not aria-disabled: a check lasts about 10 ms, and a look
            tied to it flashed for one frame in Firefox and WebKit. */}
        <button type="button" className="vfi-step" aria-current={view === 'intact'} aria-disabled={busy || undefined} onClick={() => run('intact', true)}>Make an intact record</button>
        <button type="button" className="vfi-step" aria-current={view === 'edited'} aria-disabled={busy || undefined} onClick={() => run('edited')}>Edit one decision, do not re-sign</button>
        <button type="button" className="vfi-step" aria-current={view === 'later'} aria-disabled={busy || undefined} onClick={() => run('later')}>Check it at a later stated time</button>
        <button type="button" className="vfi-step" aria-disabled={busy || !canRestore} data-unavailable={!canRestore || undefined} onClick={() => { if (canRestore) run('intact') }}>Restore the intact record</button>
      </div>
      {/* aria-atomic: each result is read whole, with its labels, not only the words that changed. */}
      <div className="vfi-summary" aria-live="polite" aria-atomic="true" aria-busy={busy}>
        {error ? <p className="vfi-rest">The check could not run ({error}). Nothing was verified.</p> : null}
        {!report && !error ? <p className="vfi-rest">Nothing checked yet.</p> : null}
        {report ? (
          <>
            <p className={`vfi-verdict${report.failed ? ' vfi-verdict--bad' : ''}`}>
              <span className="vfi-k">Verdict</span> <b data-vfi="verdict">{report.verdict}</b>
              {report.formatScope ? <span className="vfi-verdict__scope">{report.formatScope}</span> : null}
            </p>
            <p className="vfi-failed">
              <span className="vfi-k">First failed check</span>{' '}
              {report.failed ? <><b data-vfi="failed-check">{report.failed.check}</b>: <span data-vfi="failed-text">{report.failed.text}</span></> : <span data-vfi="failed-check">none</span>}
            </p>
          </>
        ) : null}
      </div>
      {check && report ? (
        <>
          <dl className="vfi-facts">
            {check.edit ? (
              <div>
                <dt>What changed</dt>
                <dd>
                  <p>
                    <code data-vfi="path">{check.edit.path}</code>: the stated decision for <b data-vfi="id">{check.edit.id}</b>
                    {' '}(<span data-vfi="action">{supportTasks.find((task) => task.id === check.edit?.id)?.action}</span>) changed from{' '}
                    <code data-vfi="from">{check.edit.from}</code> to <code data-vfi="to">{check.edit.to}</code>, the oracle's answer. Nothing was re-signed.
                  </p>
                  {change ? <Excerpt text={text} change={change} /> : null}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Digest (SHA-256)</dt>
              <dd>
                <p><span className="vfi-k">Stated in the record</span> <code className="vfi-digest" data-vfi="stated">{report.digest?.stated}</code></p>
                <p><span className="vfi-k">Recomputed in this tab</span> <code className="vfi-digest" data-vfi="recomputed">{report.digest?.recomputed}</code></p>
                <p>The two <b data-vfi="compare">{report.digest?.stated === report.digest?.recomputed ? 'match' : 'differ'}</b>. The digest is the SHA-256 of the record's canonical JSON without <code>evidence_digest</code> and <code>signature</code>.</p>
              </dd>
            </div>
            <div>
              <dt>Clock used</dt>
              <dd data-vfi="clock">
                {/* The later check is run on the signed record itself, so "byte-for-byte" holds by construction; the e2e spec compares the two JSON texts. */}
                {check.stated ? (
                  <p>
                    A stated later time, <b data-vfi="later">{check.stated}</b>: {days(Date.parse(check.stated) - Date.parse(observed))} after the record's <code>observed_at</code> ({observed}) and {days(Date.parse(check.stated) - Date.parse(observed) - windowMs)} after its freshness window ended.
                    {' '}This device's clock read <span data-vfi="device">{check.device}</span> and was not used; the record is byte-for-byte the intact one.
                  </p>
                ) : <p>This device's clock, reading <span data-vfi="device">{check.device}</span>.</p>}
              </dd>
            </div>
            <div>
              <dt>Checks</dt>
              <dd>
                <ul className="vfi-checks">
                  {report.lines.filter((line) => SHOWN_CHECKS.includes(line.label)).map((line, i) => (
                    <li key={i} data-check={line.label} data-tone={line.tone}>
                      <Pill tone={line.tone} />
                      <span><b>{line.label}</b> — {line.text}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt>What this establishes</dt>
              <dd data-vfi="scope"><p>{report.scope}</p></dd>
            </div>
          </dl>
          <details className="vfi-record">
            <summary>The record as checked (JSON)</summary>
            <div className="vfi-scroll" tabIndex={0} role="region" aria-label="The record as checked, JSON (scrollable)">
              <pre data-vfi="json">{text}</pre>
            </div>
          </details>
        </>
      ) : null}
    </section>
  )
}
