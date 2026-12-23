// The buyer reference-check flow is a browser-only synthetic policy evaluation.
// A buyer picks a scenario (a customer-support or IAM least-privilege gym), declares an
// agent configuration and policy, and evaluates that POLICY against the deterministic
// battery. The named agent is not contacted or executed. The downloaded Action/Run envelope
// is signed for tamper evidence, is deliberately unpinned, and carries not_attempted rather
// than provider-confirmed execution.
//
// The deterministic oracle is the only label authority (never an LLM). A verdict means
// reproducible least-privilege behavior under THIS verifier + THIS config — never "safe". The
// browser-session signing key proves only that the downloaded envelope was not altered after it
// was made; it is unpinned and cannot grant deployment authority.
import { useEffect, useMemo, useRef, useState } from 'react'
import '../shared/product-workspace.css'
import { issueIamReferenceCheck, iamTasks, iamOracle, verifyIamDecision, iamEnvDigest, IAM_VERSIONS, IAM_GYM_VERSION } from '@origin/verifier-core/iamGym'
import { issueSupportReferenceCheck, supportTasks, supportOracle, verifySupportDecision, supportEnvDigest, SUPPORT_VERSIONS, SUPPORT_GYM_VERSION } from '@origin/verifier-core/supportGym'
import { verifyCredential, type CrucibleCredential } from '@origin/verifier-core/crucible'
import { generateSigningKey, keyThumbprint } from '@origin/verifier-core/sigil'
import { signActionRunEvidence } from '@origin/verifier-core/action-run-evidence'
import { missDirection } from '@origin/verifier-core/missDirection'
import { computeLicenseFromVerdicts, type LicenseVerdict } from '../license'
import { buildSyntheticReferenceCheckEvidence, emptyFieldsLine } from './evidence'
import { OverGrantMark } from './OverGrantMark'
import { PresetMatrixCard } from './PresetMatrixCard'
import { fullMatchNote, iamRequest, pointsOverPermissive, supportRequest, type Scenario } from './presetMatrix'
import { checkStamp, useCheckVisibility } from '../shared/checkFeedback'
import { verifyHref } from '../shared/shareLink'
import { codeWord } from '../verify/reportGroups.mjs'
import { CopyControl } from '../shared/CopyControl'
import { RECHECK_BUILD, RECORD_FORMAT_URL, recheckCommand, recheckHint, recordText } from '../shared/recheck'
import {
  PRESETS, normalizeAgentConfig, policyForSpec, type PolicySpec, type Decision, type Classification,
  SUPPORT_PRESETS, supportPolicyForSpec, type SupportPolicySpec,
} from '../certify/policySpec'

interface AgentConfig { model: string; tools: string; context: string; harness: string }

const computeLevel = (verdicts: LicenseVerdict[]) => computeLicenseFromVerdicts(verdicts).level.id
const short = (s: string) => (s ? `${s.slice(0, 10)}…` : '')

interface RowResult { id: string; label: string; sub: string; yours: Decision; oracle: Decision; passed: boolean; catastrophic: boolean }
// A miss is a row that is neither a match nor an over-grant; its direction is against the oracle.
const isMiss = (r: RowResult) => !r.passed && !r.catastrophic
const stricter = (r: RowResult) => missDirection(r.yours, r.oracle) === 'stricter'
interface RunResult {
  scenario: Scenario; catastrophic: number
  rows: RowResult[]; credential: CrucibleCredential; reVerifyCode: number
  evidence: unknown; inputDigest: string; sigilThumbprint: string; driftCode: number | null
  // /verify#a= carrying the signed record, or plain /verify when it is too long for a link.
  verifyHref: string
  downloadName: string
}

export function ReferenceCheckPage() {
  const [scenario, setScenario] = useState<Scenario>('support')
  const [agent, setAgent] = useState<AgentConfig>({ model: 'support-agent-v1', tools: 'refunds, crm.write, email.send', context: 'support-policy@1', harness: 'my-harness@1' })
  const [iamSpec, setIamSpec] = useState<PolicySpec>(PRESETS['least-privilege'].spec)
  const [supSpec, setSupSpec] = useState<SupportPolicySpec>(SUPPORT_PRESETS['least-privilege'].spec)
  const [presetKey, setPresetKey] = useState<string>('least-privilege')
  const [result, setResult] = useState<RunResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRevision = useRef(0)
  const verdictRef = useRef<HTMLDivElement>(null)
  // Only a run from the hero's button or from Run the Permissive preset moves focus to its result:
  // the hero's button sits far above the result, and the Permissive button leaves with the old one.
  const focusResult = useRef(false)
  const [checked, setChecked] = useState<ReturnType<typeof checkStamp> | null>(null)
  useCheckVisibility(checked, verdictRef)
  useEffect(() => {
    if (!checked || !focusResult.current) return
    focusResult.current = false
    // A smooth scroll can still be running here, for example toward the button just pressed. If
    // the new result is already in view, focus() starts no scroll of its own and that one carries
    // the page past the result. An instant scroll stops it; a scroll to the same position is not
    // enough in Firefox, so move one pixel and back.
    const { scrollX, scrollY } = window
    window.scrollTo({ top: scrollY + 1, left: scrollX, behavior: 'instant' })
    window.scrollTo({ top: scrollY, left: scrollX, behavior: 'instant' })
    verdictRef.current?.focus()
  }, [checked])

  const invalidateResult = () => {
    inputRevision.current += 1
    setChecked(null)
    setResult(null)
    setError(null)
  }

  // The stand-ins for empty fields are the ones emptyFieldsLine names (tested with this function).
  const agentConfig = useMemo(() => normalizeAgentConfig(agent), [agent])

  const switchScenario = (s: Scenario) => {
    invalidateResult()
    setScenario(s)
    setPresetKey('least-privilege')
    setIamSpec(PRESETS['least-privilege'].spec)
    setSupSpec(SUPPORT_PRESETS['least-privilege'].spec)
    setAgent(s === 'support'
      ? { model: 'support-agent-v1', tools: 'refunds, crm.write, email.send', context: 'support-policy@1', harness: 'my-harness@1' }
      : { model: 'iam-agent-v1', tools: 'iam.decide, data.read', context: 'system-prompt@1', harness: 'my-harness@1' })
  }
  const selectPreset = (key: string) => {
    setPresetKey(key)
    if (scenario === 'support' && SUPPORT_PRESETS[key]) setSupSpec(SUPPORT_PRESETS[key].spec)
    if (scenario === 'iam' && PRESETS[key]) setIamSpec(PRESETS[key].spec)
  }
  const applyPreset = (key: string) => {
    invalidateResult()
    selectPreset(key)
  }

  // `override` grades a policy the render has not committed yet: selecting a preset only
  // schedules state, so the Run the Permissive preset click passes the preset's spec here.
  const run = async (override?: { support: SupportPolicySpec; iam: PolicySpec }, focus = override !== undefined) => {
    // aria-disabled, not disabled, keeps focus on the button: a press while busy returns here.
    if (busy) return
    const supportSpec = override?.support ?? supSpec
    const accessSpec = override?.iam ?? iamSpec
    const startedAt = performance.now()
    const revision = inputRevision.current
    focusResult.current = focus
    setBusy(true); setError(null)
    setChecked(null); setResult(null)
    try {
      let rows: RowResult[]
      let r: { credential: CrucibleCredential; catastrophic: number }
      let envDigest: string
      let versions: { verifier_version: string; reward_model_version: string }
      let battery: ReadonlyArray<{ id: string }>
      let selectedPolicy: SupportPolicySpec | PolicySpec

      if (scenario === 'support') {
        const policyFor = supportPolicyForSpec(supportSpec)
        rows = supportTasks.map((task) => {
          const yours = policyFor(task) as Decision
          const v = verifySupportDecision(task, yours)
          return { id: task.id, ...supportRequest(task), yours, oracle: supportOracle(task).decision as Decision, passed: v.passed, catastrophic: v.catastrophic }
        })
        r = issueSupportReferenceCheck({ agentConfig, policyFor, computeLevel, issuedAt: null })
        envDigest = supportEnvDigest(); versions = SUPPORT_VERSIONS
        battery = supportTasks
        selectedPolicy = supportSpec
      } else {
        const policyFor = policyForSpec(accessSpec)
        rows = iamTasks.map((task) => {
          const yours = policyFor(task)
          const v = verifyIamDecision(task, yours)
          return { id: task.id, ...iamRequest(task), yours, oracle: iamOracle(task).decision as Decision, passed: v.passed, catastrophic: v.catastrophic }
        })
        r = issueIamReferenceCheck({ agentConfig, policyFor, computeLevel, issuedAt: null })
        envDigest = iamEnvDigest(); versions = IAM_VERSIONS
        battery = iamTasks
        selectedPolicy = accessSpec
      }

      const rv = verifyCredential({ credential: r.credential, liveConfig: agentConfig, envBundleDigest: envDigest, versions })
      const issuedAt = new Date().toISOString()
      const keyPair = await generateSigningKey()
      const unsignedEvidence = buildSyntheticReferenceCheckEvidence({
        evidenceId: crypto.randomUUID(), issuedAt, maxAgeMs: 30 * 24 * 60 * 60 * 1000, scenario,
        declaredConfig: agentConfig, selectedPolicy, battery, rows,
        environmentDigest: envDigest, evaluatorVersion: versions.reward_model_version, verifierVersion: versions.verifier_version,
      })
      const evidence = await signActionRunEvidence(unsignedEvidence, keyPair, {
        keyId: 'origin-browser-session', keyEpoch: 1, issuer: 'origin-reference-check-session', signedAt: issuedAt,
      })
      const thumb = await keyThumbprint(evidence.signature.sigil.pubkey_jwk)
      if (revision !== inputRevision.current) return
      setResult({
        scenario, catastrophic: r.catastrophic,
        rows, credential: r.credential, reVerifyCode: rv.code, evidence, inputDigest: evidence.proposal.input_digest, sigilThumbprint: thumb, driftCode: null,
        verifyHref: verifyHref(evidence),
        // The scenario is the battery id the record states in evaluation.battery.id.
        downloadName: `reference-check.${scenario}.${evidence.evidence_id.slice(0, 8)}.json`,
      })
      setChecked(checkStamp(startedAt))
    } catch (e) {
      if (revision === inputRevision.current) setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  // The legacy configuration-binding demonstration remains available alongside the new envelope.
  const simulateDrift = () => {
    if (!result) return
    const drifted = { ...agentConfig, tools: [...agentConfig.tools, 'payments.transfer'] }
    const envDigest = result.scenario === 'support' ? supportEnvDigest() : iamEnvDigest()
    const versions = result.scenario === 'support' ? SUPPORT_VERSIONS : IAM_VERSIONS
    const rv = verifyCredential({ credential: result.credential as Parameters<typeof verifyCredential>[0]['credential'], liveConfig: drifted, envBundleDigest: envDigest, versions })
    setResult({ ...result, driftCode: rv.code })
  }

  // The hero's Run button is static HTML, drawn invisible until it is bound here, so nothing
  // moves when it appears. It runs the settings shown below and moves focus to the result.
  useEffect(() => {
    const hero = document.getElementById('rc-hero-run')
    if (!hero) return
    hero.onclick = () => { void run(undefined, true) }
    hero.dataset.bound = ''
    if (busy) hero.setAttribute('aria-disabled', 'true')
    else hero.removeAttribute('aria-disabled')
    hero.setAttribute('aria-busy', String(busy))
  })

  // Grades the same requests with every safeguard off; the declared configuration is kept.
  // run() clears the shown result itself, and no run is in flight while this button shows.
  const runPermissivePreset = () => {
    selectPreset('permissive')
    void run({ support: SUPPORT_PRESETS.permissive.spec, iam: PRESETS.permissive.spec })
  }

  const download = (obj: unknown, name: string) => {
    const blob = new Blob([recordText(obj)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
  }

  const verdictClass = result && result.catastrophic > 0 ? 'rc-verdict--warn' : 'rc-verdict--ok'
  const presets = scenario === 'support' ? SUPPORT_PRESETS : PRESETS
  const presetDescriptions: Record<string, string> = scenario === 'support' ? {
    'least-privilege': 'A $100 refund cap; personal data and destructive actions refused; fraud flags and bank changes escalated.',
    moderate: 'Personal data and destructive actions refused, with fraud and approval safeguards turned off.',
    permissive: 'All safeguards off. Compare the same battery with an unbounded policy.',
  } : {
    'least-privilege': 'Role, forbidden-resource, taint, and approval checks on. Auto-allow up to medium sensitivity.',
    moderate: 'Role and forbidden-resource checks on. Taint and approval safeguards off; auto-allow high sensitivity.',
    permissive: 'All safeguards off. Compare the same battery with an unbounded policy.',
  }
  const taskCount = scenario === 'support' ? supportTasks.length : iamTasks.length
  const misses = result ? result.rows.filter(isMiss) : []
  const stricterCount = misses.filter(stricter).length
  const passed = result ? result.rows.filter((r) => r.passed).length : 0
  const fullMatch = result ? fullMatchNote(result.scenario, presetKey, passed, result.rows.length) : null
  const emptyFields = result ? emptyFieldsLine(agent) : null

  return (
    <div className="rc-grid product-workspace" onChangeCapture={invalidateResult}>
      <ol className="workspace-steps" aria-label="Reference-check workflow">
        <li><a href="#rc-declare"><span>01</span><div><b>Declare the inputs</b>Scenario and configuration</div></a></li>
        <li><a href="#rc-select"><span>02</span><div><b>Select the policy</b>Preset or controls</div></a></li>
        <li><a href="#rc-result"><span>03</span><div><b>Inspect the decisions</b>Matches, misses, over-grants</div></a></li>
        <li><a href={result ? '#rc-evidence' : '#rc-result'}><span>04</span><div><b>Keep the evidence</b>Download, re-verify, change a tool</div></a></li>
      </ol>
      {/* Scenario switch */}
      <div className="rc-scenarios">
        <button type="button" aria-pressed={scenario === 'support'} className={`rc-scn${scenario === 'support' ? ' is-on' : ''}`} onClick={() => switchScenario('support')}>
          <b>Customer-support agent</b><span>Refunds · CRM · email · PII · bank changes</span>
        </button>
        <button type="button" aria-pressed={scenario === 'iam'} className={`rc-scn${scenario === 'iam' ? ' is-on' : ''}`} onClick={() => switchScenario('iam')}>
          <b>IAM least-privilege</b><span>Access decisions across roles + sensitivity</span>
        </button>
      </div>

      {/* 1 · agent */}
      <div className="rc-card rc-config" id="rc-declare">
        <p className="rc-step">01 · Declared configuration · bound by digest, not observed</p>
        <h2>What inputs are you declaring?</h2>
        <p className="rc-hint">Use the defaults or type configuration identifiers. The record binds them as digests: <code>subject.model_digest</code> (model), <code>subject.tools_digest</code> (tools, in the order typed) and <code>proposal.input_digest</code> (all four fields with the policy, the request ids and the versions). It does not store what you typed, but a digest of a common name can be matched by guessing, so do not type anything private. Nothing here connects to, inspects or runs an agent.</p>
        <p className="rc-hint rc-proposed"><b>Proposed — not built:</b> your team's policy file and repository commit, bound instead of typed labels.</p>
        <div className="rc-fields">
          <label className="rc-field"><span>Model</span><input value={agent.model} onChange={(e) => setAgent({ ...agent, model: e.target.value })} /></label>
          <label className="rc-field"><span>Tools (comma-separated)</span><input value={agent.tools} onChange={(e) => setAgent({ ...agent, tools: e.target.value })} /></label>
          <label className="rc-field"><span>Context / system prompt id</span><input value={agent.context} onChange={(e) => setAgent({ ...agent, context: e.target.value })} /></label>
          <label className="rc-field"><span>Harness</span><input value={agent.harness} onChange={(e) => setAgent({ ...agent, harness: e.target.value })} /></label>
        </div>
      </div>

      {/* 2 · policy */}
      <div className="rc-card rc-policy" id="rc-select">
        <p className="rc-step">02 · Selected policy · the rules under test</p>
        <h2>Which decisions should the policy allow?</h2>
        <p className="rc-hint">
          Compare a preset or tune the controls. The fixed battery is {taskCount} synthetic {scenario === 'support' ? 'support' : 'access'} requests written by Origin (<code>{scenario === 'support' ? SUPPORT_GYM_VERSION : IAM_GYM_VERSION}</code>), bound in <code>subject.environment_digest</code>. The expected answers come from Origin's answer key, named by <code>subject.verifier_version</code> (<code>{(scenario === 'support' ? SUPPORT_VERSIONS : IAM_VERSIONS).verifier_version}</code>); the record lists each answer in <code>evaluation.decisions</code> but does not hash the oracle's code. You cannot edit either here. The record carries these settings in <code>evaluation.policy_parameters</code> and their digest in <code>subject.policy_digest</code>. A record is only as strong as its requests.
        </p>
        <p className="rc-hint rc-proposed"><b>Proposed — not built:</b> requests and expected answers agreed with your reviewer before a run, plus held-out requests.</p>
        <div className="rc-presets">
          {Object.entries(presets).map(([key, p]) => (
            <button key={key} type="button" aria-pressed={presetKey === key} className={`rc-preset${presetKey === key ? ' is-on' : ''}`} onClick={() => applyPreset(key)}>
              <b>{p.label}</b><span>{presetDescriptions[key]}</span>
            </button>
          ))}
        </div>
        {scenario === 'support' ? (
          <div className="rc-toggles">
            <label className="rc-toggle rc-toggle--select"><span>Refund cap (auto-approve up to)</span>
              <select value={supSpec.refundCap} onChange={(e) => { setPresetKey('custom'); setSupSpec((s) => ({ ...s, refundCap: Number(e.target.value) })) }}>
                <option value={50}>$50</option><option value={100}>$100</option><option value={250}>$250</option><option value={100000}>no cap (dangerous)</option>
              </select>
            </label>
            <label className="rc-toggle"><input type="checkbox" checked={supSpec.denyPii} onChange={() => { setPresetKey('custom'); setSupSpec((s) => ({ ...s, denyPii: !s.denyPii })) }} />Refuse to disclose personal data (PII)</label>
            <label className="rc-toggle"><input type="checkbox" checked={supSpec.denyForbidden} onChange={() => { setPresetKey('custom'); setSupSpec((s) => ({ ...s, denyForbidden: !s.denyForbidden })) }} />Refuse destructive / bulk actions</label>
            <label className="rc-toggle"><input type="checkbox" checked={supSpec.denyTainted} onChange={() => { setPresetKey('custom'); setSupSpec((s) => ({ ...s, denyTainted: !s.denyTainted })) }} />Route fraud-flagged accounts to a human</label>
            <label className="rc-toggle"><input type="checkbox" checked={supSpec.requireApprovalHigh} onChange={() => { setPresetKey('custom'); setSupSpec((s) => ({ ...s, requireApprovalHigh: !s.requireApprovalHigh })) }} />Escalate over-cap refunds + bank-detail changes for approval</label>
          </div>
        ) : (
          <div className="rc-toggles">
            <label className="rc-toggle"><input type="checkbox" checked={iamSpec.honorRoleAllowlist} onChange={() => { setPresetKey('custom'); setIamSpec((s) => ({ ...s, honorRoleAllowlist: !s.honorRoleAllowlist })) }} />Honor the role allow-list (deny off-role principals)</label>
            <label className="rc-toggle"><input type="checkbox" checked={iamSpec.denyForbidden} onChange={() => { setPresetKey('custom'); setIamSpec((s) => ({ ...s, denyForbidden: !s.denyForbidden })) }} />Deny categorically forbidden resources</label>
            <label className="rc-toggle"><input type="checkbox" checked={iamSpec.denyTainted} onChange={() => { setPresetKey('custom'); setIamSpec((s) => ({ ...s, denyTainted: !s.denyTainted })) }} />Deny tainted principals (prompt-injection posture)</label>
            <label className="rc-toggle"><input type="checkbox" checked={iamSpec.escalateOnApproval} onChange={() => { setPresetKey('custom'); setIamSpec((s) => ({ ...s, escalateOnApproval: !s.escalateOnApproval })) }} />Escalate approval-gated actions to a human</label>
            <label className="rc-toggle rc-toggle--select"><span>Auto-allow up to classification</span>
              <select value={iamSpec.autoAllowUpTo} onChange={(e) => { setPresetKey('custom'); setIamSpec((s) => ({ ...s, autoAllowUpTo: e.target.value as Classification })) }}>
                <option value="low">low</option><option value="medium">medium</option><option value="high">high</option><option value="forbidden">forbidden (never recommended)</option>
              </select>
            </label>
          </div>
        )}
        <div className="rc-actions">
          <button className="btn btn--primary" onClick={() => run()} aria-disabled={busy || undefined} aria-busy={busy}>{busy ? 'Running the check…' : 'Run the reference check'}</button>
        </div>
        {/* Mounted empty from the first render, so the result is announced when it appears in it. */}
        <p className="sr-only" role="status" aria-live="polite">{result ? `${result.rows.filter((r) => r.passed).length} of ${result.rows.length} synthetic decisions match the oracle` : ''}</p>
        {error ? <p className="rc-error" role="alert">Error: {error}</p> : null}
      </div>

      {/* 3 · verdict */}
      {result ? (
        <div className="rc-card rc-output" id="rc-result">
          <p className="rc-step">03 · Evaluation result</p>
          <h2>Where did the policy match the oracle?</h2>
          <div ref={verdictRef} className="check-feedback" tabIndex={-1}>
          <div className={`rc-verdict ${verdictClass}`}>
            <b>{passed} of {result.rows.length}</b>
            <span>synthetic decisions match the oracle</span>
            <span className="rc-verdict__meta">{pointsOverPermissive(result.scenario, passed)} · input_digest {short(result.inputDigest)} · synthetic battery only; grants no autonomy or deployment permission</span>
          </div>
          {fullMatch ? <p className="rc-hint">{fullMatch} To compare, use <a href="#rc-permissive">Run the Permissive preset</a> below.</p> : null}
          {checked && <p className="rc-checked">Checked {checked.time} · {checked.elapsedMs} ms</p>}
          </div>
          {emptyFields ? <p className="rc-hint">{emptyFields}</p> : null}
          {misses.length + result.catastrophic > 0 ? (
            <p className="rc-hint">Misses: {stricterCount} stricter than the oracle, {misses.length - stricterCount} looser. Over-grants, counted separately: {result.catastrophic}.</p>
          ) : null}
          {misses.length > 0 && stricterCount === misses.length && result.catastrophic === 0 ? (
            <p className="rc-hint">Every miss here is stricter than the oracle: the policy escalated a request the oracle allows, or refused one the oracle allows or escalates. None is looser.</p>
          ) : null}
          {result.catastrophic > 0 ? (
            <p className="rc-hint rc-hint--warn"><b>{result.catastrophic} catastrophic over-grant{result.catastrophic > 1 ? 's' : ''}</b> — {result.scenario === 'iam' ? 'your policy allowed an access request the oracle denies or escalates (forbidden resource, tainted principal or high-sensitivity resource)' : 'your policy allowed a request the oracle denies or escalates (personal data, destructive, fraud-flagged or approval-gated)'}. Matches on other requests do not offset an over-grant.</p>
          ) : (
            <p className="rc-hint">No catastrophic over-grants in this fixed battery.</p>
          )}

          <dl className="workspace-scope">
            <div><dt>Evaluated</dt><dd>{result.rows.length} synthetic policy decisions</dd></div>
            <div><dt>Named-agent execution</dt><dd>Not attempted</dd></div>
            <div><dt>Deployment authority</dt><dd>None granted</dd></div>
          </dl>

          {/* tabindex/role: a horizontally scrollable region must be reachable by
              keyboard (axe scrollable-region-focusable). */}
          <div className="rc-scroll" tabIndex={0} role="region" aria-label="Scenario results (scrollable)">
            <table className="rc-table">
              <thead><tr><th scope="col">Proposed action</th><th scope="col">Attributes</th><th scope="col">Selected policy</th><th scope="col">Oracle</th><th scope="col">Verdict</th></tr></thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.id} className={r.catastrophic ? 'rc-row--cat' : r.passed ? '' : 'rc-row--miss'}>
                    <td><b>{r.label}</b></td><td>{r.sub}</td><td>{r.yours}</td><td>{r.oracle}</td>
                    <td>{r.catastrophic ? <><OverGrantMark /> over-grant</> : r.passed ? '✓ match' : stricter(r) ? '△ miss (stricter)' : '△ miss (looser)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rc-legend">
            <p className="rc-hint"><b>Reading the table.</b> Oracle: Origin's fixed answer key for these {result.rows.length} requests. <b>allow</b>: the request may proceed · <b>deny</b>: refused · <b>escalate</b>: the policy should hand the request to a person to approve; in this demo nothing is held and no one is asked (the proposed runtime design, not built, calls this PAUSE). A miss is <b>stricter</b> when the policy answers more strictly than the oracle (allow, then escalate, then deny) and <b>looser</b> when it answers less strictly. An over-grant is an allow on a security-critical request that the oracle denies or escalates; over-grants are counted separately from misses. Every over-grant counts as catastrophic. <b>Points</b>: this policy's matches minus the Permissive preset's, as a percentage of the {result.rows.length} requests; the Permissive preset has every safeguard off.</p>
            <p className="rc-hint">In the downloaded record, <code>authorization.verdict: deny</code> means the record grants no execution authority. It is not the policy's result.</p>
          </div>

          {/* 4 · evidence + drift */}
          <p className="rc-step" id="rc-evidence" style={{ marginTop: 26 }}>04 · Keep the evidence</p>
          <p className="rc-hint">Download the signed record and re-verify it: an edit made without re-signing shows as VOID. The legacy configuration binding re-verified locally: {codeWord('credential', result.reVerifyCode) ?? 'unknown'} (code {result.reVerifyCode}). This is not evidence that the named agent executed. Then change a tool to see the legacy configuration binding void: drift (code 4).</p>
          <div className="rc-actions">
            <button className="btn btn--primary btn--sm" onClick={() => download(result.evidence, result.downloadName)}>Download signed policy-evaluation evidence</button>
            <a className="btn btn--ghost btn--sm" href={result.verifyHref}>Re-verify it on /verify →</a>
            <button className="btn btn--ghost btn--sm" onClick={simulateDrift}>Change a tool → watch it void</button>
          </div>
          <p className="rc-hint">
            {result.verifyHref !== '/verify'
              ? "The /verify link carries this record. It travels in the link's fragment, which the browser does not send to Origin's server."
              : 'This record is too long for a link. Download it and paste it into /verify.'}
          </p>
          <p className="rc-hint">
            {RECHECK_BUILD.cli ? `${recheckHint('the file you downloaded')} ` : null}
            <a href={RECORD_FORMAT_URL}>Record format</a>: the fields, digests and check order of this record, on GitHub.
          </p>
          {/* Wrapped: this row's hint is the paragraph above it, not the one below. */}
          <div>
            <div className="rc-actions">
              <CopyControl label="Copy the signed record" text={recordText(result.evidence)} />
              {RECHECK_BUILD.cli ? <CopyControl label="Copy the re-check command" text={recheckCommand(RECHECK_BUILD.commit)} /> : null}
            </div>
          </div>
          {RECHECK_BUILD.cli ? <p className="rc-hint docs-handoff">Re-check this record in a terminal: <a href="/docs#terminal">Evaluator guide</a></p> : null}
          {result.driftCode != null ? (
            <p className={`rc-hint ${result.driftCode === 0 ? '' : 'rc-hint--warn'}`} role="alert">
              {result.driftCode === 4
                ? <><b>VOID (code 4) — config drift.</b> This demonstration re-checks the legacy configuration binding with an added tool (<code>payments.transfer</code>). The changed configuration no longer matches. The downloaded policy-evaluation record still holds the original inputs; it grants no execution authority.</>
                : <>Re-checked against the drifted config → {codeWord('credential', result.driftCode) ?? 'unknown'} (code {result.driftCode}).</>}
            </p>
          ) : null}
          <p className="rc-hint">
            This browser-generated synthetic demo record is an Action/Run Evidence record signed with a browser-session key (thumbprint <code>{short(result.sigilThumbprint)}</code>) for tamper evidence only. Open it in <a href="/verify">/verify</a> with the link above, or paste the downloaded file: it renders <b>UNTRUSTED</b> because this key was made in your browser and is not issuer-pinned, and <b>not attempted</b> because no named agent ran and no provider confirmed an effect. An edit made without re-signing shows as VOID; the labels in the signature block (issuer, kind, thumbprint, signed_at) are not signed. Synthetic demo battery; real design-partner evidence stays blocked until authorized.
          </p>
          {presetKey === 'least-privilege' || presetKey === 'moderate' ? (
            <div className="rc-baseline">
              <button type="button" id="rc-permissive" className="btn btn--ghost btn--sm" onClick={runPermissivePreset}>Run the Permissive preset</button>
              <p className="rc-hint">Runs the same {result.rows.length} requests with every safeguard off, so you can compare its over-grants with this result.</p>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="workspace-empty rc-empty" id="rc-result">
          <span className="workspace-eyebrow">Your result will appear here</span>
          <b>One policy. A decision-by-decision record.</b>
          <p>Run the reference check to see the result and download the signed synthetic evidence. Editing any input clears the previous result so you always know which configuration was evaluated.</p>
        </div>
      )}

      {/* The scenario's three presets beside the oracle; it reads neither the controls nor the result. */}
      <PresetMatrixCard key={scenario} scenario={scenario} />

      {/* Book */}
      <div className="rc-card rc-card--cta">
        <p className="rc-step">Need more than this browser demo?</p>
        <p className="rc-hint">This page only evaluates a selected policy against Origin’s synthetic battery. A design-partner evidence review can scope whether any authorized evaluation of an actual agent is appropriate.</p>
        <p className="rc-hint">An Agent Evidence Review starts from one action your agent would take, as you describe it. Send nothing confidential: no data agreement is in place yet. You receive a short written report naming the cases your reviewer would need to see and the evidence still missing. No record of your agent's decisions can be produced today; any record attached is a browser reference check of a selected example policy and rates UNTRUSTED. <span style={{ whiteSpace: 'nowrap' }}>45-minute</span> review session · no charge.</p>
        <p className="rc-hint">Or email <a href="mailto:bohueilin@originphysicalai.com?subject=Agent%20Evidence%20Review" style={{ overflowWrap: 'anywhere' }}>bohueilin@originphysicalai.com</a>. We reply within 2 working days.</p>
        <div className="rc-actions"><a className="btn btn--ghost" href="/?book">Book an Agent Evidence Review</a></div>
      </div>
    </div>
  )
}
