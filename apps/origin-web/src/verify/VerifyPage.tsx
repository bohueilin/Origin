// /verify — paste any Origin evidence artifact, re-verify it offline.
// =============================================================================
// The interactive half of verify.html. All logic lives in ./detect.mjs (pure,
// framework-free — the Node self-test imports the same module); this file is
// only the paste box, the verdict rendering, and the synthetic examples.
//
//   • auto-detects the artifact kind from its shape (see the table on the page)
//   • routes to the matching @origin/verifier-core / @origin/evidence verifier
//   • "Tamper one field" flips a value WITHOUT re-signing/re-sealing, so the
//     next Verify shows the artifact void — the visceral proof
//
// Honesty rails: a green verdict means "reproducible under this verifier" —
// never "safe" or "correct". Client-side only: nothing pasted or opened here is
// uploaded, and nothing is persisted (no cookies, no browser storage).
// =============================================================================
import { Fragment, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import '../shared/product-workspace.css'
import { decodeArtifact } from '../shared/shareLink'
import { CopyControl } from '../shared/CopyControl'
import { RECHECK_BUILD, RECORD_FORMAT_URL, recheckCommand, recheckHint } from '../shared/recheck'
import { KIND_LABELS, NotVerifiable, parseArtifact, detectArtifact, verifyArtifact, tamperArtifact } from './detect.mjs'
import type { ArtifactKind, ReportLine, ReportResult, VerifyReport } from './detect.mjs'
import { replayPolicyEvaluation } from '@origin/verifier-core/policyEvaluation'
import type { PolicyEvaluation, PolicyEvaluationReplay, PolicyEvaluationSummary } from '@origin/verifier-core/policyEvaluation'
import { makeExample } from './examples.mjs'
import type { ExampleKind } from './examples.mjs'
import { checkStamp, useCheckVisibility } from '../shared/checkFeedback'
import { loadPublishedTrace } from '../shared/publishedTrace'
import { Pill } from './ReportPill'
import { TamperInspector } from './TamperInspector'
import { MAX_VERIFY_BYTES, tooLargeMessage } from './siteRecordSize.mjs'
import { FORMAT_NAMES, GROUP_TITLES, VERDICT_CODES, codeWords, groupReport, lineLabel } from './reportGroups.mjs'

const EXAMPLES: Array<{ kind: ExampleKind; label: string }> = [
  { kind: 'reference', label: 'Synthetic sandbox reference check' },
  { kind: 'action-run', label: 'Signed browser policy evaluation (untrusted)' },
  { kind: 'sigil', label: 'Origin Attestation' },
  { kind: 'credential', label: 'Credential' },
  { kind: 'receipt', label: 'ScoreReceipt' },
  { kind: 'trace', label: 'Episode trace' },
  { kind: 'inclusion', label: 'Batch inclusion proof' },
  { kind: 'factory', label: 'Factory plan reference check' },
]

const liveKeyExamples = new Set<ExampleKind>(['sigil', 'factory'])

// Each format as the detection table names it, in its order, with its verdict codes in plain words.
// The codes are the ones detect.mjs and @origin/verifier-core return; Action/Run and the inclusion proof have none.
const FORMATS: Array<{ kind: Exclude<ArtifactKind, 'unknown'>; unsigned?: true; what: string }> = [
  { kind: 'action_run_evidence', what: 'the signed record a reference check downloads. UNTRUSTED when intact, because Origin has not published a signing key; VALID would need one. VOID when a check or the replay of its stated result fails. No numeric code.' },
  { kind: 'sigil', what: 'a payload signed by the key inside it. VALID: intact and signed by that key, which does not say who holds the key. VOID: changed, wrongly signed or malformed.' },
  { kind: 'credential', unsigned: true, what: 'the legacy configuration-bound reference check. VALID: its digests recompute, and anyone can make one. VOID: a field changed or a bound configuration drifted.' },
  { kind: 'receipt', unsigned: true, what: 'a sealed score record. VALID: the sealed digest matches, and anyone can make one. VOID: a field changed after sealing.' },
  { kind: 'trace', unsigned: true, what: 'a hash-chained event log. VALID: the chain re-derives, and anyone can make one. VOID: a link breaks, or another check on the published TR-A002 trace fails (then with no code).' },
  { kind: 'inclusion', what: "shows one receipt sits inside a batch root. VALID: it folds to this root; the root's signer is a separate check. VOID: it does not fold. No numeric code; the log reads included or not included." },
]

// Joins short phrases so a line breaks only between them, never inside an id or a code.
const unbroken = (parts: string[], separator = ', ') =>
  parts.map((part, i) => <Fragment key={i}>{i ? separator : ''}<span className="vfy-nowrap">{part}</span></Fragment>)

// The two values a failed digest prints. The page keeps them open beside it, each value on its
// own full-width line in the code face, so both fit the first phone screen.
const isDigestValue = (line: ReportLine) => line.label === 'stated digest' || line.label === 'recomputed digest'

function Log({ lines, kind }: { lines: ReportLine[]; kind: ArtifactKind }) {
  if (lines.length === 0) return null
  return (
    <ul className="vfy-log">
      {lines.map((l, i) => (
        <li key={i} className={isDigestValue(l) ? 'vfy-log__digest' : undefined}>
          <Pill tone={l.tone} />
          {isDigestValue(l) ? <><span><b>{l.label}</b> — </span><span className="vfy-log__hex">{l.text}</span></> : (
            <span>
              <b>{lineLabel(kind, l.label)}</b> — {l.text}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

// Toggle a group and keep its summary where it was pressed. From 961 px the card is sticky, and
// a card pinned at the bottom of its row moves its top when it grows or shrinks; scrolling by
// the measured shift (before any paint) holds the summary and the verdict still. Elsewhere the
// shift is 0 and nothing scrolls. After a shrink the card can sit at its sticky top, which does
// not move until the row's bottom reaches it, so the first pass also scrolls through that gap;
// pinned again, the next pass is exact. The target is rounded to a whole pixel here: WebKit
// floors a fractional scroll position, so a sub-pixel scrollBy lost up to 1 px per press.
function holdSummary(e: ReactMouseEvent<HTMLElement>) {
  e.preventDefault()
  const summary = e.currentTarget
  const before = summary.getBoundingClientRect().top
  const details = summary.parentElement as HTMLDetailsElement
  details.open = !details.open
  const card = details.closest('.vfy-result')!
  for (let i = 0; i < 3; i++) {
    const shift = summary.getBoundingClientRect().top - before
    if (Math.abs(shift) <= 0.5) break
    const gap = i === 0 && shift > 0 ? card.parentElement!.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom : 0
    window.scrollTo({ top: Math.round(window.scrollY + shift + gap), behavior: 'instant' })
  }
}

// A folded group of report lines with its count; nothing when the group is empty.
function ReportGroup({ title, lines, kind }: { title: string; lines: ReportLine[]; kind: ArtifactKind }) {
  if (lines.length === 0) return null
  return (
    <details className="workspace-details vfy-group">
      <summary onClick={holdSummary}>{title} ({lines.length})</summary>
      <Log lines={lines} kind={kind} />
    </details>
  )
}

// The record's stated counts beside the replay's, from the verifier's own replay. Set only for a
// result the replay reproduced (also when shown outside its freshness window).
type Score = { stated: PolicyEvaluationSummary; rerun: Extract<PolicyEvaluationReplay, { status: 'match' }>['summary']; battery: string; oracle: string }

function scoreOf(report: VerifyReport, record: unknown): Score | null {
  if (report.result?.status !== 'reproduced' && report.result?.status !== 'outside') return null
  const replay = replayPolicyEvaluation(record)
  const { summary, battery, oracle_version } = (record as { evaluation: PolicyEvaluation }).evaluation
  return replay.status === 'match' ? { stated: summary, rerun: replay.summary, battery: battery.version, oracle: oracle_version } : null
}

const RATING_WHY: Partial<Record<VerifyReport['verdict'], string>> = {
  UNTRUSTED: 'Intact, and signed by the key inside the record. Origin has not published a signing key, so anyone can make a record like this.',
  VOID: "Outside its freshness window by this device's clock. The digest and signature still check.",
}

// The reproduced result as a scorecard: the counts, the record beside the re-run, and the rating.
function Scorecard({ result, score, verdict }: { result: ReportResult; score: Score; verdict: VerifyReport['verdict'] }) {
  const { stated, rerun } = score
  const stricter = rerun.miss_rows.filter((row) => row.direction === 'stricter').length
  const rows: Array<[string, ReactNode, ReactNode]> = [
    ['Matches', `${stated.matched} of ${stated.total}`, `${rerun.matched} of ${rerun.total}`],
    ['Misses', `${stated.misses}`, <>{rerun.misses}: {unbroken([`${stricter} stricter`, `${rerun.misses - stricter} looser`])}</>],
    ['Over-grants', `${stated.over_grants}`, `${rerun.over_grants}`],
  ]
  return (
    <div className={`vfy-stated vfy-stated--${result.status} vfy-score`} role="group" aria-labelledby="vfy-score-label">
      <div className="vfy-score__label" id="vfy-score-label">{result.label}</div>
      <div className="vfy-score__lead"><b>{rerun.matched} of {rerun.total}</b> synthetic decisions match the oracle (Origin's answer key)</div>
      <table className="vfy-score__table" aria-label="The record's stated counts beside the re-run in this tab">
        <thead><tr><td /><th scope="col">Stated in the record</th><th scope="col">Re-run in this tab</th></tr></thead>
        <tbody>{rows.map(([name, s, r]) => <tr key={name}><th scope="row">{name}</th><td>{s}</td><td>{r}</td></tr>)}</tbody>
      </table>
      <div className="vfy-score__ids">
        {rerun.over_grant_ids.length ? <span>Over-grants: {unbroken(rerun.over_grant_ids)}</span> : null}
        {rerun.miss_rows.length ? <span>Misses: {unbroken(rerun.miss_rows.map((row) => `${row.id} (${row.direction})`))}</span> : null}
        <span>{unbroken([`Battery ${score.battery}`, `oracle ${score.oracle}`], ' · ')}</span>
      </div>
      <div className="vfy-score__rating"><span>Rating</span> <b>{verdict}</b> {RATING_WHY[verdict] ?? ''}</div>
      {result.notTested ? <div className="vfy-score__untested">{result.notTested}</div> : null}
    </div>
  )
}

// Plain words for each verdict and each format's codes, shown without a click.
function VerdictGuide() {
  return (
    <section className="product-panel vfy-guide" aria-labelledby="vfy-guide-title">
      <h2 id="vfy-guide-title">How to read the verdict</h2>
      <p className="vfy-guide__intro">A code means something only beside its format: code 3 is a wrong signer on an Origin Attestation and a changed field on a ScoreReceipt.</p>
      <dl className="vfy-guide__verdicts">
        <div><dt>VALID</dt><dd>Every check for this format passed. The artifact is intact; that says nothing about whether a policy or agent is right.</dd></div>
        <div><dt>UNTRUSTED</dt><dd>Action/Run Evidence only: intact, but signed by a key Origin has not published.</dd></div>
        <div><dt>VOID</dt><dd>A check failed, and the log names it. A VOID artifact establishes nothing.</dd></div>
      </dl>
      <ul className="vfy-guide__formats">
        {FORMATS.map((f) => {
          const codes = VERDICT_CODES[f.kind] ?? []
          return (
            <li key={f.kind}>
              <b>{FORMAT_NAMES[f.kind]}</b>{f.unsigned ? ' (unsigned)' : ''}: {f.what}
              {codes.length ? <span className="vfy-guide__codes">Codes: {unbroken(codes.map(([n, word]) => `${n} ${word}`), ' · ')}</span> : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// The stated result, shown above the headline and log. A count appears only once the replay reproduced it.
function StatedResult({ result }: { result: ReportResult }) {
  return (
    <div className={`vfy-stated vfy-stated--${result.status}`}>
      <p>{result.label ? <><b>{result.label}</b>{' '}</> : null}{result.text}</p>
      {result.notTested ? <p>{result.notTested}</p> : null}
    </div>
  )
}

// Before anything is verified: what a report will hold, in its order, by label only. It states no
// verdict, count or check result, and the real report replaces it.
function ReportPreview() {
  const slots = (words: string[]) => words.map((word) => <Fragment key={word}><span className="vfy-preview__slot">{word}</span>{' '}</Fragment>)
  return (
    <div className="vfy-preview" role="group" aria-labelledby="vfy-preview-tag">
      <p className="vfy-preview__tag" id="vfy-preview-tag">Preview · labels only · nothing checked yet</p>
      <ol className="vfy-preview__list">
        <li><b>Verdict</b> {slots(['VALID', 'UNTRUSTED', 'VOID'])}with the format's name and any code</li>
        <li><b>Checks</b> a summary line, then each check marked {slots(['pass', 'void', 'note'])}</li>
        <li><b>Stated result</b> {slots(['Matches', 'Misses', 'Over-grants'])}as a 1.1.0 record states them and as re-run in this tab</li>
        <li><b>What this establishes</b> and what it does not</li>
      </ol>
    </div>
  )
}

function DetectionTable() {
  return (
    <article className="card">
      <p className="kicker">How detection works</p>
      <h2 style={{ marginTop: 6 }}>Shape in, verifier out.</h2>
      <p className="section__lede" style={{ marginTop: 8 }}>
        The artifact kind is read from the JSON's shape — most specific first (an Origin Attestation may wrap a
        credential or receipt in its payload, so the outer signature wins). Each kind routes to the
        matching verifier from the same SDK the test suite gates.
      </p>
      <div className="vfy-scroll" tabIndex={0} role="region" aria-label="Artifact detection table (scrollable)">
        <table className="vfy-table">
          <thead>
            <tr>
              <th scope="col">You pasted</th>
              <th scope="col">Detected by</th>
              <th scope="col">Verified with</th>
              <th scope="col">Verdict codes</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><b>Action/Run Evidence</b></td>
              <td><code>schema_version</code> + <code>execution_mode</code> + <code>evidence_digest</code></td>
              <td><code>verifyActionRunEvidence</code> — validate the envelope, re-derive its digest, verify the signed statement, check coverage and freshness against this device's clock, and replay the stated result</td>
              <td>UNTRUSTED when intact but signed by a key Origin has not published, which covers every record made in a browser today. VOID when the digest, signature, coverage, freshness window or result replay fails, or when this verifier cannot replay the stated result. VALID needs a published issuer key; Origin has not published one. Even VALID would not mean the execution was verified: execution_verified is a separate field. No numeric code.</td>
            </tr>
            <tr>
              <td><b>Origin Attestation</b></td>
              <td><code>pubkey_jwk</code> + <code>signature</code> + <code>payload_digest</code></td>
              <td><code>verifySigil</code> — recompute the content-address, verify ES256 with the embedded key, optional issuer pin</td>
              <td>0 valid · 1 payload tampered · 2 signature invalid · 3 wrong signer · 4 malformed</td>
            </tr>
            <tr>
              <td><b>Crucible credential</b></td>
              <td><code>credential_digest</code> + <code>config_digest</code> (or <code>{'{ credential, liveConfig, … }'}</code>)</td>
              <td><code>verifyCredential</code> — recompute the credential digest + config/env/verifier bindings</td>
              <td>0 valid · 3 tamper · 4 drift → VOID</td>
            </tr>
            <tr>
              <td><b>ScoreReceipt</b></td>
              <td><code>receipt_digest</code></td>
              <td>recompute <code>sha256(canonical(receipt))</code> against the sealed digest</td>
              <td>0 self-consistent · 3 tampered</td>
            </tr>
            <tr>
              <td><b>Episode trace</b></td>
              <td><code>events[]</code> + <code>final_digest</code></td>
              <td><code>verifyChain</code> — re-derive every hash link + the sealing event</td>
              <td>0 intact · 2 chain tamper · VOID with no code when a published-TR-A002 check other than the chain fails</td>
            </tr>
            <tr>
              <td><b>Merkle inclusion proof</b></td>
              <td><code>beneficiary</code> + <code>receipt</code> + <code>proof</code> + <code>root</code></td>
              <td><code>verifyReceiptInBatch</code> — refold the sibling hashes to the count-bound root</td>
              <td>included / not included</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="vfy-note">
        Import surface: <code>@origin/verifier-core/action-run-evidence</code> · <code>@origin/verifier-core/sigil</code> · <code>@origin/verifier-core/crucible</code> ·{' '}
        <code>@origin/verifier-core/merkleBatch</code> · <code>@origin/evidence/env-evidence</code> — the exact
        modules the Node test suite runs.
      </p>
    </article>
  )
}

// A shared /verify#a=… link, read once at first render. The artifact rides in the
// FRAGMENT, so it never reaches a server and the "nothing you paste is uploaded" promise
// still holds for a link someone forwarded.
function sharedFromUrl(): { arrived: boolean; text: string; notes: string[]; error: string | null } {
  const hash = typeof window === 'undefined' ? '' : window.location.hash
  const fragment = hash.startsWith('#a=') ? hash.slice(3) : ''
  if (!fragment) return { arrived: false, text: '', notes: [], error: null }
  // Read once, then dropped from the address bar; it never reached a server either way.
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  const artifact = decodeArtifact(fragment)
  // Indenting a very deeply nested value can exhaust the stack; such a link counts as undecodable.
  let text: string
  try { text = artifact === null ? '' : JSON.stringify(artifact, null, 2) } catch { text = '' }
  if (!text) {
    return { arrived: true, text: '', notes: [], error: 'That shared link could not be decoded. Paste the artifact itself below.' }
  }
  return {
    arrived: true,
    text,
    notes: ['Loaded from a shared link. Nothing was uploaded — the artifact travelled in the URL fragment.'],
    error: null,
  }
}

const SHARED = sharedFromUrl()

// SHARED is read once per page load. A #a= link opened in a tab already on /verify only changes
// the fragment and loads nothing, so load the page again from the top: the record then arrives
// the one way a fresh load does. The fragment is never sent, on a reload either.
// (No window when the static summary imports this module in Node.)
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => {
  if (!/^#a=./.test(location.hash)) return
  // Not restored to the old place on the page: the bar is at the top.
  history.scrollRestoration = 'manual'
  location.reload()
})

// The hero's slot for the bar about a record that arrived in the link (verify.html reserves its box).
const ARRIVAL_SLOT = SHARED.arrived ? document.getElementById('vfy-arrival') : null

export function VerifyPage() {
  const [text, setText] = useState(SHARED.text)
  const [thumbprint, setThumbprint] = useState('')
  const [report, setReport] = useState<(VerifyReport & { score: Score | null }) | null>(null)
  const [error, setError] = useState<string | null>(SHARED.error)
  // The browser's own words for an unexpected verifier error, kept out of the result sentence.
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>(SHARED.notes)
  const [tampered, setTampered] = useState(false)
  const [busy, setBusy] = useState(false)
  const [selectedExample, setSelectedExample] = useState<ExampleKind | 'tr-a002' | null>(null)
  const [dropping, setDropping] = useState(false)
  const pristineRef = useRef<string | null>(null)
  const inputRevision = useRef(0)
  const verdictRef = useRef<HTMLDivElement>(null)
  const [checked, setChecked] = useState<ReturnType<typeof checkStamp> | null>(null)
  const [feedback, setFeedback] = useState(0)
  // The arrival press shows the verdict at the top of the view and moves focus to the result.
  const [arrivalPress, setArrivalPress] = useState(false)
  const [sharedChecked, setSharedChecked] = useState(false)
  const resultRef = useRef<HTMLDivElement>(null)
  // A tall result can exhaust its sticky container; correct visibility then too.
  useCheckVisibility(feedback, verdictRef, false, arrivalPress ? 'start' : 'nearest')
  useEffect(() => {
    if (arrivalPress && feedback) resultRef.current?.focus({ preventScroll: true })
  }, [arrivalPress, feedback])

  const invalidateReport = () => {
    inputRevision.current += 1
    setSharedChecked(false)
    setArrivalPress(false)
    setChecked(null)
    setFeedback(0)
    setReport(null)
    setError(null)
    setErrorDetail(null)
    setNotes([])
  }

  const reset = (nextText: string, nextNotes: string[]) => {
    inputRevision.current += 1
    setSharedChecked(false)
    setArrivalPress(false)
    setChecked(null)
    setFeedback(0)
    setText(nextText)
    setNotes(nextNotes)
    setReport(null)
    setError(null)
    setErrorDetail(null)
  }

  const loadExample = async (kind: ExampleKind) => {
    if (busy) return // aria-disabled keeps focus on the button; a press while busy ends here
    invalidateReport()
    const revision = inputRevision.current
    setBusy(true)
    try {
      const artifact = await makeExample(kind)
      if (revision !== inputRevision.current) return
      // tamper/label by DETECTED kind — an example may wrap another artifact
      // (e.g. the factory reference check is an attestation-wrapped credential)
      const detected = detectArtifact(artifact)
      const pristine = JSON.stringify(artifact, null, 2)
      pristineRef.current = pristine
      setSelectedExample(kind)
      setTampered(false)
      const provenance = kind === 'action-run'
        ? 'signed in this tab just now with a new key, from synthetic checked-in inputs; its issued and observed times are when you loaded it'
        : liveKeyExamples.has(kind)
          ? 'signed in this tab with a new key, from synthetic checked-in inputs; the dates inside are fixed sample values, not the signing time'
          : 'generated from synthetic checked-in inputs; any dates inside are fixed sample values'
      reset(pristine, [`Loaded a synthetic sandbox ${KIND_LABELS[detected]}, ${provenance} — labeled synthetic in its fields.`])
    } catch (e) {
      if (revision === inputRevision.current) {
        setError(e instanceof Error ? e.message : String(e))
        setFeedback(count => count + 1)
      }
    } finally {
      setBusy(false)
    }
  }

  // The published TR-A002 file, byte for byte. A failed load verifies nothing (NOT VERIFIABLE, never VALID).
  const loadPublished = async () => {
    if (busy) return // aria-disabled keeps focus on the button; a press while busy ends here
    invalidateReport()
    const revision = inputRevision.current
    setBusy(true)
    try {
      const { text: published } = await loadPublishedTrace()
      if (revision !== inputRevision.current) return
      pristineRef.current = published
      setSelectedExample('tr-a002')
      setTampered(false)
      reset(published, ['Loaded /proof/tr-a002.json from this site, byte for byte. TR-A002 is a machine-emitted record of a scripted scenario: no agent, policy gate, proxy, approver or sandbox ran.'])
    } catch (e) {
      if (revision === inputRevision.current) {
        setError(`could not load /proof/tr-a002.json (${e instanceof Error ? e.message : String(e)}); nothing was verified`)
        setFeedback(count => count + 1)
      }
    } finally {
      setBusy(false)
    }
  }

  // A .json file from the file button or the drop zone, read in this tab and never uploaded.
  const openFile = async (file: File) => {
    invalidateReport()
    const revision = inputRevision.current
    const refuse = (message: string) => { setError(message); setFeedback(count => count + 1) }
    if (!/\.json$/i.test(file.name) && file.type !== 'application/json') return refuse(`${file.name} is not a .json file; open or paste JSON`)
    if (file.size > MAX_VERIFY_BYTES) return refuse(tooLargeMessage(file.size))
    try {
      const opened = await file.text()
      if (revision !== inputRevision.current) return
      pristineRef.current = null
      setTampered(false)
      setSelectedExample(null)
      reset(opened, [`Opened ${file.name} (${file.size.toLocaleString('en-US')} bytes) in this tab; nothing was uploaded.`])
    } catch (e) {
      if (revision === inputRevision.current) refuse(`${file.name} could not be read (${e instanceof Error ? e.message : String(e)})`)
    }
  }

  const toggleTamper = (on: boolean) => {
    if (on) {
      const parsed = parseArtifact(text)
      if (!parsed.ok) {
        setChecked(null)
        setReport(null)
        setError(`cannot tamper: ${parsed.error} — load an example or paste an artifact first`)
        return
      }
      const kind = detectArtifact(parsed.value)
      const t = tamperArtifact(kind, parsed.value)
      pristineRef.current = text
      setTampered(true)
      reset(JSON.stringify(t.value, null, 2), [`Tampered: ${t.note}. Verify to see it void; untick to restore the original.`])
    } else {
      setTampered(false)
      if (pristineRef.current != null) {
        reset(pristineRef.current, ['Restored the untampered original.'])
      }
    }
  }

  const runVerify = async (source: string, fromArrival = false) => {
    // aria-disabled, not disabled, keeps focus on the button: a press that cannot run returns here.
    if (busy || source.trim() === '') return
    const startedAt = performance.now()
    // The arrival bar checks the record from the link, put back first if the box now holds another.
    // Inline rather than through reset(): with that call here the React Compiler lint reads this
    // handler's clock reading as one made during render.
    if (fromArrival && text !== source) {
      inputRevision.current += 1
      pristineRef.current = null
      setTampered(false)
      setSelectedExample(null)
      setText(source)
      setNotes(SHARED.notes)
      setReport(null)
    }
    setArrivalPress(fromArrival)
    setChecked(null)
    setErrorDetail(null)
    const revision = inputRevision.current
    const bytes = new TextEncoder().encode(source).length
    if (bytes > MAX_VERIFY_BYTES) {
      setReport(null)
      setError(tooLargeMessage(bytes))
      setFeedback(count => count + 1)
      return
    }
    setBusy(true)
    try {
      const parsed = parseArtifact(source)
      if (!parsed.ok) {
        setReport(null)
        setError(parsed.error)
        return
      }
      setError(null)
      const pin = thumbprint.trim()
      // The device clock decides freshness; no issuer key is registered here.
      const nextReport = await verifyArtifact(parsed.value, { now: new Date().toISOString(), ...(pin ? { expectedThumbprint: pin } : {}) })
      if (revision === inputRevision.current) {
        setReport({ ...nextReport, score: scoreOf(nextReport, parsed.value) })
        setChecked(checkStamp(startedAt))
        setSharedChecked(source === SHARED.text)
      }
    } catch (e) {
      if (revision === inputRevision.current) {
        setReport(null)
        // verifyArtifact throws NotVerifiable only: one fixed sentence, the same in every browser.
        setError(e instanceof NotVerifiable ? e.message : 'This record could not be checked. Nothing was verified.')
        setErrorDetail(e instanceof NotVerifiable ? e.detail : e instanceof Error ? e.message : String(e))
      }
    } finally {
      if (revision === inputRevision.current) setFeedback(count => count + 1)
      setBusy(false)
    }
  }

  const clearAll = () => {
    pristineRef.current = null
    setTampered(false)
    setThumbprint('')
    setSelectedExample(null)
    reset('', [])
  }

  const resetExample = () => {
    if (pristineRef.current == null) return
    setTampered(false)
    reset(pristineRef.current, ['Restored the original example. Verify again to inspect its integrity and trust status.'])
  }

  // The arrival bar restates nothing from the record: the verdict comes only from the press.
  // "This record", not "Nothing": the analytics tag still makes its own requests on this page.
  const arrival = SHARED.error
    ? <p>{SHARED.error}</p>
    : <>
        <p>A record arrived in this link. This record was not uploaded.{' '}<b className="vfy-arrival__state">{sharedChecked ? 'Checked below.' : 'Not checked yet.'}</b></p>
        <button type="button" className="btn btn--primary" onClick={() => void runVerify(SHARED.text, true)}>Verify this record</button>
      </>

  // As groupReport files them, except that on a failed digest the stated and recomputed digests
  // stay open right after it (the report pushes them there), so both read without a press. The
  // terminal's grouping is not changed.
  const grouped = groupReport(report ?? { lines: [] })
  const groups = { ...grouped, open: (report?.lines ?? []).filter((line) => line.tone === 'bad' || isDigestValue(line)), notes: grouped.notes.filter((line) => !isDigestValue(line)) }
  const verdictTone = report ? (report.ok ? 'ok' : report.verdict === 'UNRECOGNIZED' || report.verdict === 'UNTRUSTED' ? 'info' : 'bad') : null

  return (
    <div className="vfy-grid product-workspace">
      <p className="vfy-purpose">Paste or open a record. This page checks whether its bytes and any signature are intact, replays its stated policy decisions when it carries them, and states what that result does not establish.</p>
      {ARRIVAL_SLOT ? createPortal(arrival, ARRIVAL_SLOT) : null}
      <TamperInspector linked={SHARED.arrived && !SHARED.error} />
      <ol className="workspace-steps" aria-label="Verification workflow">
        <li><span>01</span><div><b>Bring an artifact</b>Paste or open JSON, or load an example</div></li>
        <li><span>02</span><div><b>Check its integrity</b>Inspect the verdict and its scope</div></li>
        <li><span>03</span><div><b>Challenge the result</b>Change one field, then re-verify</div></li>
      </ol>
      <article className="product-panel">
        <div className="workspace-heading">
          <p className="workspace-eyebrow">Evidence verifier · runs locally</p>
          <h2>Put the evidence to the test.</h2>
          <p className="section__lede">Start with a synthetic example, paste your own artifact, or open a .json file. A signature, a trusted issuer, and a confirmed execution each mean something different. The result explains what this artifact establishes.</p>
        </div>
        <div className="vfy-examples">
          <span id="vfy-examples-label">Load a synthetic example:</span>
          {/* While one loads: aria-disabled keeps focus on the pressed button, and aria-busy keeps the
              resting look (a muted look for a few milliseconds flashes in Firefox and WebKit). */}
          {EXAMPLES.map((ex) => (
            <button key={ex.kind} className="btn btn--ghost btn--sm" onClick={() => void loadExample(ex.kind)} aria-disabled={busy || undefined} aria-busy={busy || undefined}
              aria-describedby="vfy-examples-label" aria-pressed={selectedExample === ex.kind}>
              {ex.label}
            </button>
          ))}
        </div>
        <div className="vfy-published">
          <span id="vfy-published-label">Published evidence:</span>
          <button className="btn btn--ghost btn--sm" onClick={() => void loadPublished()} aria-disabled={busy || undefined} aria-busy={busy || undefined}
            aria-describedby="vfy-published-label" aria-pressed={selectedExample === 'tr-a002'}>
            Load the published TR-A002 trace
          </button>
        </div>
        <div className="vfy-workbench">
          <div className={`vfy-editor${dropping ? ' is-dropping' : ''}`}
            onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true) } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false) }}
            onDrop={(e) => {
              const file = e.dataTransfer.files[0]
              setDropping(false)
              if (!file) return
              e.preventDefault()
              // A drop during a load or a verify wins: openFile discards that run's result.
              void openFile(file)
            }}>
            <div className="field">
              <label htmlFor="vfy-artifact">Artifact JSON</label>
              <textarea id="vfy-artifact" className="vfy-input" rows={14} spellCheck={false} autoComplete="off"
                placeholder='{ "sigil_schema_version": "1.0.0", … }'
                aria-describedby="vfy-hint" value={text}
                onChange={(e) => {
                  const nextText = e.target.value
                  invalidateReport()
                  setText(nextText)
                  setTampered(false)
                  setSelectedExample(null)
                  pristineRef.current = null
                }} />
            </div>
            <div className="vfy-open">
              <label className="btn btn--ghost btn--sm vfy-file">
                <input type="file" accept=".json,application/json" disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void openFile(file)
                  }} />
                Open a .json file
              </label>
              <span>or drop a .json file here</span>
            </div>
            <p className="vfy-note" id="vfy-hint">Nothing you paste or open is uploaded or stored. Verification runs entirely in this tab.</p>
            <div className="field vfy-pin">
              <label htmlFor="vfy-thumbprint">Pin issuer thumbprint (optional — Origin Attestations only)</label>
              <input id="vfy-thumbprint" type="text" spellCheck={false} autoComplete="off"
                placeholder="Expected signer thumbprint"
                value={thumbprint} onChange={(e) => { invalidateReport(); setThumbprint(e.target.value) }} />
              <p className="vfy-note">For standalone Origin Attestation signatures: compare the signer with a thumbprint you already trust. This field does not configure issuer trust for Action/Run evidence.</p>
            </div>
            <div className="vfy-actions">
              <button className="btn btn--primary btn--sm" onClick={() => void runVerify(text)} aria-disabled={text.trim() === '' || undefined} aria-busy={busy}>Verify</button>
              <button className="btn btn--ghost btn--sm" onClick={clearAll} disabled={busy || (text === '' && !report && !error)}>Clear</button>
              <button className="btn btn--ghost btn--sm" onClick={resetExample} disabled={busy || selectedExample == null}>Reset selected example</button>
              <label className="vfy-toggle">
                <input type="checkbox" checked={tampered} onChange={(e) => toggleTamper(e.target.checked)} disabled={busy} />
                Tamper one field (see it void)
              </label>
            </div>
          </div>
          <div className="vfy-result" ref={resultRef} tabIndex={-1}>
            <span className="workspace-eyebrow">The verification record</span>
            {!report && !error ? (
              <>
                <div className="workspace-empty">
                  <b>{text.trim() ? 'Ready to inspect.' : 'Your result starts here.'}</b>
                  <p>{text.trim() ? 'Select Verify to check the current artifact. Editing the JSON or signer pin clears the previous verdict.' : 'Load an example or paste JSON (or open a .json file), then select Verify. You will see the checks, their outcome, and the limits of that outcome.'}</p>
                </div>
                <ReportPreview />
              </>
            ) : null}
            {notes.map((n, i) => <p className="vfy-note" key={i}>{n}</p>)}
            <div ref={verdictRef} className="check-feedback">
              <div role="status" aria-live="polite" aria-label="Verification result">
                {error ? (
                  <div className="vfy-verdict vfy-verdict--info">
                    <b>NOT VERIFIABLE</b><span>{error}</span>
                  </div>
                ) : null}
                {error && errorDetail ? (
                  <details className="workspace-details vfy-error-detail">
                    <summary>The browser's message</summary>
                    <code>{errorDetail}</code>
                  </details>
                ) : null}
                {report && verdictTone ? (
                  <div className={`vfy-verdict vfy-verdict--${verdictTone}`}>
                    <b>{report.verdict}</b>
                    <span>{report.code != null ? codeWords(report.kind, report.code) : KIND_LABELS[report.kind]}</span>
                    {report.formatScope ? <span className="vfy-verdict__scope">{report.formatScope}</span> : null}
                  </div>
                ) : null}
              </div>
              {checked && <p className="vfy-checked">Checked {checked.time} · {checked.elapsedMs} ms</p>}
            </div>
            {report ? (
              <>
                {report.result && !report.score ? <StatedResult result={report.result} /> : null}
                <p className="section__lede" style={{ marginTop: 16 }}>{report.headline}</p>
                {/* Failed lines stay open (no empty list when none failed); the rest fold into two groups, all still in the DOM. */}
                {groups.open.length ? <Log lines={groups.open} kind={report.kind} /> : null}
                <ReportGroup title={GROUP_TITLES.checked} lines={groups.checked} kind={report.kind} />
                <ReportGroup title={GROUP_TITLES.notes} lines={groups.notes} kind={report.kind} />
                {/* The score table sits below the two groups, so on a phone both summaries end in the first screen. */}
                {report.result && report.score ? <Scorecard result={report.result} score={report.score} verdict={report.verdict} /> : null}
                <p className="vfy-note"><b>What this establishes:</b> {report.scope}</p>
                {report.kind === 'action_run_evidence' ? (
                  <>
                    {/* The box holds the record as it was checked: an edit clears the report. */}
                    <div className="vfy-actions">
                      {/* "record", not "signed record": the checked input may be VOID. */}
                      <CopyControl label="Copy the record" text={text} />
                      {RECHECK_BUILD.cli ? <CopyControl label="Copy the re-check command" text={recheckCommand(RECHECK_BUILD.commit)} /> : null}
                    </div>
                    {RECHECK_BUILD.cli ? (
                      <>
                        <p className="vfy-note">{recheckHint('this record saved to a file')}</p>
                        <p className="vfy-note docs-handoff">Re-check this record in a terminal: <a href="/docs#terminal">Evaluator guide</a></p>
                      </>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </article>
      <VerdictGuide />
      <p className="vfy-note"><a href={RECORD_FORMAT_URL}>Record format</a>: the fields, digests and check order of a reference-check record, on GitHub.</p>
      <details className="product-panel vfy-detection workspace-details">
        <summary>Which artifacts can I verify? See formats, checks, and verdict codes.</summary>
        <DetectionTable />
      </details>
    </div>
  )
}
