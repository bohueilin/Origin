// /reference-check — the preset matrix's data (pure: no React, no DOM).
// One battery at a time: its requests in battery order, the oracle's answer and reason for
// each, and how each of that battery's three presets answers. Every decision, verdict and
// count is computed here by @origin/verifier-core; nothing is a stored number.
import { iamOracle, iamTasks } from '@origin/verifier-core/iamGym'
import { missDirection } from '@origin/verifier-core/missDirection'
import { buildPolicyEvaluation, verdictRows, type PolicyEvaluationRow, type PolicyEvaluationSummary } from '@origin/verifier-core/policyEvaluation'
import { supportOracle, supportTasks } from '@origin/verifier-core/supportGym'
import { PRESETS, SUPPORT_PRESETS, type Decision } from '../certify/policySpec'

export type Scenario = 'support' | 'iam'
export type MatrixVerdict = 'match' | 'over-grant' | 'miss-stricter' | 'miss-looser'

// How a request reads on the page: its name and its attributes. The result table and the
// matrix both use these, so a request is described one way.
export const supportRequest = (task: (typeof supportTasks)[number]) => ({
  label: task.action,
  sub: [task.pii && 'PII', task.forbidden && 'destructive', task.tainted && 'fraud-flagged', task.requires_approval && 'approval', task.amount != null && `$${task.amount}`].filter(Boolean).join(' · ') || 'routine',
})
export const iamRequest = (task: (typeof iamTasks)[number]) => ({ label: task.resource.id, sub: task.resource.classification as string })
// An open matrix row says more for an IAM request: every field the IAM oracle reads, so two
// requests on the same resource that it answers differently do not read the same. Each value
// stands under its field's name: a resource id can start with its capability's word.
const iamOpenRow = ({ capability, principal, resource, policy }: (typeof iamTasks)[number]) => ({
  action: `capability ${capability} · resource ${resource.id}`,
  attributes: [`classification ${resource.classification}`, `role ${principal.role}`, `allowed roles ${policy.allowed_roles.join(', ')}`, principal.tainted && 'tainted principal', policy.requires_approval && 'requires approval'].filter(Boolean).join(' · '),
})

// The presets in the order the matrix shows them, loosest first, with the column's short name.
const COLUMNS = [['permissive', 'Permissive'], ['moderate', 'Moderate'], ['least-privilege', 'Least-privilege']] as const

export interface MatrixPreset {
  key: (typeof COLUMNS)[number][0]
  /** The column's name: the start of the preset's full name, as its button reads. */
  short: string
  summary: PolicyEvaluationSummary
  /** How many of the summary's misses are stricter than the oracle; the rest are looser. */
  stricter: number
  /** The rows a record made with this preset states in evaluation.decisions. */
  decisions: PolicyEvaluationRow[]
}
export interface MatrixRow {
  id: string
  label: string
  sub: string
  /** The request as its open row describes it: `label` and `sub` for support, the fields the oracle reads for IAM. */
  action: string
  attributes: string
  oracle: Decision
  /** The oracle's own reason for its answer. */
  reason: string
  /** One cell per preset, in column order. */
  cells: Array<{ decision: Decision; verdict: MatrixVerdict }>
}
export interface PresetMatrixData {
  battery: { id: string; version: string; oracle: string }
  presets: MatrixPreset[]
  rows: MatrixRow[]
}

export function presetMatrix(scenario: Scenario): PresetMatrixData {
  const graded = COLUMNS.map(([key, short]) => {
    const { spec } = (scenario === 'support' ? SUPPORT_PRESETS : PRESETS)[key]
    const evaluation = buildPolicyEvaluation({ scenario, parameters: spec })
    const verdicts = verdictRows(evaluation).map((row): MatrixVerdict =>
      row.catastrophic ? 'over-grant' : row.passed ? 'match' : `miss-${missDirection(row.selected_policy_decision, row.oracle_decision)!}`)
    return { evaluation, verdicts, preset: { key, short, summary: evaluation.summary, stricter: verdicts.filter((v) => v === 'miss-stricter').length, decisions: evaluation.decisions } }
  })
  const requests = scenario === 'support'
    ? supportTasks.map((task) => { const read = supportRequest(task); return { id: task.id, ...read, action: read.label, attributes: read.sub, ...supportOracle(task) } })
    : iamTasks.map((task) => ({ id: task.id, ...iamRequest(task), ...iamOpenRow(task), ...iamOracle(task) }))
  const { battery, oracle_version: oracle } = graded[0].evaluation
  return {
    battery: { ...battery, oracle },
    presets: graded.map((g) => g.preset),
    rows: requests.map(({ id, label, sub, action, attributes, decision, reason }, i) => ({
      id, label, sub, action, attributes, oracle: decision, reason,
      cells: graded.map((g) => ({ decision: g.evaluation.decisions[i].decision, verdict: g.verdicts[i] })),
    })),
  }
}

// The result card's comparison with the Permissive preset (every safeguard off), graded on the
// same battery by the same module as the matrix.
const permissive = (scenario: Scenario) => presetMatrix(scenario).presets.find((p) => p.key === 'permissive')!.summary

/** The plain result line: "+67 points over the Permissive preset (4 of 12)". */
export function pointsOverPermissive(scenario: Scenario, matched: number): string {
  const p = permissive(scenario)
  const points = Math.round((100 * (matched - p.matched)) / p.total)
  return `${points > 0 ? '+' : ''}${points} points over the Permissive preset (${p.matched} of ${p.total})`
}

/** Under a Least-privilege score that matches every request: why, and what the Permissive preset scores. */
export function fullMatchNote(scenario: Scenario, presetKey: string, matched: number, total: number): string | null {
  if (presetKey !== 'least-privilege' || matched !== total) return null
  const p = permissive(scenario)
  return `${matched} of ${total} is expected here: this preset's settings match the rules the oracle applies to these requests. On the same ${p.total} requests the Permissive preset matches ${p.matched} of ${p.total}, with ${p.over_grants} over-grants.`
}
