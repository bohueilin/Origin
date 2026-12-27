import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

// The one Labs measurement /trust states, as its three published files give it.
//
// The page's figures are typed into its HTML. This module computes the same figures from the
// files, so a test can require the two to agree. It also refuses a file whose meaning changed:
// an arm that is no longer the condition its name says, a count that does not add up, a
// threshold or a decision that moved. Each refusal names its reason. It is not a spec.

const RESULT = 'perceiver-gridrefs-ab-2026-08-01.json'
const PROVENANCE = 'perceiver-gridrefs-ab-2026-08-01-provenance.json'
const KEPT = 'perceiver-2026-08-04-rederivability.json'

/** Where each file is served, and the sha256 of its bytes. */
export const FILES = {
  result: { href: `/trust/${RESULT}`, sha256: '7f6afc951b218568e9cbe8372bcaed7241b318f9623b3f9d49858a8d3dd5d540' },
  provenance: { href: `/trust/${PROVENANCE}`, sha256: '5d7a560bd8c81bf4f63c6065bdd8f9089ab5aa1d6bc84e126517017a132f4be4' },
  kept: { href: `/trust/${KEPT}`, sha256: 'd8b4e309c652dbde08332c0174fbedcc9e099576ad8f2e19cb34af23a949531e' },
} as const

type Metric = 'anchorAccuracy' | 'dimsMatchRate' | 'obstaclesF1' | 'hazardsF1'
/** One arm's pooled results. `roleSupport` is how many plans each mean F1 is taken over. */
interface Overall { n: number; scored: number; unparsed: number; anchorAccuracy: number; dimsMatchRate: number; meanRoleF1: { obstacles: number; hazards: number; humanOnly: number }; roleSupport: { obstacles: number; hazards: number } }
/** One metric of a paired comparison of two arms on the same plans. */
interface Comparison { metric: string; pairs: number; wins: number; ties: number; losses: number; meanDelta: number; signTestP: number; excludedUnparsed: number }

/** The three files, as far as the page states them. */
export interface Files {
  result: {
    kind: string; date: string; bench: string; scope: string; floors: number
    arms: Record<'A0' | 'A0R' | 'A1' | 'A2', { condition: { gridRefs: boolean; variant: string }; gateVerdicts: { VOID: number }; grouped: { overall: Overall; byStyle: Record<string, unknown> } }>
    paired: { A2_vs_A1: Comparison[] }
    noiseFloor: Comparison[]
    preregistration: { stated_before_run: string; decision_rule: string; verdict: string; thresholds: Record<Metric, number>; evaluation: Record<Metric, { measured: number; bar: number; pass: boolean }> }
  }
  provenance: { companion_to: string; provenance: { model: string; temperature: number; dataset: string } }
  kept: { date: string; applies_to: string[]; statement: string }
}

/** Parses the three files, each only if its bytes are the pinned ones. */
export function parseFiles(bytes: Record<keyof Files, Uint8Array>): Files {
  const parse = (name: keyof Files) => {
    assert.equal(createHash('sha256').update(bytes[name]).digest('hex'), FILES[name].sha256, `${name}: the published file's bytes changed`)
    return JSON.parse(Buffer.from(bytes[name]).toString())
  }
  return { result: parse('result'), provenance: parse('provenance'), kept: parse('kept') }
}

/** The three arms the page shows: the condition each ran, and the name the page gives it. A1 makes
 *  the first of the page's two changes, A2 the second. `gridRefs` is two things at once: the numbers
 *  printed on the plan, and their explanation in the legend sent with it (server/floorRender.ts). */
const ARMS = [
  { arm: 'A0', name: 'A0 · no grid references', condition: { gridRefs: false, variant: 'legend' } },
  { arm: 'A1', name: 'A1 · grid references', condition: { gridRefs: true, variant: 'legend' } },
  { arm: 'A2', name: 'A2 · grid references and a counting prompt', condition: { gridRefs: true, variant: 'counting' } },
] as const
const STYLES = ['print', 'blueprint', 'sketch']
const SCOPE_START = 'Synthetic rendered plans (origin-synthetic-floors-v2), scored by the deterministic scorer.'
const STATED_BEFORE_RUN = 'Thresholds were written into the approved plan before any arm executed.'
const DECISION_RULE = 'NO-GO on fine-tuning if arm A2 (pooled n=72) meets ALL bars; GO if significant deltas but a bar missed; HOLD if deltas not significant vs the A0R noise floor.'
const VERDICT = 'NO_GO_FINE_TUNE_UNNECESSARY'
const THRESHOLDS: Record<Metric, number> = { anchorAccuracy: 0.5, dimsMatchRate: 0.8, obstaclesF1: 0.7, hazardsF1: 0.6 }
/** The page says the repeat of A0 moved each overall mean of the cell-level scores by less than this. */
const REPEAT_WITHIN = 0.01
/** Where arm A2's own results hold the value each threshold is checked against. */
const IN_A2: Record<Metric, (overall: Overall) => number> = {
  anchorAccuracy: (overall) => overall.anchorAccuracy,
  dimsMatchRate: (overall) => overall.dimsMatchRate,
  obstaclesF1: (overall) => overall.meanRoleF1.obstacles,
  hazardsF1: (overall) => overall.meanRoleF1.hazards,
}

/** A count out of a total, and the same as a percentage. */
export interface Share { fraction: string; percent: string }
/** A mean F1 score, and the number of plans it is the mean of. */
export interface Mean { f1: string; plans: number }
/** Every figure the page shows, as the page writes it. */
export interface Measurement {
  date: string; floors: number; plans: number; model: string; temperature: number
  arms: { arm: 'A0' | 'A1' | 'A2'; name: string; plans: number; scored: number; unparsed: number; exact: Share }[]
  thresholds: { anchors: string; dimensions: string; obstacles: string; hazards: string }
  a2: { dimensions: Share; obstacles: Mean; hazards: Mean }
  verdict: string
  a2AgainstA1: { pairs: number; wins: number; losses: number; ties: number; p: string }
  repeatWithin: string
  overwritten: string
}

/** The one rounding rule for a rate: a percentage to one decimal place, a whole number without one. */
const percent = (rate: number) => `${Math.round(rate * 1000) / 10}%`

/** A stored rate as "k of n". The file stores no numerator, so k must reproduce the rate. */
function share(rate: number, of: number, label: string): Share {
  assert.ok(Number.isFinite(rate), `${label}: the rate must be a finite number`)
  const k = Math.round(rate * of)
  assert.ok(Math.abs(k / of - rate) < 1e-12, `${label}: ${k}/${of} does not reproduce the stored rate`)
  return { fraction: `${k} of ${of}`, percent: percent(rate) }
}

/** One metric's entry in a paired comparison: one entry, whose counts account for every plan. */
function comparison(entries: Comparison[], metric: string, plans: number, label: string): Comparison {
  const found = entries.filter((entry) => entry.metric === metric)
  assert.equal(found.length, 1, `${label}: expected one ${metric} comparison`)
  const [entry] = found
  assert.equal(entry.wins + entry.losses + entry.ties, entry.pairs, `${label}: wins, losses and ties must add up to the pairs`)
  assert.equal(entry.pairs + entry.excludedUnparsed, plans, `${label}: pairs and excluded plans must add up to the plans`)
  return entry
}

/** Every figure the page shows, computed from the files. Throws if a file's meaning changed. */
export function measure({ result, provenance, kept }: Files): Measurement {
  // The study, and the two companions that belong to it.
  assert.equal(result.kind, 'perceiver-gridrefs-ab', 'study kind changed')
  assert.equal(result.date, '2026-08-01', 'study date changed')
  assert.equal(result.bench, 'perceiver-bench@2', 'study bench changed')
  assert.ok(result.scope.startsWith(SCOPE_START), 'study scope changed')
  assert.ok(Number.isInteger(result.floors), 'floors must be an integer')
  assert.equal(provenance.companion_to, RESULT, 'the provenance file belongs to another result')
  for (const name of [RESULT, PROVENANCE]) assert.ok(kept.applies_to.includes(name), `the retention note no longer covers ${name}`)
  assert.ok(kept.statement.includes(`overwritten by an unrelated smoke run on ${kept.date}`), 'the retention note no longer dates the overwrite')
  const model = /^(\S+) via Cerebras /.exec(provenance.provenance.model)?.[1]
  assert.ok(model, 'the provenance file no longer names the model and Cerebras')
  assert.ok(Number.isFinite(provenance.provenance.temperature), 'the temperature must be a finite number')
  assert.ok(provenance.provenance.dataset.includes(`${result.floors} floors x ${STYLES.length} styles`), 'the provenance file gives another dataset')

  // The file holds four arms. The page shows three and names the fourth, A0R, as a repeat of A0.
  assert.deepEqual(Object.keys(result.arms), ['A0', 'A0R', 'A1', 'A2'], 'the arms changed')
  assert.deepEqual(result.arms.A0R.condition, result.arms.A0.condition, 'A0R is no longer a repeat of A0')
  const plans = result.floors * STYLES.length
  const arms = ARMS.map(({ arm, name, condition }) => {
    const { condition: stored, gateVerdicts, grouped } = result.arms[arm]
    const { n, scored, unparsed, anchorAccuracy } = grouped.overall
    assert.deepEqual(stored, condition, `${arm}: condition changed`)
    assert.deepEqual(Object.keys(grouped.byStyle), STYLES, `${arm}: the styles changed`)
    assert.ok([n, scored, unparsed].every(Number.isInteger), `${arm}: plans, scored and unparsed must be integers`)
    assert.equal(n, plans, `${arm}: plans must be floors times styles`)
    assert.equal(scored + unparsed, n, `${arm}: scored + unparsed must equal plans`)
    const exact = share(anchorAccuracy, scored, arm)
    assert.equal(gateVerdicts.VOID, unparsed, `${arm}: the unparsed plans must be the ones the gate voided`)
    return { arm, name, plans: n, scored, unparsed, exact }
  })
  // The page says in words that A1 and A2 each lost one plan.
  assert.deepEqual(arms.map(({ unparsed }) => unparsed), [0, 1, 1], 'the unparsed counts changed')

  // The paired comparison the page words: the step from A1 to A2, with the p the page rounds to two
  // places.
  const step = comparison(result.paired.A2_vs_A1, 'anchorsExact', plans, 'A2 against A1')
  assert.equal(step.signTestP, 0.453125, 'A2 against A1: the stored p changed')
  // The repeat agreed with A0 on every plan about whether all three anchors were exact. Some of its
  // cell-level scores differ. By how much on each plan is lost, so the page bounds only the overall
  // means: the mean of the paired changes, and the change in the overall mean each arm stores. The
  // means of a single drawing style moved by more.
  const repeat = (metric: string) => comparison(result.noiseFloor, metric, plans, 'A0R against A0')
  assert.equal(repeat('anchorsExact').ties, plans, 'A0R against A0: the repeat no longer agrees on every plan about whether all three anchors were exact')
  const cellScores = ['obstaclesF1', 'hazardsF1', 'humanOnlyF1'].map(repeat)
  assert.deepEqual(cellScores.map(({ ties }) => plans - ties), [6, 2, 2], 'A0R against A0: the number of plans whose cell-level scores differ changed')
  const [first, again] = [result.arms.A0, result.arms.A0R].map((arm) => arm.grouped.overall.meanRoleF1)
  const moves = [...cellScores.map(({ meanDelta }) => meanDelta), again.obstacles - first.obstacles, again.hazards - first.hazards, again.humanOnly - first.humanOnly]
  assert.ok(moves.every((move) => Math.abs(move) < REPEAT_WITHIN), `A0R against A0: a mean cell-level score moved by ${REPEAT_WITHIN} or more`)

  // The thresholds, and the decision: each evaluated value is arm A2's own and meets its threshold.
  const pre = result.preregistration
  const a2 = result.arms.A2.grouped.overall
  assert.equal(pre.stated_before_run, STATED_BEFORE_RUN, 'the statement that the thresholds came first changed')
  assert.equal(pre.decision_rule, DECISION_RULE, 'the decision rule changed')
  assert.equal(pre.verdict, VERDICT, 'the verdict changed')
  assert.deepEqual(pre.thresholds, THRESHOLDS, 'the stated thresholds changed')
  assert.deepEqual(Object.keys(pre.evaluation).sort(), Object.keys(THRESHOLDS).sort(), 'the evaluated metrics changed')
  for (const metric of Object.keys(THRESHOLDS) as Metric[]) {
    const { measured, bar, pass } = pre.evaluation[metric]
    assert.equal(bar, pre.thresholds[metric], `${metric}: bar differs from the stated threshold`)
    assert.equal(measured, IN_A2[metric](a2), `${metric}: the evaluated value is not arm A2's`)
    assert.equal(pass, measured >= bar, `${metric}: pass flag disagrees with measured and bar`)
    assert.equal(pass, true, `${metric}: threshold not met`)
  }
  for (const role of ['obstacles', 'hazards'] as const) {
    const support = a2.roleSupport[role]
    assert.ok(Number.isInteger(support) && support > 0 && support <= a2.scored, `A2 ${role}: the plans behind the mean F1 must be scored plans`)
  }

  return {
    date: result.date, floors: result.floors, plans, model, temperature: provenance.provenance.temperature,
    arms,
    thresholds: { anchors: percent(pre.thresholds.anchorAccuracy), dimensions: percent(pre.thresholds.dimsMatchRate), obstacles: pre.thresholds.obstaclesF1.toFixed(2), hazards: pre.thresholds.hazardsF1.toFixed(2) },
    a2: {
      dimensions: share(a2.dimsMatchRate, a2.scored, 'A2 dimensions'),
      obstacles: { f1: a2.meanRoleF1.obstacles.toFixed(2), plans: a2.roleSupport.obstacles },
      hazards: { f1: a2.meanRoleF1.hazards.toFixed(2), plans: a2.roleSupport.hazards },
    },
    verdict: pre.verdict,
    a2AgainstA1: { pairs: step.pairs, wins: step.wins, losses: step.losses, ties: step.ties, p: step.signTestP.toFixed(2) },
    repeatWithin: String(REPEAT_WITHIN),
    overwritten: kept.date,
  }
}
