// The owner gate is the server's role answer, not an address in client code.
//
// Release 8, M17.4: the bundle used to carry the owner's personal address as the constant
// every sign-in was compared against, on the public /proving-ground route among others.
// The decision now comes from ensure_my_role(): super_admin is admitted, any other answer is
// refused, and a failed lookup neither admits nor signs out.

import { describe, expect, it } from 'vitest'
import { sessionVerdict } from '../roleStore'

// Read the sources through Vite's raw glob rather than node:fs: this file lives under
// src/, which tsconfig.app.json type-checks with browser lib and no node types.
const RAW = import.meta.glob('../**/*.{ts,tsx,mjs}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const sources = Object.entries(RAW)
  .filter(([path]) => !/\.test\.[jt]sx?$/.test(path))
  .map(([path, text]) => [path.startsWith('./') ? `auth/${path.slice(2)}` : path.replace(/^\.\.\//, ''), text] as const)

describe('the owner gate', () => {
  it('admits only a super_admin answer and refuses every other role', () => {
    expect(sessionVerdict({ ok: true, role: 'super_admin' })).toBe('live')
    expect(sessionVerdict({ ok: true, role: 'admin' })).toBe('denied')
    expect(sessionVerdict({ ok: true, role: 'user' })).toBe('denied')
  })

  it('treats a failed lookup as unconfirmed, never as admitted', () => {
    expect(sessionVerdict({ ok: false, role: 'user', error: 'Role lookup failed.' })).toBe('unconfirmed')
  })

  it('names no personal mail address in client code', () => {
    expect(sources.length).toBeGreaterThan(100)
    const holders = sources.filter(([, text]) => /@gmail\.com/i.test(text)).map(([path]) => path)
    expect(holders).toEqual([])
  })

  it('leaves the passport app no email predicate of its own', () => {
    const app = sources.find(([path]) => path === 'passport/ui/App.tsx')?.[1]
    expect(app, 'passport/ui/App.tsx must be readable').toBeTypeOf('string')
    expect(app).not.toMatch(/isOwnerEmail|OWNER_EMAIL|\.email\b[^\n]*===/)
  })
})
