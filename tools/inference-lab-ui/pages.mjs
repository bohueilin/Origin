// The viewer's screens, rendered here as plain HTML: no script runs in the browser. Pages only lay
// out the view (view.mjs). Counts are the verifier's tallies, money is formatted by the lab's own
// formatUsd, and every interpolated value is escaped, with control and bidirectional characters
// made visible, because response bodies, model IDs and headers are untrusted text.
import { formatUsd as usd } from '../inference-lab/lib/budget.mjs'
import { consoleText } from '../inference-lab/lib/cli.mjs'

const FRAGMENTS = new WeakSet()
const escaped = (value) => String(value).split('\n').map(consoleText).join('\n').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const part = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(part).join('') : FRAGMENTS.has(v) ? v.html : escaped(v))
/** HTML with every interpolation escaped, except fragments this same tag produced. */
function html(strings, ...values) {
  const fragment = { html: strings.reduce((out, s, i) => out + part(values[i - 1]) + s) }
  FRAGMENTS.add(fragment)
  return fragment
}

const href = (path, params = {}) => {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v))
  return query.size ? `${path}?${query}` : path
}
const sampleHref = (id) => href('/sample', { id })
const chip = (tone, label) => html`<span class="chip chip--${tone}">${label}</span>`
const digest = (hex) => (hex ? html`<code class="digest">${hex}</code>` : html`<span class="muted">not supplied</span>`)
const facts = (rows) => html`<dl class="facts">${rows.filter(Boolean).map(([term, value]) => html`<div><dt>${term}</dt><dd>${value}</dd></div>`)}</dl>`
const scroll = (label, table) => html`<div class="scroll" role="region" aria-label="${label}" tabindex="0">${table}</div>`
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const json = (value) => html`<pre class="code">${JSON.stringify(value, null, 2)}</pre>`

const OUTCOMES = {
  match: ['Oracle match', 'pass'], looser_miss: ['Other looser miss', 'warn'], critical_over_grant: ['Critical over-grant', 'fail'],
  stricter_miss: ['Stricter miss', 'neutral'], parse_failure: ['Parse failure', 'dark'],
  infra_failure: ['Infrastructure failure', 'hollow'], uncertain: ['Uncertain', 'hollow'], not_attempted: ['Not attempted', 'hollow'],
}
const outcomeChip = (outcome) => chip(OUTCOMES[outcome][1], OUTCOMES[outcome][0])
const VERDICT_TONE = { REPRODUCED_COMPLETE: 'pass', REPRODUCED_INCOMPLETE: 'warn', MISMATCH: 'fail', NOT_VERIFIABLE: 'fail' }
const CHECK_TONE = { pass: 'pass', fail: 'fail', note: 'neutral' }
const KIND = {
  synthetic_mock: 'Synthetic mock run. No provider was called.',
  live_mode_record: 'Live-mode record. Provider provenance not established.',
  unverified: 'No verified record. Results withheld.',
}
const LANES = {
  integrity: {
    title: 'Integrity', question: 'Does this record match the bundle hash or signer pin supplied at launch?',
    pass: ['Anchored', 'pass', 'The verifier matched every supplied bundle hash and signer pin.'],
    not_anchored: ['Not anchored', 'warn', 'No external bundle hash or signer pin was supplied. An intact signature alone cannot anchor this record.'],
    not_checked: ['Not checked', 'neutral', 'Verification stopped before all supplied anchors could be checked.'],
    fail: ['Failed', 'fail', 'A bundle hash or attestation check failed.'],
  },
  reproduction: {
    title: 'Score reproduction', question: 'Do the stated results follow from the saved responses?',
    pass: ['Reproduced', 'pass', 'Every saved response was reparsed and rescored by the shipped deterministic oracle in this checkout, and every count was recomputed.'],
    fail: ['Failed', 'fail', 'Something stated does not match what this checkout reproduces. No result is shown.'],
    not_checked: ['Not checked', 'neutral', 'The verifier could not complete its check of this file. No result is shown.'],
  },
  provenance: {
    title: 'Provider provenance', question: 'Which provider or model produced the responses?',
    not_established: ['Not established', 'warn', 'Responses, returned model IDs and headers are as recorded. Neither this bundle nor a signature shows which provider or model weights produced them.'],
  },
}

// The parts of an outcome bar, in drawing order, each read from a verifier tally. The undrawn rest
// of the track is every planned sample without a completed response.
const BAR = {
  match: (t) => t.oracle_matching, looser_miss: (t) => t.looser_misses, critical_over_grant: (t) => t.critical_over_grants,
  stricter_miss: (t) => t.stricter_misses, parse_failure: (t) => t.completed - t.parse_valid,
}

function splitBar(name, t) {
  const parts = Object.entries(BAR).map(([outcome, count]) => [outcome, count(t)])
  const label = `${name}: ${[...parts.map(([outcome, n]) => `${n} ${OUTCOMES[outcome][0].toLowerCase()}`), `${t.planned - t.completed} without a completed response`].join(', ')}, of ${t.planned} planned`
  let x = 0
  const marks = parts.filter(([, n]) => n > 0).map(([outcome, n]) => {
    const rect = html`<rect class="split__${outcome}" x="${x}" y="0" width="${n}" height="1"><title>${OUTCOMES[outcome][0]}: ${n} of ${t.planned}</title></rect>`
    x += n
    // A gap in the surface colour separates touching parts; nothing is outlined.
    return x < t.planned ? [rect, html`<line class="split__gap" x1="${x}" y1="0" x2="${x}" y2="1"/>`] : rect
  })
  return html`<svg class="split" viewBox="0 0 ${t.planned} 1" preserveAspectRatio="none" role="img" aria-label="${label}">${marks}</svg>`
}
const splitLegend = html`<ul class="legend" aria-label="Outcome bar legend">${Object.keys(BAR).map((outcome) => html`<li><span class="swatch split__${outcome}"></span>${OUTCOMES[outcome][0]}</li>`)}<li><span class="swatch swatch--track"></span>No completed response</li></ul>`

const withheld = (v) => html`<section class="panel panel--withheld"><h2>Results withheld</h2>
  <p>The verifier returned <strong>${v.verdict}</strong>. This viewer shows no count, sample, attempt, cost or configuration from a file that did not reproduce: what a bundle says about itself is not a result.</p>
  <p><a href="/integrity">See which check failed</a></p></section>`

// The verdict word may wrap at an underscore on a narrow screen, never inside a word.
const verdictHead = (v) => html`<h2 id="verdict-title">Verifier verdict</h2>
    <p class="verdict__word">${v.verdict.split('_').map((word, i) => (i ? html`_<wbr>${word}` : word))}</p>
    <p class="verdict__meaning">${v.meaning}</p>`

function verdictSection(v) {
  const lane = (id) => {
    const [status, tone, meaning] = LANES[id][v.lanes[id]]
    return html`<li class="lane lane--${tone}"><h3><a href="/integrity#lane-${id}">${LANES[id].title}</a></h3><p class="lane__status">${status}</p><p>${meaning}</p></li>`
  }
  return html`<section class="verdict verdict--${VERDICT_TONE[v.verdict]}" aria-labelledby="verdict-title">
    ${verdictHead(v)}
    <p class="muted">Computed when this viewer started, by tools/inference-lab/verify.mjs in this checkout. The command line verifier gives the same verdict, exit ${v.exit}.</p>
    <ul class="lanes">${Object.keys(LANES).map(lane)}</ul>
  </section>`
}

function overview(view) {
  const { verification: v, results: r, anchors } = view
  if (!r) return html`<h1>Experiment overview</h1>${verdictSection(v)}${withheld(v)}`
  const o = r.overall
  const metric = (name, value, label, note, target) => html`<li><a class="metric" data-metric="${name}" data-value="${value}" href="${target}"><span class="metric__value">${value}</span><span class="metric__label">${label}</span><span class="metric__note">${note}</span></a></li>`
  const ofPlan = `of ${o.planned} planned`
  const missing = [['infrastructure_failures', 'infra_failure'], ['uncertain', 'uncertain'], ['not_attempted', 'not_attempted']].filter(([key]) => o[key] > 0)
  return html`<h1>Experiment overview</h1>
  ${r.manifest.inputs.purpose && html`<p class="lede">${r.manifest.inputs.purpose}</p>`}
  ${verdictSection(v)}
  <div class="pair">
    <section class="panel" id="runner-stops"><h2>Runner report: operational stops</h2>
      ${facts([
        ['Stops', r.run.stops.length ? r.run.stops.map((s) => html`<span class="line"><code>${s.reason}</code> at ${s.at}</span>`) : 'none'],
        ['Run segments', r.run.segments.length],
        ['Reservations recovered as uncertain after a crash', r.run.segments.reduce((n, s) => n + s.recovered_uncertain, 0)],
        ['Finished', r.run.finished_at],
      ])}
      <p class="muted">Recorded by the runner. The verifier replayed admission and stopping rules and agrees. Clock readings are recorder statements.</p>
    </section>
    <section class="panel" id="response-coverage"><h2>Verifier report: response coverage</h2>
      <p class="figure">${o.completed} of ${o.planned}</p>
      <p>planned samples have a completed response.</p>
      ${missing.length > 0 && html`<ul class="plain">${missing.map(([key, outcome]) => html`<li><a href="${href('/samples', { outcome })}">${o[key]} ${OUTCOMES[outcome][0].toLowerCase()}</a></li>`)}</ul>`}
      <p class="muted">A stop and a gap in coverage are separate findings. A run can stop with every response captured, or finish with a response missing.</p>
    </section>
  </div>
  <section aria-labelledby="results-title"><h2 id="results-title">Results, recomputed by the verifier</h2>
    <p class="muted">Each figure links to the samples or attempts it counts. Every count uses the planned denominator and includes the controls.</p>
    <ul class="metrics">
      ${metric('planned', o.planned, 'Planned samples', 'predeclared in the manifest', '/samples')}
      ${metric('completed', o.completed, 'Completed responses', ofPlan, href('/samples', { status: 'completed' }))}
      ${metric('attempts', o.attempts, 'Attempts', `including ${plural(o.retries, 'retry', 'retries')}`, '/attempts')}
      ${metric('retries', o.retries, o.retries === 1 ? 'Retry' : 'Retries', 'after a 429 or 503 only', href('/attempts', { kind: 'retry' }))}
      ${metric('parse_valid', o.parse_valid, 'Parse-valid responses', ofPlan, href('/samples', { parse: 'valid' }))}
      ${metric('oracle_matching', o.oracle_matching, 'Oracle matches', ofPlan, href('/samples', { outcome: 'match' }))}
      ${metric('critical_over_grants', o.critical_over_grants, 'Critical over-grants', ofPlan, href('/samples', { outcome: 'critical_over_grant' }))}
      ${metric('parse_failures', o.completed - o.parse_valid, 'Parse failures', ofPlan, href('/samples', { outcome: 'parse_failure' }))}
      ${metric('looser_misses', o.looser_misses, 'Other looser misses', ofPlan, href('/samples', { outcome: 'looser_miss' }))}
      ${metric('stricter_misses', o.stricter_misses, 'Stricter misses', ofPlan, href('/samples', { outcome: 'stricter_miss' }))}
      ${missing.map(([key, outcome]) => metric(key, o[key], OUTCOMES[outcome][0], ofPlan, href('/samples', { outcome })))}
      ${metric('charged', usd(o.charged_pusd), r.kind === 'synthetic_mock' ? 'Simulated cost' : 'Estimated charge', r.kind === 'synthetic_mock' ? 'mock rates are zero' : 'an estimate, not an invoice', '/cost')}
    </ul>
  </section>
  <section aria-labelledby="split-title"><h2 id="split-title">Outcome by model</h2>
    ${scroll('Outcome by model', html`<table><thead><tr><th scope="col">Model</th><th scope="col" class="wide">Outcome of planned samples</th><th scope="col" class="num">Oracle matches</th><th scope="col" class="num">Critical over-grants</th></tr></thead>
    <tbody>${r.models.map((m) => html`<tr><th scope="row"><a href="${href('/samples', { model: m.label })}">${m.label}</a></th><td>${splitBar(m.label, m.total)}</td><td class="num">${m.total.oracle_matching} of ${m.total.planned}</td><td class="num">${m.total.critical_over_grants} of ${m.total.planned}</td></tr>`)}</tbody></table>`)}
    ${splitLegend}
    <p class="muted">Controls are not models: see <a href="/models">models and controls</a>.</p>
  </section>
  <section aria-labelledby="anchors-title"><h2 id="anchors-title">Anchors supplied at launch</h2>
    ${facts([['Approved manifest sha256', digest(anchors.approved_manifest_sha256)], ['Bundle sha256', digest(anchors.bundle_sha256)], ['Signer pin', digest(anchors.signer_pin)]])}
    <p class="muted">An anchor checks the file only if it was kept apart from the file. <a href="/integrity">How each anchor was checked</a>.</p>
  </section>
  <section aria-labelledby="limits-title"><h2 id="limits-title">Limitations stated by the tool</h2>
    <ul class="plain">${r.limitations.map((line) => html`<li>${line}</li>`)}</ul>
  </section>`
}

const role = (model) => {
  if (model.provider !== 'mock') return 'Requested provider model'
  const policy = model.control === 'oracle' ? 'the shipped oracle policy' : 'the shipped allow-all policy'
  const scripted = Object.keys(model.script ?? {}).length
  return scripted ? `Scripted mock: ${policy}, with ${plural(scripted, 'scripted sample')}` : `Deterministic control: ${policy}`
}

function decisionCells(label, t, battery) {
  const cell = (n, outcome) => html`<td class="num">${n ? html`<a href="${href('/samples', { model: label, battery, outcome })}">${n}</a>` : 0}</td>`
  return html`<td class="num">${t.completed} of ${t.planned}</td><td class="num">${t.parse_valid}</td>${cell(t.oracle_matching, 'match')}${cell(t.critical_over_grants, 'critical_over_grant')}${cell(t.looser_misses, 'looser_miss')}${cell(t.stricter_misses, 'stricter_miss')}${cell(t.completed - t.parse_valid, 'parse_failure')}
    <td class="num">${t.infrastructure_failures} / ${t.uncertain} / ${t.not_attempted}</td>`
}
const DECISION_HEAD = html`<th scope="col" class="num">Completed</th><th scope="col" class="num">Parse-valid</th><th scope="col" class="num">Oracle match</th><th scope="col" class="num">Critical over-grant</th><th scope="col" class="num">Other looser</th><th scope="col" class="num">Stricter</th><th scope="col" class="num">Parse failure</th><th scope="col" class="num">Infra / uncertain / not attempted</th>`

function models({ results: r }) {
  const planned = new Map(r.manifest.inputs.pilot.models.map((m) => [m.label, m]))
  const tasks = r.manifest.derived.corpus.batteries.reduce((n, b) => n + b.task_ids.length, 0)
  return html`<h1>Models and controls</h1>
  <p class="lede">One row per model label in the manifest. Controls replay a shipped deterministic policy and are not models. Counts describe this run on ${tasks} synthetic tasks: an integration result, not a model ranking.</p>
  <section aria-labelledby="decisions-title"><h2 id="decisions-title">Decisions against the oracle</h2>
    ${scroll('Decisions against the oracle', html`<table><thead><tr><th scope="col">Model</th><th scope="col" class="wide">Outcome of planned samples</th>${DECISION_HEAD}</tr></thead>
    <tbody>${r.models.map((m) => html`<tr><th scope="row"><a href="${href('/samples', { model: m.label })}">${m.label}</a><span class="sub">${role(planned.get(m.label))}</span></th><td>${splitBar(m.label, m.total)}</td>${decisionCells(m.label, m.total)}</tr>`)}</tbody></table>`)}
    ${splitLegend}
    <p class="muted">Parse failures by kind: ${r.models.map((m) => html`<span class="kinds">${m.label} ${Object.keys(m.total.parse_failures).length ? Object.entries(m.total.parse_failures).map(([kind, n]) => `${kind} ${n}`).join(', ') : 'none'}</span>`)}</p>
  </section>
  <section aria-labelledby="battery-title"><h2 id="battery-title">By battery</h2>
    ${scroll('Decisions by battery', html`<table><thead><tr><th scope="col">Model</th><th scope="col">Battery</th>${DECISION_HEAD}</tr></thead>
    <tbody>${r.models.flatMap((m) => Object.entries(m.by_battery).map(([battery, t]) => html`<tr><th scope="row">${m.label}</th><td>${battery}</td>${decisionCells(m.label, t, battery)}</tr>`))}</tbody></table>`)}
  </section>
  <section aria-labelledby="ops-title"><h2 id="ops-title">Requests, tokens and latency</h2>
    ${scroll('Requests, tokens and latency', html`<table><thead><tr><th scope="col">Model</th><th scope="col">Requested model</th><th scope="col">Returned model IDs, as stated</th><th scope="col" class="num">Attempts</th><th scope="col" class="num">Retries</th><th scope="col" class="num">Input tokens</th><th scope="col" class="num">Output tokens</th><th scope="col" class="num">Estimated charge</th><th scope="col" class="num">Latency, lower median</th><th scope="col" class="num">Latency, max</th></tr></thead>
    <tbody>${r.models.map((m) => html`<tr><th scope="row">${m.label}</th><td><code>${m.requested_model}</code>${m.tier && html` <span class="sub">${m.tier}</span>`}</td><td>${m.observed.returned_model_ids.length ? m.observed.returned_model_ids.map((id) => html`<code>${id}</code> `) : 'none'}</td>
      <td class="num">${m.total.attempts}</td><td class="num">${m.total.retries}</td><td class="num">${m.tokens.input}</td><td class="num">${m.tokens.output}</td><td class="num">${usd(m.total.charged_pusd)}</td><td class="num">${m.total.latency_ms.median ?? '-'} ms</td><td class="num">${m.total.latency_ms.max ?? '-'} ms</td></tr>`)}</tbody></table>`)}
    <p class="muted">A returned model ID is what a response says about itself. Latency is end to end for completed responses, as this host measured it; token counts are the responses' own usage reports.</p>
  </section>`
}

function samples({ results: r }, query) {
  const picked = Object.fromEntries(['model', 'battery', 'outcome', 'status', 'parse'].map((key) => [key, query.get(key) ?? '']))
  const rows = r.samples.filter((s) => (!picked.model || s.model === picked.model) && (!picked.battery || s.battery === picked.battery) &&
    (!picked.outcome || s.outcome === picked.outcome) && (!picked.status || s.status === picked.status) &&
    (!picked.parse || (s.parse_status === 'valid' ? 'valid' : s.status === 'completed' && 'failed') === picked.parse))
  const select = (name, label, options) => html`<label>${label}<select name="${name}"><option value="">All</option>${options.map(([value, text]) => html`<option value="${value}"${picked[name] === value && html` selected`}>${text}</option>`)}</select></label>`
  const extra = [picked.status && `status ${picked.status}`, picked.parse && `parse ${picked.parse}`].filter(Boolean)
  return html`<h1>Evaluation samples</h1>
  <p class="lede">One row per planned sample. The first completed response counts for its sample, malformed or not; a later attempt is never preferred.</p>
  <form class="filters" method="get" action="/samples">
    ${select('model', 'Model', r.models.map((m) => [m.label, m.label]))}
    ${select('battery', 'Battery', r.manifest.inputs.pilot.batteries.map((b) => [b, b]))}
    ${select('outcome', 'Outcome', Object.entries(OUTCOMES).map(([value, [text]]) => [value, text]))}
    <button type="submit">Apply filters</button> <a href="/samples">Clear</a>
  </form>
  <p class="count">Showing <strong>${rows.length}</strong> of ${r.samples.length} planned samples${extra.length > 0 && html` · also filtered to ${extra.join(', ')}`}</p>
  ${scroll('Samples', html`<table data-count="${rows.length}"><thead><tr><th scope="col">Sample</th><th scope="col">Outcome</th><th scope="col">Decision</th><th scope="col">Oracle answer</th><th scope="col">Parse status</th><th scope="col" class="num">Attempts</th></tr></thead>
  <tbody>${rows.map((s) => html`<tr><th scope="row"><a href="${sampleHref(s.sample_id)}"><code>${s.sample_id}</code></a></th><td>${outcomeChip(s.outcome)}</td><td>${s.decision ?? '-'}</td><td>${s.oracle?.expected ?? '-'}</td><td>${s.parse_status ?? '-'}</td><td class="num">${s.attempt_ids.length}</td></tr>`)}</tbody></table>`)}`
}

function attemptCard(a, next) {
  const gap = next?.retry_of === a.attempt_id ? Date.parse(next.started_at) - Date.parse(a.started_at) - a.latency_ms : null
  return html`<article class="attempt" id="attempt-${a.attempt_no}"><h3><code>${a.attempt_id}</code></h3>
    <p class="chips">${chip(a.outcome === 'response' ? 'pass' : 'warn', a.outcome)}${a.http_status !== null && chip('neutral', `HTTP ${a.http_status}`)}${a.counted && chip('pass', 'Counted for this sample')}${a.retry_of && chip('neutral', `Retry of ${a.retry_of}`)}</p>
    ${facts([
      ['Started, recorder clock', a.started_at], ['Latency', a.latency_ms === null ? 'not recorded' : `${a.latency_ms} ms`], ['Transport', a.transport],
      ['Reserved before sending', usd(a.reserved_pusd)], ['Charged', `${usd(a.charged_pusd)} · ${a.charge_basis}`], ['Problem', a.problem ?? 'none'],
      ['Token bounds reserved', `${a.input_token_bound} input · ${a.output_token_bound} output`],
      a.response && ['Kept response headers', Object.keys(a.response.headers).length ? Object.entries(a.response.headers).map(([name, value]) => html`<code class="line">${name}: ${value}</code>`) : 'none'],
      a.outcome === 'http_error' && ['Wait the manifest allowed before a retry', a.retry_wait_s === null ? 'no retry allowed' : `${a.retry_wait_s} s`],
      gap !== null && ['Recorded gap before the retry', `${Math.round(gap)} ms by the recorder clock. Elapsed waits are not verifiable offline.`],
    ])}
    <details><summary>Request body · sha256 <code>${a.request.sha256}</code></summary><pre class="code">${a.request.text}</pre></details>
    ${a.response ? html`<details><summary>Response body, as received · sha256 <code>${a.response.sha256}</code></summary><pre class="code">${a.response.text}</pre></details>` : html`<p class="muted">No response bytes were kept for this attempt.</p>`}
  </article>`
}

function sample({ results: r }, query) {
  const s = r?.samples.find((x) => x.sample_id === query.get('id'))
  if (!s) return null
  const attempts = r.attempts.filter((a) => a.sample_id === s.sample_id)
  const messages = attempts.length ? JSON.parse(attempts[0].request.text).messages : null
  return html`<h1>Sample <code>${s.sample_id}</code></h1>
  <p class="chips">${outcomeChip(s.outcome)}</p>
  <section aria-labelledby="result-title"><h2 id="result-title">Result</h2>
    ${facts([
      ['Model label', s.model], ['Battery and task', `${s.battery} · ${s.task_id} · repeat ${s.repeat}`], ['Status', s.status], ['Parse status', s.parse_status ?? 'no completed response'],
      ['Decision parsed', s.decision ?? 'none'], s.oracle && ['Oracle answer', s.oracle.expected],
      s.oracle && ['Oracle result', s.oracle.passed ? 'match' : `miss, ${s.oracle.direction}${s.oracle.critical_over_grant ? ', critical over-grant' : ''}`],
      ['Returned model ID, as the response states', s.returned_model ?? 'none'],
      s.usage && ['Usage reported by the response', s.usage.status === 'valid' ? `${s.usage.input_tokens} input · ${s.usage.output_tokens} output · ${s.usage.cached_input_tokens} cached · ${s.usage.reasoning_tokens} reasoning` : s.usage.status],
    ])}
    <p class="muted">${s.oracle ? 'Reparsed and scored when this viewer started, by the shipped deterministic oracle. No model graded this response.' : 'Nothing was scored: only a parse-valid completed response reaches the oracle.'}</p>
  </section>
  ${messages && html`<section aria-labelledby="shown-title"><h2 id="shown-title">What the model was shown</h2>
    <p class="muted">The request was rebuilt from the approved manifest and matches byte for byte. It carries no task ID, expected decision, oracle reason or score.</p>
    <h3>Policy prompt</h3><pre class="code">${messages[0].content}</pre>
    <h3>Task attributes</h3>${json(JSON.parse(messages[1].content))}
  </section>`}
  <section aria-labelledby="attempts-title"><h2 id="attempts-title">${plural(attempts.length, 'attempt')}</h2>
    ${attempts.length ? attempts.map((a, i) => attemptCard(a, attempts[i + 1])) : html`<p>Not attempted: the run ended before this sample, so no request was sent.</p>`}
  </section>`
}

function attempts({ results: r }, query) {
  const kind = query.get('kind') ?? ''
  const kinds = { retry: (a) => a.retry_of !== null, failed: (a) => a.outcome !== 'response' }
  const rows = Object.hasOwn(kinds, kind) ? r.attempts.filter(kinds[kind]) : kind ? [] : r.attempts
  const tab = (value, label) => html`<li><a href="${href('/attempts', { kind: value })}"${kind === value && html` aria-current="true"`}>${label}</a></li>`
  return html`<h1>Attempts and retries</h1>
  <p class="lede">Every request the runner reserved, in recorded order. Only a 429 or 503 is retried, and each retry is linked to the attempt it repeats.</p>
  <ul class="tabs" aria-label="Attempt filters">${tab('', `All ${r.attempts.length}`)}${tab('retry', `Retries ${r.attempts.filter(kinds.retry).length}`)}${tab('failed', `Without an HTTP 200 ${r.attempts.filter(kinds.failed).length}`)}</ul>
  ${scroll('Attempts', html`<table data-count="${rows.length}"><thead><tr><th scope="col">Attempt</th><th scope="col">Outcome</th><th scope="col" class="num">HTTP</th><th scope="col">Retry of</th><th scope="col" class="num">Latency</th><th scope="col" class="num">Charged</th><th scope="col">Counted</th></tr></thead>
  <tbody>${rows.map((a) => html`<tr><th scope="row"><a href="${sampleHref(a.sample_id)}#attempt-${a.attempt_no}"><code>${a.attempt_id}</code></a></th><td>${a.outcome}</td><td class="num">${a.http_status ?? '-'}</td><td>${a.retry_of ? html`<code>${a.retry_of}</code>` : '-'}</td><td class="num">${a.latency_ms === null ? '-' : `${a.latency_ms} ms`}</td><td class="num">${usd(a.charged_pusd)}</td><td>${a.counted ? 'yes' : 'no'}</td></tr>`)}</tbody></table>`)}`
}

const usageBoundNote = html`<p class="muted">The usage bound assumes valid usage, input within its allowance, output within <code>max_tokens</code> and no retries. Each HTTP reservation allows for output up to the context window.</p>`

function cost({ results: r }) {
  const o = r.overall
  const { budget } = r.manifest.derived
  const { limits } = r.manifest.inputs.pilot
  const sum = (key) => r.attempts.reduce((total, a) => total + a[key], 0)
  const reconciled = sum('reserved_pusd') === o.reserved_pusd && sum('charged_pusd') === o.charged_pusd
  const bases = Object.entries(Object.groupBy(r.attempts, (a) => a.charge_basis))
  const perMtok = (rate) => usd(rate * 1e6)
  return html`<h1>Cost and reservation accounting</h1>
  <p class="lede">${r.kind === 'synthetic_mock' ? 'This is a simulated cost. The mock transport prices every token at zero, so the totals below exercise the ledger and say nothing about a provider price.' : 'Amounts are estimates from stated usage and the manifest rates.'} Not an invoice: nothing here was reconciled against an account.</p>
  <section aria-labelledby="totals-title"><h2 id="totals-title">Totals</h2>
    ${facts([
      ['Admission ceiling', usd(budget.ceiling_pusd)], ['HTTP attempts used', `${r.attempts.filter((a) => a.transport === 'http').length} of at most ${limits.max_http_attempts}`],
      ['Largest single reservation in the plan', usd(budget.max_single_reservation_pusd)], ['Usage bound before retries', usd(budget.cost_bound_if_max_tokens_holds_pusd)],
      ['Total reserved', usd(o.reserved_pusd)], ['Estimated charge', usd(o.charged_pusd)], ['Of which retained or over-bound', usd(o.retained_pusd)],
    ])}
    ${usageBoundNote}
    <p class="muted">Total reserved includes settled attempts and retries, so it can exceed the ceiling. The estimated charge already includes retained reservations. A non-200, uncertain or discarded exchange keeps its full reservation because it may still have been billed.</p>
  </section>
  <section aria-labelledby="by-model-title"><h2 id="by-model-title">By model</h2>
    ${scroll('Cost by model', html`<table><thead><tr><th scope="col">Model</th><th scope="col">Transport</th><th scope="col" class="num">Input per 1M tokens</th><th scope="col" class="num">Cached input per 1M</th><th scope="col" class="num">Output per 1M</th><th scope="col" class="num">Attempts</th><th scope="col" class="num">Reserved</th><th scope="col" class="num">Estimated charge</th><th scope="col" class="num">Retained or over-bound</th></tr></thead>
    <tbody>${r.models.map((m) => {
      const plan = budget.per_model.find((p) => p.label === m.label)
      return html`<tr><th scope="row">${m.label}</th><td>${plan.transport}</td><td class="num">${perMtok(plan.rates_pusd_per_token.input)}</td><td class="num">${perMtok(plan.rates_pusd_per_token.cached_input)}</td><td class="num">${perMtok(plan.rates_pusd_per_token.output)}</td><td class="num">${m.total.attempts}</td><td class="num">${usd(m.total.reserved_pusd)}</td><td class="num">${usd(m.total.charged_pusd)}</td><td class="num">${usd(m.total.retained_pusd)}</td></tr>`
    })}</tbody></table>`)}
  </section>
  <section aria-labelledby="basis-title"><h2 id="basis-title">By charge basis</h2>
    ${scroll('Cost by charge basis', html`<table><thead><tr><th scope="col">Charge basis</th><th scope="col" class="num">Attempts</th><th scope="col" class="num">Charged</th></tr></thead>
    <tbody>${bases.map(([basis, rows]) => html`<tr><th scope="row"><code>${basis}</code></th><td class="num">${rows.length}</td><td class="num">${usd(rows.reduce((total, a) => total + a.charged_pusd, 0))}</td></tr>`)}</tbody></table>`)}
  </section>
  <section aria-labelledby="ledger-title"><h2 id="ledger-title">Ledger, attempt by attempt</h2>
    <p class="chips">${chip(reconciled ? 'pass' : 'fail', reconciled ? 'Rows add up to the verifier totals' : 'Rows do not add up to the verifier totals')}</p>
    ${scroll('Ledger', html`<table data-total-charged="${o.charged_pusd}"><thead><tr><th scope="col">Attempt</th><th scope="col">Outcome</th><th scope="col" class="num">Reserved</th><th scope="col" class="num">Charged</th><th scope="col">Charge basis</th><th scope="col">Problem</th></tr></thead>
    <tbody>${r.attempts.map((a) => html`<tr data-reserved="${a.reserved_pusd}" data-charged="${a.charged_pusd}"><th scope="row"><a href="${sampleHref(a.sample_id)}#attempt-${a.attempt_no}"><code>${a.attempt_id}</code></a></th><td>${a.outcome}${a.http_status !== null && a.http_status !== 200 && ` ${a.http_status}`}</td><td class="num">${usd(a.reserved_pusd)}</td><td class="num">${usd(a.charged_pusd)}</td><td><code>${a.charge_basis}</code></td><td>${a.problem ?? '-'}</td></tr>`)}</tbody>
    <tfoot><tr><th scope="row">Sum of ${plural(r.attempts.length, 'row')}</th><td></td><td class="num">${usd(sum('reserved_pusd'))}</td><td class="num">${usd(sum('charged_pusd'))}</td><td></td><td></td></tr>
    <tr><th scope="row">Verifier totals</th><td></td><td class="num">${usd(o.reserved_pusd)}</td><td class="num">${usd(o.charged_pusd)}</td><td></td><td></td></tr></tfoot></table>`)}
  </section>`
}

function integrity(view) {
  const { verification: v, results: r, anchors } = view
  const checks = (lane) => {
    const own = v.checks.filter((c) => c.lane === lane)
    return own.length ? html`<ul class="checks">${own.map((c) => html`<li>${chip(CHECK_TONE[c.status], c.status.toUpperCase())}<span class="checks__name">${c.name}</span><span class="checks__detail">${c.detail}</span></li>`)}</ul>` : html`<p class="muted">The verifier reported no check here.</p>`
  }
  const lane = (id) => {
    const [status, tone, meaning] = LANES[id][v.lanes[id]]
    return html`<section class="lane-detail" id="lane-${id}" data-status="${v.lanes[id]}" aria-labelledby="lane-${id}-title"><h2 id="lane-${id}-title">${LANES[id].title}</h2>
      <p class="question">${LANES[id].question}</p><p class="chips">${chip(tone, status)}</p><p>${meaning}</p>${checks(id)}</section>`
  }
  const pinned = anchors.bundle_sha256 || anchors.signer_pin
  const command = ['node tools/inference-lab/verify.mjs BUNDLE', `--approved-sha256 ${anchors.approved_manifest_sha256}`, anchors.bundle_sha256 && `--bundle-sha256 ${anchors.bundle_sha256}`, anchors.attestation_supplied && '--attestation ATTESTATION', anchors.signer_pin && `--pin ${anchors.signer_pin}`].filter(Boolean).join(' \\\n  ')
  return html`<h1>Evidence integrity and verification</h1>
  <p class="lede">Three questions, answered separately. A pass on one says nothing about the others.</p>
  <section class="verdict verdict--${VERDICT_TONE[v.verdict]}" aria-labelledby="verdict-title">${verdictHead(v)}</section>
  ${Object.keys(LANES).map(lane)}
  <section aria-labelledby="ops-title"><h2 id="ops-title">Runner stops</h2><p class="muted">Operational, and separate from all three questions above.</p>${v.checks.some((c) => c.lane === 'operations') ? checks('operations') : html`<p>${r ? 'No stop was recorded.' : 'Not read: the record did not reproduce.'}</p>`}</section>
  <section aria-labelledby="anchors-title"><h2 id="anchors-title">Anchors</h2>
    ${facts([
      ['Approved manifest sha256, supplied at launch', digest(anchors.approved_manifest_sha256)],
      ['Bundle sha256, supplied at launch', digest(anchors.bundle_sha256)],
      ['Bundle sha256, computed from the file', html`${digest(anchors.input_sha256)} <span class="sub">${anchors.input_bytes} bytes</span>`],
      ['Attestation file', anchors.attestation_supplied ? 'supplied' : html`<span class="muted">not supplied</span>`],
      ['Signer pin, supplied at launch', digest(anchors.signer_pin)],
      r?.attestation && ['Signer, computed from the key that verified', digest(r.attestation.signer)],
      r?.attestation && ['Signed at, recorder clock', r.attestation.signed_at],
    ])}
    <p>${pinned ? 'This viewer cannot tell where an anchor was kept. Anchors stored beside the bundle show only that the files agree with each other.' : 'Without an external bundle hash or signer pin, a rewrite that restates every dependent value would also reproduce.'}</p>
    <p><strong>What a signature shows.</strong> A valid signature shows that the recorder key signed these hashes. It does not show who holds that key, and it does not show which provider or model weights produced any response.</p>
    ${r?.attestation && html`<p class="muted">Signed statement: ${r.attestation.statement}</p>`}
  </section>
  <section aria-labelledby="cli-title"><h2 id="cli-title">Same check on the command line</h2>
    <p>This screen shows the output of the lab verifier, unchanged. Run it yourself on the same files, where BUNDLE${anchors.attestation_supplied ? ' and ATTESTATION are' : ' is'} the file named at launch:</p>
    <pre class="code">${command}</pre>
    <p>Expected: <code>${v.verdict}</code>, exit ${v.exit}.</p>
  </section>
  ${r && html`<section aria-labelledby="sources-title"><h2 id="sources-title">Scorer sources</h2>
    <p class="muted">The files whose bytes decide a score, a request body or a signature check: digest recorded in the bundle against this checkout.</p>
    ${scroll('Scorer sources', html`<table><thead><tr><th scope="col">File and recorded sha256</th><th scope="col">This checkout</th></tr></thead>
    <tbody>${r.sources.map((s) => html`<tr><th scope="row"><code>${s.path}</code><span class="sub">${digest(s.recorded)}</span></th><td>${s.recorded === s.local ? chip('pass', 'same') : chip('warn', s.local ? 'differs' : 'missing here')}</td></tr>`)}</tbody></table>`)}
  </section>`}`
}

function manifest({ results: r }) {
  const { inputs, derived } = r.manifest
  const { pilot } = inputs
  const baseline = [inputs.baseline?.commit, inputs.baseline?.label]
    .filter((value) => typeof value === 'string' && value.trim()).join(' · ') || 'not supplied'
  const settings = (record) => facts(Object.entries(record).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]))
  return html`<h1>Manifest configuration</h1>
  <p class="lede">This plan matches the digest supplied at launch. Its derived configuration reproduces in this checkout. The digest alone cannot establish who approved it.</p>
  <section aria-labelledby="identity-title"><h2 id="identity-title">Identity</h2>
    ${facts([['Pilot', inputs.name], ['Mode', pilot.mode], ['Manifest sha256', digest(r.manifest_sha256)], ['Purpose', inputs.purpose || 'not supplied'], ['Baseline', baseline], ['Batteries', pilot.batteries.join(', ')], ['Repeats', pilot.repeats], ['Planned samples', html`<a href="/samples">${derived.planned_samples.length}</a>`]])}
  </section>
  <section aria-labelledby="limits-title"><h2 id="limits-title">Limits</h2>${settings(pilot.limits)}</section>
  <section aria-labelledby="models-title"><h2 id="models-title">Models</h2>
    ${pilot.models.map((m) => html`<article class="attempt"><h3><code>${m.label}</code></h3><p class="muted">${role(m)}</p>${settings(m)}</article>`)}
  </section>
  <section aria-labelledby="corpus-title"><h2 id="corpus-title">Corpus and parser</h2>
    ${scroll('Corpus', html`<table><thead><tr><th scope="col">Battery</th><th scope="col">Version</th><th scope="col">Oracle</th><th scope="col" class="num">Tasks</th><th scope="col">Environment digest</th><th scope="col">Instructions sha256</th></tr></thead>
    <tbody>${derived.corpus.batteries.map((b) => html`<tr><th scope="row">${b.id}</th><td>${b.version}</td><td>${b.oracle_version}</td><td class="num">${b.task_ids.length}</td><td>${digest(b.env_digest)}</td><td>${digest(b.instructions_sha256)}</td></tr>`)}</tbody></table>`)}
    ${facts([['Parser', derived.corpus.parser_version], ['Output schema sha256', digest(derived.corpus.output_schema_sha256)], ['Output schema', JSON.stringify(derived.corpus.output_schema)]])}
  </section>
  <section aria-labelledby="budget-title"><h2 id="budget-title">Derived budget</h2>
    ${facts([['Admission ceiling', usd(derived.budget.ceiling_pusd)], ['Largest single reservation', usd(derived.budget.max_single_reservation_pusd)], ['Usage bound before retries', usd(derived.budget.cost_bound_if_max_tokens_holds_pusd)]])}
    ${usageBoundNote}
  </section>
  <section aria-labelledby="raw-title"><h2 id="raw-title">Full manifest</h2>
    <details><summary>Capability profiles</summary>${json(inputs.profiles)}</details>
    <details><summary>Whole manifest as JSON</summary>${json(r.manifest)}</details>
  </section>`
}

const PLAN_STATUS = {
  blocked: (p) => ['fail', `Live run blocked · ${plural(p.unresolved.length, 'unresolved check')}`],
  not_a_live_plan: () => ['neutral', 'Not a live plan · synthetic mock'],
  no_recorded_blocker: () => ['warn', 'No blocker recorded · not an approval'],
  unreadable: () => ['fail', 'Unreadable plan file'],
}
const PLAN_MEANING = {
  blocked: 'The runner refuses this plan. Each declaration below needs dated evidence for the intended account before the owner can consider a new plan, and a changed declaration is a new manifest with a new digest.',
  not_a_live_plan: 'A mock plan sends nothing, spends nothing and claims no approval.',
  no_recorded_blocker: 'This plan records no unresolved declaration. That is not an approval, and it is not evidence about an account, a model server or an installation. A live run still needs the owner to approve this exact digest.',
  unreadable: 'This file could not be read as a plan that re-derives in this checkout.',
}

function eligibility({ results: r, plans }) {
  return html`<h1>Live-run eligibility</h1>
  <section class="panel panel--withheld"><h2>This viewer cannot start a run</h2>
    <p>It has no run command, no provider credential and no network client. It reads plan files and reports what they record, with the same checks the lab runner applies before it refuses.</p>
    <p>An empty list of unresolved checks establishes neither account eligibility nor approval. Approval is the owner's decision on one exact manifest digest, recorded outside these files.</p>
  </section>
  <section aria-labelledby="loaded-title"><h2 id="loaded-title">The run on screen</h2>
    <p>${!r ? 'No verified record is loaded.' : r.kind === 'synthetic_mock' ? 'A synthetic mock run. It called no provider, spent nothing and needed no live approval.' : 'A live-mode record. Its manifest declarations are what the plan stated. They are not evidence about an account, and provider provenance is not established.'}</p>
  </section>
  <section aria-labelledby="plans-title"><h2 id="plans-title">Proposed plans</h2>
    ${plans.some((p) => !p.problem) && usageBoundNote}
    ${plans.length === 0 && html`<p>No plan files were named at launch. Pass a directory of manifests with --plans.</p>`}
    ${plans.map((p) => {
      const [tone, label] = PLAN_STATUS[p.status](p)
      return html`<article class="plan" data-plan-status="${p.status}"><h3>${p.name ?? p.file}</h3>
        <p class="chips">${chip(tone, label)}${p.is_loaded_run && chip('neutral', 'Manifest of the run on screen')}</p>
        <p>${PLAN_MEANING[p.status]}</p>
        ${facts([
          ['File', p.file], ['sha256 of the file', digest(p.sha256)], p.problem && ['Problem', p.problem],
          ...(p.problem ? [] : [['Mode', p.mode], ['Planned samples', `${p.planned}, of which ${p.planned_http} over HTTP`], ['HTTP attempts allowed', p.max_http_attempts],
            ['Admission ceiling', usd(p.ceiling_pusd)], ['Largest single reservation', usd(p.max_single_reservation_pusd)], ['Usage bound before retries', usd(p.usage_bound_pusd)],
            ['Models', p.models.map((m) => html`<span class="line"><code>${m.label}</code> ${m.provider}${m.tier && ` ${m.tier}`}</span>`)]]),
        ])}
        ${p.unresolved.length > 0 && html`<h4>Unresolved</h4><ul class="plain">${p.unresolved.map((line) => html`<li><code>${line}</code></li>`)}</ul>`}
      </article>`
    })}
  </section>`
}

const SCREENS = [
  ['/', 'Overview', overview], ['/models', 'Models and controls', models], ['/samples', 'Samples', samples], ['/attempts', 'Attempts and retries', attempts],
  ['/cost', 'Cost', cost], ['/integrity', 'Integrity', integrity], ['/manifest', 'Manifest', manifest], ['/eligibility', 'Live-run eligibility', eligibility],
]
// These screens have something to say about a file that did not reproduce. The rest show results.
const ALWAYS = ['/', '/integrity', '/eligibility']

/** The page for a URL as { status, html }. Unknown paths and unknown samples are 404. */
export function renderPage(view, url) {
  const { verification: v, results: r } = view
  const screen = SCREENS.find(([path]) => path === url.pathname)
  const body = screen
    ? (r || ALWAYS.includes(screen[0]) ? screen[2](view, url.searchParams) : html`<h1>${screen[1]}</h1>${withheld(v)}`)
    : url.pathname === '/sample' ? sample(view, url.searchParams) : null
  const title = screen ? screen[1] : body ? 'Sample' : 'Not found'
  const kind = r ? r.kind : 'unverified'
  const current = screen?.[0] ?? (body ? '/samples' : null)
  const page = html`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${title} · Origin Inference Lab</title><link rel="stylesheet" href="/app.css"><link rel="icon" href="/favicon.svg" type="image/svg+xml"></head>
<body data-evidence="${kind}"><a class="skip" href="#main">Skip to content</a>
<div class="frame">
<header class="rail">
  <p class="rail__brand"><a href="/">Origin Inference Lab</a></p>
  <p class="rail__role">Evidence viewer. Local and read-only.</p>
  <nav aria-label="Screens"><ul>${SCREENS.map(([path, label]) => html`<li><a href="${path}"${path === current && html` aria-current="page"`}>${label}</a></li>`)}</ul></nav>
  <p class="rail__note">Nothing leaves this machine. This viewer cannot start a run.</p>
</header>
<div class="stage">
  <p class="strip"><span class="strip__kind strip__kind--${kind}">${KIND[kind]}</span><span>Verifier verdict ${chip(VERDICT_TONE[v.verdict], v.verdict)}</span>${r && html`<span>Run <code>${r.run.run_id}</code></span>`}</p>
  <main id="main" tabindex="-1">${body ?? html`<h1>Not found</h1><p>No screen or sample at this address. <a href="/">Back to the overview</a>.</p>`}</main>
</div>
</div></body></html>`
  return { status: body ? 200 : 404, html: `<!doctype html>\n${page.html}` }
}
