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
