import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Release 8, T2A.11: in a build, Vite wraps import() in a preload of the chunk's stylesheet, and a
// failed stylesheet rejects outside a .then() attached to import(). The dev server cannot show that
// (the e2e passes on both shapes), so the shape of the lazy factory is checked here.
describe('the /admin workspace import', () => {
  it('awaits import("./AccountSettings") inside a try, with no .then on the import', () => {
    const src = readFileSync(new URL('./AdminPortal.tsx', import.meta.url), 'utf8')
    const factory = src.slice(src.indexOf('const AccountSettings = lazy('), src.indexOf('export function AdminPortal'))
    expect(factory).toMatch(/try\s*\{[\s\S]*?await import\('\.\/AccountSettings'\)[\s\S]*?\}\s*catch/)
    expect(factory).not.toMatch(/import\('\.\/AccountSettings'\)\s*\.then\(/)
  })
})
