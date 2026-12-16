// Route matrix over the BUILT dist/_headers (run `npm run build` first), using the small model of the
// host's rules in lib/pagesHeaders.mjs. For each of the five protected pages, in every spelling that
// can serve it or redirect to it, exactly one script policy applies, with no unsafe keyword and no
// analytics host. The host's own matching (encoded paths, detach, redirects) needs a preview deployment.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { headersFor, parseHeaders } from './lib/pagesHeaders.mjs'

const FILE = new URL('../dist/_headers', import.meta.url)
const PAGES = ['/verify', '/reference-check', '/docs', '/auth', '/passport']
const HTML_FILES = PAGES.map((page) => new URL(`..${page}.html`, import.meta.url))

// Every spelling of a page: clean, .html, trailing slash, percent-encoded (one letter, the dot, the
// slash, all letters) and upper case. The redirect targets of these forms are the clean paths, which
// are in the list; a redirect response itself carries the headers of the spelling asked for.
const encodeAll = (s) => [...s].map((c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).join('')
const spellings = (page) => [
  page, `${page}.html`, `${page}/`, `${page}.html/`,
  `/%${page.charCodeAt(1).toString(16)}${page.slice(2)}`, `${page}%2ehtml`, `${page}%2Ehtml`, `${page}%2F`,
  `/${encodeAll(page.slice(1))}`, page.toUpperCase(), `${page}//`, `/${page}`,
]

const scriptSrc = (policy) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src ')) ?? ''

function check(rules, path) {
  // The host may match the path as spelled or decoded; both must give one strict policy.
  for (const form of new Set([path, decodeURIComponent(path)])) {
    const policies = headersFor(rules, form).get('content-security-policy') ?? []
    assert.equal(policies.length, 1, `${form}: ${policies.length} policies`)
    assert.doesNotMatch(policies[0], /,/, `${form}: a second policy joined by a comma`)
    const src = scriptSrc(policies[0])
    assert.match(src, /^script-src 'self'( 'sha256-[A-Za-z0-9+/]+=*')*$/, `${form}: ${src}`)
  }
}

test('dist/_headers exists and its token was filled', () => {
  assert.ok(existsSync(FILE), 'dist/_headers is missing: run npm run build first')
  const text = readFileSync(FILE, 'utf8')
  assert.doesNotMatch(text, /\{\{/)
  assert.ok(parseHeaders(text).length < 100)
  for (const line of text.split('\n')) assert.ok(line.length < 2000, `a line is ${line.length} characters`)
})

test('each protected page, in every spelling, gets exactly one policy with no unsafe keyword for scripts', () => {
  const rules = parseHeaders(readFileSync(FILE, 'utf8'))
  for (const page of PAGES) for (const path of spellings(page)) check(rules, path)
})

test('the five pages load no analytics or tag-manager script', () => {
  for (const file of HTML_FILES) assert.doesNotMatch(readFileSync(file, 'utf8'), /googletagmanager|google-analytics|gtag\(/, file.pathname.split('/').at(-1))
})

test('/.well-known/ files are served as text', () => {
  const rules = parseHeaders(readFileSync(FILE, 'utf8'))
  assert.deepEqual(headersFor(rules, '/.well-known/security.txt').get('content-type'), ['text/plain; charset=utf-8'])
})

test('the check fails on a second policy for a page that does not detach the first', () => {
  const rules = parseHeaders(`${readFileSync(FILE, 'utf8')}\n/verify\n  Content-Security-Policy: script-src 'self'\n`)
  assert.throws(() => check(rules, '/verify'), /2 policies/)
})

test('the check fails on an unsafe keyword in a policy that detaches the first', () => {
  const rules = parseHeaders(`${readFileSync(FILE, 'utf8')}\n/auth*\n  ! Content-Security-Policy\n  Content-Security-Policy: script-src 'self' 'unsafe-inline'\n`)
  assert.throws(() => check(rules, '/auth.html'), /unsafe-inline/)
})
