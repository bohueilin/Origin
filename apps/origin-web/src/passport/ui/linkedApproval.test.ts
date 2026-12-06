import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { linkedApproval } from './linkedApproval'

const pending = { approval_id: 'ap-1', status: 'pending' as const, capability: 'email.send' }
const snap = (a: object) => ({ approvals: [a] }) as Parameters<typeof linkedApproval>[0]

describe('linkedApproval', () => {
  it('returns the id of a matching pending generic approval for the owner', () => {
    expect(linkedApproval(snap(pending), 'ap-1', true)).toBe('ap-1')
  })
  it('returns null for a non-owner, a missing id, a resolved approval and snaplii.purchase', () => {
    expect(linkedApproval(snap(pending), 'ap-1', false)).toBeNull()
    expect(linkedApproval(snap(pending), 'ap-2', true)).toBeNull()
    expect(linkedApproval(snap(pending), null, true)).toBeNull()
    expect(linkedApproval(null, 'ap-1', true)).toBeNull()
    expect(linkedApproval(snap({ ...pending, status: 'approved' }), 'ap-1', true)).toBeNull()
    expect(linkedApproval(snap({ ...pending, capability: 'snaplii.purchase' }), 'ap-1', true)).toBeNull()
  })
  it('selects a request that was pending before the session arrived, once the owner is known', () => {
    // The page cannot produce this order today (runs start only for the owner), so it is proven here.
    expect(linkedApproval(snap(pending), 'ap-1', false)).toBeNull()
    expect(linkedApproval(snap(pending), 'ap-1', true)).toBe('ap-1')
  })
})

describe('the /passport approve link', () => {
  it('never approves or denies from an effect', () => {
    const src = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8')
    // Each useEffect body runs up to its first `}, [` (an effect with a nested dependency list would
    // be cut short; the approve-link tests in tests/e2e/auth-denial.spec.ts are the behavioural guard).
    const effects = src.split('useEffect(').slice(1).map((s) => s.slice(0, s.indexOf('}, [')))
    expect(effects.length).toBeGreaterThan(0)
    // pp.approve / pp.deny, App's own approve / deny handlers that call them, or a click on a button.
    for (const body of effects) expect(body).not.toMatch(/\b(pp\.)?(approve|deny)\(|\.click\(/)
  })
})
