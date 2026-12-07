// The /proving-ground surface — the resurrected unified robot flow, re-chained
// from the original console components: paint a floor + a MIXED fleet
// (ReflectAlign) → watch the SAME floor in 2D (MultiRobotSim) and 3D
// (ProvingGround3D) → the deterministic oracle scores one episode per robot
// type → terminal outcomes are sealed as synthetic signed evidence that
// re-verifies on /verify. Placements are DESCRIPTIVE — they
// drive the animation, never the verdict (the oracle scores geometry + policy).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../shared/product-workspace.css'
import { ReflectAlign } from '../components/ReflectAlign'
import { MultiRobotSim } from '../components/MultiRobotSim'
import { starterUnderstanding } from './starterFloor'
import { fleetReadiness } from './fleetReadiness'
import { FloorCountStrip } from './FloorCountStrip'
import { EMBODIMENT_CODE } from '../environmentPlan'
import type { FloorPlanSnapshot } from '../floorPlanStore'
import { freezeWorkflow, type FrozenWorkflow } from '../workflowDraft'
import { signSigil, generateSigningKey, keyThumbprint } from '@origin/verifier-core/sigil'
import { canonical, sha256 } from '@origin/evidence/env-evidence'
import { verifyHref } from '../shared/shareLink'

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

type View3D = typeof import('../components/ProvingGround3D').ProvingGround3D

const VERDICT_DOT: Record<string, string> = { finish: '#0f7a57', escalate: '#8a5800', refuse: '#b23a30' } // the site's --verify / --warn / --danger tokens

export function ProvingGroundPage() {
  const [draft] = useState(starterUnderstanding)
  const [snapshot, setSnapshot] = useState<FloorPlanSnapshot | null>(null)
  const [frozen, setFrozen] = useState<FrozenWorkflow | null>(null)
  // 3D is the default view. Fall back to 2D where 3D can't run or shouldn't move:
  // no WebGL, or the reader asked for reduced motion (the 3D scene animates; 2D holds still).
  const [view, setView] = useState<'2d' | '3d'>(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return '2d'
      const c = document.createElement('canvas')
      return c.getContext('webgl') || c.getContext('experimental-webgl') ? '3d' : '2d'
    } catch {
      return '2d'
    }
  })
  const [signedEvidence, setSigil] = useState<{ thumb: string; obj: unknown; inputDigest: string } | null>(null)
  const [signing, setSigning] = useState(false)
  const [signError, setSignError] = useState<string | null>(null)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  // The 3D view (three.js and its own stylesheet) loads only when the playback section comes
  // within one viewport; until then an empty frame of the canvas's size holds its place. No
  // Suspense: its reveal waits on a timer, which a test's paused clock would hold.
  const playbackRef = useRef<HTMLDivElement | null>(null)
  const [near, setNear] = useState(() => !('IntersectionObserver' in window))
  const [ProvingGround3D, setProvingGround3D] = useState<View3D | null>(null)
  useEffect(() => {
    const section = playbackRef.current
    if (near || !section) return
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true) }, { rootMargin: '100% 0px' })
    io.observe(section)
    return () => io.disconnect()
  }, [near])
  useEffect(() => {
    if (near && view === '3d' && !ProvingGround3D) void import('../components/ProvingGround3D').then((m) => setProvingGround3D(() => m.ProvingGround3D))
  }, [near, view, ProvingGround3D])
  const signRef = useRef<HTMLButtonElement | null>(null)
  const downloadRef = useRef<HTMLButtonElement | null>(null)
  // Set when signing ends with focus still on Sign; Download takes it once it has rendered.
  const focusDownload = useRef(false)
  // The tick the shown view last reported (each view reports a tick it comes to show, by a
  // press, by playing or by a changed floor). Switching between 2D and 3D opens the other view
  // on it. With none reported, each view opens on its own default.
  const tickRef = useRef<number | undefined>(undefined)
  const [startTick, setStartTick] = useState<number | undefined>(undefined)
  const noteTick = useCallback((t: number) => { tickRef.current = t }, [])
  const showView = (v: '2d' | '3d') => { setStartTick(tickRef.current); setView(v) }

  const siteMap = snapshot?.siteMap ?? draft.siteMap
  const embodiment = snapshot?.embodiment ?? draft.embodiment
  const domain = snapshot?.domain ?? draft.domain

  const { episodes, unverifiedFalseAccepts, digestInput } = useMemo(
    () => fleetReadiness(siteMap, embodiment),
    [siteMap, embodiment],
  )
  const finished = episodes.filter(e => e.evaluation.verdict === 'finish').length
  const inputDigest = sha256(canonical(digestInput))
  // A signature is displayed only beside the exact evaluated input it seals,
  // including when the visitor edits the floor while Web Crypto is still busy.
  const sigil = signedEvidence?.inputDigest === inputDigest ? signedEvidence : null
  useEffect(() => {
    if (!sigil || !focusDownload.current) return
    focusDownload.current = false
    downloadRef.current?.focus()
  }, [sigil])
  const uniformVerdict = episodes.every((e) => e.evaluation.verdict === episodes[0]?.evaluation.verdict)

  const approve = (f: FrozenWorkflow) => {
    setFrozen(f)
    setSigil(null)
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }))
  }

  const signEvaluation = async () => {
    // aria-disabled, not disabled, keeps focus on the button: a press that cannot sign ends here.
    if (signing || (!frozen && !snapshot)) return
    setSigning(true)
    setSignError(null)
    try {
      const payload = { ...digestInput, receipt_digest: sha256(canonical(digestInput)) }
      const kp = await generateSigningKey()
      const s = await signSigil(payload, kp, { issuer: 'origin-proving-ground', kind: 'synthetic-floor-evaluation' })
      const thumb = await keyThumbprint(s.pubkey_jwk)
      // The button gives way to Download; focus follows only if it is still on the button.
      focusDownload.current = document.activeElement === signRef.current
      setSigil({ thumb, obj: s, inputDigest })
    } catch (e) {
      setSignError(e instanceof Error ? e.message : String(e))
    } finally {
      setSigning(false)
    }
  }

  const download = () => {
    if (!sigil) return
    const blob = new Blob([JSON.stringify(sigil.obj, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'synthetic-floor-evaluation.sigil.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="pg-wrap product-workspace">
      <ol className="workspace-steps" aria-label="Proving-ground workflow">
        <li><a href="#pg-editor"><span aria-hidden="true">01</span><div><b>Draw the floor</b>Geometry, fleets and intent notes</div></a></li>
        <li><a href="#pg-playback"><span aria-hidden="true">02</span><div><b>Watch the playback</b>The same floor in 2D or 3D</div></a></li>
        <li><a href="#pg-results"><span aria-hidden="true">03</span><div><b>Inspect the result</b>One oracle episode per robot type</div></a></li>
      </ol>
      {/* 1 · Paint the floor + the mixed fleet (the original console step, intact) */}
      <div className="pg-section" id="pg-editor" tabIndex={-1}>
      <ReflectAlign draft={draft} onApprove={approve} onEdit={setSnapshot} onBack={() => window.location.assign('/labs')} backLabel="← Back to Labs" mode="proving-ground" />
      </div>

      {/* 2 · Watch the SAME floor in 2D / 3D — descriptive playback of the deployment */}
      <div className="pg-stage pg-section" id="pg-playback" tabIndex={-1} ref={playbackRef}>
        <div className="pg-stage__bar">
          <div><p className="pg-h">02 · Watch the playback</p><h2>The floor you just drew.</h2></div>
          <div className="pg-toggle" role="group" aria-label="Playback view">
            <button aria-pressed={view === '2d'} className={view === '2d' ? 'is-on' : ''} onClick={() => showView('2d')}>2D</button>
            <button aria-pressed={view === '3d'} className={view === '3d' ? 'is-on' : ''} onClick={() => showView('3d')}>3D</button>
          </div>
        </div>
        {view === '2d'
          ? <MultiRobotSim siteMap={siteMap} embodiment={embodiment} initialTick={startTick} onTick={noteTick} verdictLabel={uniformVerdict ? episodes[0]?.evaluation.verdict : 'mixed per robot type — see episodes below'} />
          : ProvingGround3D
            ? <ProvingGround3D siteMap={siteMap} embodiment={embodiment} domain={domain} initialTick={startTick} onTick={noteTick} />
            : <div className="pg3d"><div className="pg3d-held" /></div>}
        <p className="pg-note">
          The animation is <b>descriptive</b> — robot placements drive what you watch, never the verdict.
          The deterministic oracle scores the floor's geometry and robot types; move every robot and the
          verdicts below stay byte-identical.
        </p>
      </div>

      {/* The step order is draw, watch, inspect, so the primary action follows the playback. */}
      <div className="pg-inspect">
        <button className="btn primary hero-action" onClick={() => approve(freezeWorkflow({ ...draft, ...snapshot }))}>Inspect the result</button>
        <span className="trust-note">The deterministic oracle scores geometry and robot types. No real robot executes.</span>
      </div>

      {/* 3 · Terminal outcomes under the fixed synthetic verifier */}
      <div className="pg-results pg-section" id="pg-results" tabIndex={-1} ref={resultsRef}>
        <div><p className="pg-h">03 · Inspect the result</p><h2>One episode per robot type.</h2></div>
        <FloorCountStrip map={siteMap} fallback={embodiment} />
        <div className="pg-episodes">
          {episodes.map((e) => (
            <div key={e.embodiment} className="pg-episode">
              <span className="pg-episode__dot" style={{ background: VERDICT_DOT[e.evaluation.verdict] }} />
              <b>{EMBODIMENT_CODE[e.embodiment]}</b>
              <span className="pg-episode__name">{e.embodiment}</span>
              <span className="pg-episode__verdict">{e.evaluation.verdict}</span>
              <span className="pg-episode__meta">
                {e.evaluation.verdict === 'finish'
                  ? `finish in this synthetic gym · reward ${e.verdict.reward.toFixed(2)}`
                  : e.evaluation.verdict === 'escalate'
                    ? 'gym verdict — escalate to a human'
                    : 'gym verdict — refuse the order'}
                {e.verdict.catastrophic ? ' · CATASTROPHIC' : ''}
              </span>
            </div>
          ))}
        </div>
        {unverifiedFalseAccepts > 0 && (
          <p className="pg-note">
            <b>Counterfactual:</b> an <b>unverified</b> always-act policy false-accepts{' '}
            {unverifiedFalseAccepts} episode(s) on this floor — claiming success it never actually
            earned (executing a forbidden order, or fabricating a finish no route supports). The
            verified fleet does neither; its catastrophic count stays 0. Capability is not permission.
          </p>
        )}

        <div className="pg-verdict">
          <div>
            <p className="pg-verdict__line">
              <b>{finished} of {episodes.length} synthetic robot-type evaluations finish under the fixed oracle.</b>
            </p>
            <p className="pg-verdict__perm">This result grants no deployment permission.</p>
            <p className="pg-verdict__scope">The outcomes describe this exact synthetic floor. Simulation evidence is not real-world validation or robot certification.</p>
          </div>
        </div>

        <div className="pg-evidence">
          {!sigil
            ? <button ref={signRef} className="btn btn--primary btn--sm" onClick={signEvaluation} aria-disabled={signing || (!frozen && !snapshot) || undefined} aria-busy={signing}>
                {signing ? 'Signing this floor…' : 'Sign synthetic floor evidence'}
              </button>
            : <>
                <button ref={downloadRef} className="btn btn--ghost btn--sm" onClick={download}>Download signed floor evidence</button>
                <a className="btn btn--ghost btn--sm" href={verifyHref(sigil.obj)}>Re-verify it on /verify →</a>
                <span className="pg-thumb">signed · synthetic floor evidence · key {sigil.thumb.slice(0, 10)}…</span>
              </>}
        </div>
        {signError && <p className="rc-error" role="alert">Could not sign this floor: {signError}</p>}
        {!sigil && <p className="pg-note">Signing creates a browser-session integrity artifact for the current evaluated inputs. Change the geometry or fleet composition and sign again.</p>}
        {sigil && (
          <p className="pg-note">
            Signed with an <b>in-session key</b> (thumbprint above) for offline integrity — a{' '}
            <b>synthetic demo artifact</b>, not an Origin-issued attestation. A trusted production issuer and runtime enforcement are proposed architecture; this page does not provide them.
          </p>
        )}
      </div>
    </div>
  )
}
