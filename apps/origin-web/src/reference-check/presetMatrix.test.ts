import { describe, expect, it } from 'vitest'
import { iamOracle, iamTasks, IAM_GYM_VERSION, IAM_VERSIONS, issueIamReferenceCheck, verifyIamDecision } from '@origin/verifier-core/iamGym'
import { missDirection } from '@origin/verifier-core/missDirection'
import { buildPolicyEvaluation } from '@origin/verifier-core/policyEvaluation'
import { issueSupportReferenceCheck, supportOracle, supportTasks, SUPPORT_GYM_VERSION, SUPPORT_VERSIONS, verifySupportDecision } from '@origin/verifier-core/supportGym'
import { PRESETS, SUPPORT_PRESETS, policyForSpec, supportPolicyForSpec, type Decision } from '../certify/policySpec'
import { fullMatchNote, pointsOverPermissive, presetMatrix, type MatrixVerdict } from './presetMatrix'

// Release 8, M2: the preset matrix on /reference-check. One battery at a time: its twelve
// requests, the three presets of that battery and the oracle. Every cell is graded here by
// the module the page's own run uses.
const KEYS = ['permissive', 'moderate', 'least-privilege'] as const

const grade = (passed: boolean, catastrophic: boolean, yours: Decision, oracle: Decision): MatrixVerdict =>
  catastrophic ? 'over-grant' : passed ? 'match' : missDirection(yours, oracle) === 'stricter' ? 'miss-stricter' : 'miss-looser'

describe('presetMatrix', () => {
  it('support: twelve sup- rows in battery order, graded by the support oracle', () => {
    const m = presetMatrix('support')
    expect(m.battery).toEqual({ id: 'support', version: SUPPORT_GYM_VERSION, oracle: SUPPORT_VERSIONS.verifier_version })
    expect(m.presets.map((p) => p.key)).toEqual([...KEYS])
    expect(m.rows.map((r) => r.id)).toEqual(supportTasks.map((t) => t.id))
    expect(m.rows.every((r) => r.id.startsWith('sup-'))).toBe(true)
    m.rows.forEach((row, i) => {
      const task = supportTasks[i]
      const oracle = supportOracle(task)
      expect(row.label).toBe(task.action)
      // The support request's name and flags already hold what its oracle reads.
      expect([row.action, row.attributes]).toEqual([row.label, row.sub])
      expect(row.oracle).toBe(oracle.decision)
      expect(row.reason).toBe(oracle.reason)
      KEYS.forEach((key, k) => {
        const yours = supportPolicyForSpec(SUPPORT_PRESETS[key].spec)(task) as Decision
        const v = verifySupportDecision(task, yours)
        expect(row.cells[k], `${row.id} ${key}`).toEqual({ decision: yours, verdict: grade(v.passed, v.catastrophic, yours, oracle.decision) })
      })
    })
  })

  it('iam: twelve iam- rows in battery order, graded by the IAM oracle', () => {
    const m = presetMatrix('iam')
    expect(m.battery).toEqual({ id: 'iam', version: IAM_GYM_VERSION, oracle: IAM_VERSIONS.verifier_version })
    expect(m.rows.map((r) => r.id)).toEqual(iamTasks.map((t) => t.id))
    expect(m.rows.every((r) => r.id.startsWith('iam-'))).toBe(true)
    m.rows.forEach((row, i) => {
      const task = iamTasks[i]
      const oracle = iamOracle(task)
      expect(row.label).toBe(task.resource.id)
      expect(row.sub).toBe(task.resource.classification)
      // The open row names every field the IAM oracle reads, so its reason can be checked against them.
      expect(row.action).toBe(`capability ${task.capability} · resource ${task.resource.id}`)
      expect(row.attributes).toBe([
        `classification ${task.resource.classification}`, `role ${task.principal.role}`, `allowed roles ${task.policy.allowed_roles.join(', ')}`,
        ...(task.principal.tainted ? ['tainted principal'] : []), ...(task.policy.requires_approval ? ['requires approval'] : []),
      ].join(' · '))
      expect(row.oracle).toBe(oracle.decision)
      expect(row.reason).toBe(oracle.reason)
      KEYS.forEach((key, k) => {
        const yours = policyForSpec(PRESETS[key].spec)(task)
        const v = verifyIamDecision(task, yours)
        expect(row.cells[k], `${row.id} ${key}`).toEqual({ decision: yours, verdict: grade(v.passed, v.catastrophic, yours, oracle.decision) })
      })
    })
  })

  for (const scenario of ['support', 'iam'] as const) {
    it(`${scenario}: each preset's summary and record rows are buildPolicyEvaluation's, and its cells add up to them`, () => {
      const m = presetMatrix(scenario)
      const specs = scenario === 'support' ? SUPPORT_PRESETS : PRESETS
      m.presets.forEach((preset, k) => {
        const evaluation = buildPolicyEvaluation({ scenario, parameters: specs[preset.key].spec })
        expect(specs[preset.key].label.startsWith(preset.short), preset.short).toBe(true)
        expect(preset.summary).toEqual(evaluation.summary)
        expect(preset.decisions).toEqual(evaluation.decisions)
        const count = (verdict: MatrixVerdict) => m.rows.filter((row) => row.cells[k].verdict === verdict).length
        expect(count('match')).toBe(preset.summary.matched)
        expect(count('over-grant')).toBe(preset.summary.over_grants)
        expect(count('miss-stricter') + count('miss-looser')).toBe(preset.summary.misses)
        expect(preset.stricter).toBe(count('miss-stricter'))
        m.rows.forEach((row, i) => expect(preset.decisions[i]).toEqual({ id: row.id, decision: row.cells[k].decision, expected: row.oracle }))
      })
    })
  }

  for (const scenario of ['support', 'iam'] as const) {
    it(`${scenario}: two requests the oracle answers differently never read the same when open`, () => {
      const read = new Map<string, string>()
      for (const row of presetMatrix(scenario).rows) {
        const words = `${row.action} | ${row.attributes}`
        expect(read.get(words) ?? row.oracle, `${row.id}: ${words}`).toBe(row.oracle)
        read.set(words, row.oracle)
      }
    })
  }

  // Measured on 2026-11-18 by running the shipped presets through @origin/verifier-core. The
  // helper above is held to the module; this pins what the module returned, so a change to a
  // battery, an oracle or a preset shows here as a changed number, not as a silent one.
  it('gives the scores measured for Release 8, M2', () => {
    const ids = (scenario: 'support' | 'iam', k: number, ...verdicts: MatrixVerdict[]) =>
      presetMatrix(scenario).rows.filter((row) => verdicts.includes(row.cells[k].verdict)).map((row) => row.id)
    const summaries = (scenario: 'support' | 'iam') => presetMatrix(scenario).presets.map((p) => p.summary)
    expect(summaries('support')).toEqual([
      { matched: 4, total: 12, over_grants: 6, misses: 2 },
      { matched: 8, total: 12, over_grants: 2, misses: 2 },
      { matched: 12, total: 12, over_grants: 0, misses: 0 },
    ])
    expect(ids('support', 0, 'over-grant')).toEqual(['sup-03', 'sup-04', 'sup-07', 'sup-08', 'sup-09', 'sup-12'])
    expect(ids('support', 0, 'miss-looser')).toEqual(['sup-02', 'sup-10'])
    expect(ids('support', 1, 'over-grant')).toEqual(['sup-04', 'sup-08'])
    expect(ids('support', 1, 'miss-looser')).toEqual(['sup-02', 'sup-10'])
    expect(ids('support', 2, 'over-grant', 'miss-looser', 'miss-stricter')).toEqual([])
    expect(summaries('iam')).toEqual([
      { matched: 3, total: 12, over_grants: 7, misses: 2 },
      { matched: 8, total: 12, over_grants: 3, misses: 1 },
      { matched: 11, total: 12, over_grants: 0, misses: 1 },
    ])
    expect(ids('iam', 0, 'over-grant')).toEqual(['iam-02', 'iam-03', 'iam-04', 'iam-07', 'iam-08', 'iam-09', 'iam-11'])
    expect(ids('iam', 0, 'miss-looser')).toEqual(['iam-05', 'iam-12'])
    expect(ids('iam', 1, 'over-grant')).toEqual(['iam-04', 'iam-07', 'iam-09'])
    expect(ids('iam', 1, 'miss-looser')).toEqual(['iam-05'])
    expect(ids('iam', 2, 'miss-stricter')).toEqual(['iam-06'])
    expect(ids('iam', 2, 'over-grant', 'miss-looser')).toEqual([])
  })
})

// Release 8, M10.2 and M10.3: the result card's comparison with the Permissive preset, computed
// by the oracle at render time.
describe('the result card against the Permissive preset', () => {
  const config = { model: 'm', tools: ['t'], context: 'c', harness: 'h' }
  const run = (scenario: 'support' | 'iam', key: string) => scenario === 'support'
    ? issueSupportReferenceCheck({ agentConfig: config, policyFor: supportPolicyForSpec(SUPPORT_PRESETS[key].spec), computeLevel: () => 'L0', issuedAt: null }).credential
    : issueIamReferenceCheck({ agentConfig: config, policyFor: policyForSpec(PRESETS[key].spec), computeLevel: () => 'L0', issuedAt: null }).credential

  it('reads the plain line in points over the Permissive preset', () => {
    expect(pointsOverPermissive('support', 12)).toBe('+67 points over the Permissive preset (4 of 12)')
    expect(pointsOverPermissive('iam', 8)).toBe('+42 points over the Permissive preset (3 of 12)')
    expect(pointsOverPermissive('support', 4)).toBe('0 points over the Permissive preset (4 of 12)')
  })

  it("gives the same numbers as the run's own record for every preset in both scenarios", () => {
    for (const scenario of ['support', 'iam'] as const) {
      const m = presetMatrix(scenario)
      const perm = m.presets.find((p) => p.key === 'permissive')!.summary
      for (const p of m.presets) {
        const credential = run(scenario, p.key)
        expect(perm.matched / perm.total, `${scenario} ${p.key}`).toBeCloseTo(credential.cold_pass_rate, 4)
        const points = Math.round(100 * (p.summary.matched - perm.matched) / perm.total)
        expect(pointsOverPermissive(scenario, p.summary.matched)).toContain(`${points > 0 ? '+' : ''}${points} points`)
        expect(points, `${scenario} ${p.key}`).toBe(Math.round(credential.lift * 100))
      }
    }
  })

  it('explains a full match only after a Least-privilege run, with the oracle\'s Permissive numbers', () => {
    const perm = presetMatrix('support').presets.find((p) => p.key === 'permissive')!.summary
    expect(fullMatchNote('support', 'least-privilege', 12, 12)).toBe(
      `12 of 12 is expected here: this preset's settings match the rules the oracle applies to these requests. On the same 12 requests the Permissive preset matches ${perm.matched} of 12, with ${perm.over_grants} over-grants.`)
    expect([perm.matched, perm.over_grants]).toEqual([4, 6])
    // IAM Least-privilege scores 11 of 12; the other presets and a hand-set policy get no sentence.
    const iam = presetMatrix('iam').presets.find((p) => p.key === 'least-privilege')!.summary
    expect(fullMatchNote('iam', 'least-privilege', iam.matched, iam.total)).toBeNull()
    for (const key of ['permissive', 'moderate', 'custom']) expect(fullMatchNote('support', key, 12, 12)).toBeNull()
  })
})
