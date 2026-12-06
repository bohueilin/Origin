// safeNext decides where /auth forwards after sign-in. It accepts only a path on the
// page's own origin and returns it in relative form; anything else becomes the default.
// Expectations below follow the WHATWG URL parser (the one location.assign uses).

import { describe, expect, it } from 'vitest'
import { safeNext } from './safeNext'

const ORIGIN = 'https://app.example'
const DEFAULT = '/admin'

describe('safeNext accepts paths on this origin', () => {
  it.each([
    ['/admin', '/admin'],
    ['/passport', '/passport'],
    ['/proving-ground?x=1#y', '/proving-ground?x=1#y'],
    // A same-origin absolute URL is reduced to its relative form.
    [`${ORIGIN}/passport?x=1`, '/passport?x=1'],
    ['https://user@app.example/passport', '/passport'],
    // These resolve to a path on this origin, so they are kept (as that path).
    ['/@other.example', '/@other.example'],
    ['/%2F%2Fother.example', '/%2F%2Fother.example'],
    ['%2F%2Fother.example', '/%2F%2Fother.example'],
    ['∕∕other.example', '/%E2%88%95%E2%88%95other.example'],
    ['／／other.example', '/%EF%BC%8F%EF%BC%8Fother.example'],
    // The /auth test is case-sensitive, so /AUTH is kept: it stays on this origin. Whether the
    // host serves /AUTH as the sign-in page is not checked; changing this is a decision.
    ['/AUTH', '/AUTH'],
  ])('%j -> %j', (raw, want) => {
    expect(safeNext(raw, ORIGIN)).toBe(want)
  })

  it('keeps a long same-origin path unchanged', () => {
    const long = '/' + 'a'.repeat(4999)
    expect(safeNext(long, ORIGIN)).toBe(long)
  })
})

describe('safeNext falls back to the default for everything else', () => {
  it.each([
    // other origins
    '//other.example',
    '///other.example',
    'https://other.example',
    'HtTpS://OTHER.example',
    'http:other.example',
    `${ORIGIN}@other.example`,
    // backslashes, in any position
    '/\\other.example',
    '\\\\other.example',
    `${ORIGIN}\\\\other.example`,
    '/admin/../\\other.example',
    // non-http(s) schemes
    'javascript:void(0)',
    'JaVaScRiPt:void(0)',
    'data:text/html,x',
    'DaTa:text/html,x',
    `blob:${ORIGIN}/x`,
    // control characters inside the value
    '/\t/other.example',
    '/\n/other.example',
    '/adm\tin',
    // a parsed path that begins with two slashes
    '/.//other.example',
    '/admin/..//other.example',
    // the sign-in page itself
    '/auth',
    '/auth/',
    '/auth.html',
    '/auth?next=/auth',
    '/auth.html?x=1',
    '/auth#x',
    `${ORIGIN}/auth`,
    // nothing supplied
    '',
  ])('%j', (raw) => {
    expect(safeNext(raw, ORIGIN)).toBe(DEFAULT)
  })

  it('null', () => {
    expect(safeNext(null, ORIGIN)).toBe(DEFAULT)
  })
})

describe('safeNext treats other spellings of the sign-in page as the sign-in page', () => {
  // The host serves /auth for these too, so forwarding to one would land back on it.
  // The path is decoded once, like a request path; the match stays case-sensitive.
  const ALIASES = ['/%61uth', '/a%75th', '/auth%2ehtml', '/auth//']

  it.each([ORIGIN, 'https://originphysicalai.com'])('the four host aliases fall back on %s', (origin) => {
    for (const raw of ALIASES) expect(safeNext(raw, origin), raw).toBe(DEFAULT)
  })

  it.each([
    '/auth%2Ehtml',
    '/auth%2F',
    '/%61%75%74%68',
    `${ORIGIN}/%61uth`,
    ...ALIASES.map((a) => `${a}?x=1`),
    ...ALIASES.map((a) => `${a}#y`),
  ])('%j', (raw) => {
    expect(safeNext(raw, ORIGIN)).toBe(DEFAULT)
  })

  it.each([
    ['/authors', '/authors'],
    ['/auth-help', '/auth-help'],
    ['/admin/auth', '/admin/auth'],
    ['/auth/callback', '/auth/callback'],
    ['/AUTH', '/AUTH'],
    // Returned as given: the check decodes, the result does not.
    ['/%61dmin', '/%61dmin'],
    ['/caf%C3%A9', '/caf%C3%A9'],
    // An escape that cannot be decoded cannot spell /auth either, so it is kept as today.
    ['/50%off', '/50%off'],
    // Decoded once only, so this stays a different path. Not checked on the live host.
    ['/%2561uth', '/%2561uth'],
    // Accepted before this rule and still accepted. Not checked on the live host.
    ['/auth.html/', '/auth.html/'],
  ])('%j is still accepted as %j', (raw, want) => {
    expect(safeNext(raw, ORIGIN)).toBe(want)
  })
})
