#!/usr/bin/env node
// surface-check — what a security reviewer reads in the built site, checked after `vite build`
// (Release 8, M17). Fails when:
//   - a built text file (page, script, style, data) names an address at a common personal mail domain;
//   - a public route loads or preloads a chunk holding the sign-in SDK (its /api/auth/ endpoints);
//   - /proving-ground's initial scripts exceed PROVING_GROUND_MAX_BYTES;
//   - a stylesheet from the public folder is linked without ?v= equal to its content hash;
//   - _headers gives a shared stylesheet anything but one immutable Cache-Control, or SVG no 30-day rule;
//   - /.well-known/security.txt lacks a field, or its Expires is within 30 days or over a year out;
//   - security.txt, the /trust report line or the repository's SECURITY.md names an address other
//     than the role mailbox, or security.txt's Policy is not the repository's SECURITY.md;
//   - the unlinked /factoryceo run and per-floor files are back.
//
// It also lists, as warnings only, files no page, script or style names (keeping or removing them
// is the owner's call).
//
//   node scripts/surface-check.mjs [distDir]
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PUBLIC_ROUTES = ['index', 'verify', 'reference-check', 'over-grant', 'security', 'proving-ground', 'operations', 'simulation', 'proof', 'reference-check-vs-runtime', 'trust', 'labs', 'brief', 'app', 'capture', 'foundry']
export const SHARED_STYLESHEETS = ['home', 'cinematic', 'editorial', 'lab-shell', 'simulation-workspace']
const IMMUTABLE = 'public, max-age=31536000, immutable'
// M17.4's acceptance: the signed-out /proving-ground sheds at least 190,000 script bytes. Its
// HTML referenced 1,077,383 bytes of script before the sign-in SDK left it, so 887,383 is the most.
export const PROVING_GROUND_MAX_BYTES = 1_077_383 - 190_000
const DAY = 86_400_000
export const SECURITY_MAILBOX = 'security@originphysicalai.com'
export const SECURITY_POLICY = 'https://github.com/bohueilin/Origin/blob/main/SECURITY.md'
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/gi
/** Problems when `text` names no address, or one that is not the role mailbox. */
const mailboxProblems = (where, text) => {
  const found = text.match(ADDRESS) ?? []
  if (!found.length) return [`${where} names no report address`]
  return [...new Set(found.filter((a) => a.toLowerCase() !== SECURITY_MAILBOX))].map((a) => `${where} names ${a}, not the role mailbox ${SECURITY_MAILBOX}`)
}
const REMOVED = ['baseline', 'continual', 'run', 'rl_curve', 'hud_rl_curve', 'isaac_tasks'].map((n) => `factoryceo/${n}.json`)

// Text files are read; images, fonts, video and other binaries are skipped.
const TEXT = /\.(html|js|css|json|txt|xml|webmanifest)$/i
// Whole addresses only, so bundled code with a bare "@me" or "@live" token does not match. The
// local part is checked by one character before the @, which keeps the search linear on long files.
const PERSONAL = /(?<=[A-Za-z0-9._%+-])@(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|mac|proton|protonmail|gmx|aol|yandex|qq|163)\.[a-z]{2,}\b/i
const textFiles = (dist) => readdirSync(dist, { recursive: true }).map(String).filter((f) => TEXT.test(f) && statSync(join(dist, f)).isFile())

/** Files under dist that no text file names (by file name), other than pages and host files. */
export function unlinkedFiles(dist) {
  const texts = textFiles(dist).map((f) => [f, readFileSync(join(dist, f), 'utf8')])
  return readdirSync(dist, { recursive: true }).map(String)
    .filter((f) => statSync(join(dist, f)).isFile() && !/\.html$/i.test(f) && !/^(_headers|_redirects|_routes\.json|robots\.txt|sitemap\.xml|\.well-known\/)/.test(f))
    .filter((f) => { const name = f.split('/').pop(); return !texts.some(([g, text]) => g !== f && text.includes(name)) })
}

/** Cache-Control values _headers gives a path: Pages applies every matching rule, `*` matching anything. */
export function cacheControl(headers, path) {
  const values = []
  let match = false
  for (const line of headers.split('\n')) {
    if (/^\S/.test(line) && !line.startsWith('#')) {
      const rule = line.trim()
      match = new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(path)
    } else if (match) {
      const header = line.trim().match(/^Cache-Control:\s*(.+)$/i)
      if (header) values.push(header[1].trim())
    }
  }
  return values
}

export function checkSurface(dist, now = Date.now(), repo = REPO) {
  const problems = []
  const read = (rel) => readFileSync(join(dist, rel), 'utf8')
  for (const file of textFiles(dist)) {
    const address = read(file).match(PERSONAL)
    if (address) problems.push(`${file} names a ${address[0].toLowerCase()} address`)
  }

  for (const route of PUBLIC_ROUTES) {
    if (!existsSync(join(dist, `${route}.html`))) { problems.push(`${route}.html is missing from the build`); continue }
    const html = read(`${route}.html`)
    const srcs = new Set([...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]))
    for (const src of srcs) {
      if (read(src).includes('/api/auth/')) problems.push(`${route}.html loads ${src}, which holds the sign-in SDK`)
    }
    if (route === 'proving-ground') {
      const bytes = [...srcs].reduce((sum, src) => sum + statSync(join(dist, src)).size, 0)
      if (bytes > PROVING_GROUND_MAX_BYTES) problems.push(`proving-ground.html loads ${bytes} bytes of script, over ${PROVING_GROUND_MAX_BYTES}`)
    }
  }

  const pages = readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('.html'))
  for (const page of pages) {
    for (const [tag] of read(page).matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)) {
      const href = tag.match(/href="\/([^"?]+\.css)(?:\?v=([^"]*))?"/)
      if (!href || href[1].startsWith('assets/')) continue
      const want = createHash('sha256').update(readFileSync(join(dist, href[1]))).digest('hex').slice(0, 8)
      if (href[2] !== want) problems.push(`${page} links /${href[1]} with ?v=${href[2] ?? '(none)'}, not ?v=${want}`)
    }
  }

  const headers = existsSync(join(dist, '_headers')) ? read('_headers') : ''
  for (const name of SHARED_STYLESHEETS) {
    const values = cacheControl(headers, `/${name}.css`)
    if (values.length !== 1 || values[0] !== IMMUTABLE) problems.push(`_headers gives /${name}.css Cache-Control ${JSON.stringify(values)}, not one "${IMMUTABLE}"`)
  }
  const svg = cacheControl(headers, '/brand/origin-mark-2026-09-28.svg')
  if (svg.length !== 1 || svg[0] !== 'public, max-age=2592000') problems.push(`_headers gives SVG Cache-Control ${JSON.stringify(svg)}`)

  const txt = existsSync(join(dist, '.well-known/security.txt')) ? read('.well-known/security.txt') : ''
  if (!txt) problems.push('.well-known/security.txt is missing')
  else {
    for (const field of ['Contact', 'Expires', 'Canonical', 'Preferred-Languages']) {
      if (!new RegExp(`^${field}: \\S`, 'm').test(txt)) problems.push(`security.txt has no ${field} field`)
    }
    const lines = txt.split(/\r?\n/)
    if (!lines.includes(`Policy: ${SECURITY_POLICY}`)) problems.push(`security.txt has no "Policy: ${SECURITY_POLICY}" line`)
    if (!lines.includes(`Contact: mailto:${SECURITY_MAILBOX}`)) problems.push(`security.txt has no "Contact: mailto:${SECURITY_MAILBOX}" line`)
    problems.push(...mailboxProblems('security.txt', txt))
    const expires = Date.parse(txt.match(/^Expires: (\S+)/m)?.[1] ?? '')
    if (!(expires - now > 30 * DAY)) problems.push(`security.txt Expires is within 30 days of this build (or unreadable); move it forward, under a year out`)
    if (expires - now >= 365 * DAY) problems.push('security.txt Expires is a year or more ahead; keep it under 12 months')
  }

  const flaw = existsSync(join(dist, 'trust.html')) ? read('trust.html').match(/<p\b[^>]*id="report-a-flaw"[^>]*>([\s\S]*?)<\/p>/) : null
  if (!flaw) problems.push('trust.html has no #report-a-flaw line')
  else problems.push(...mailboxProblems('the /trust report line', flaw[1]))
  const securityMd = join(repo, 'SECURITY.md')
  if (!existsSync(securityMd)) problems.push('SECURITY.md is missing from the repository root')
  else problems.push(...mailboxProblems('SECURITY.md', readFileSync(securityMd, 'utf8')))

  if (existsSync(join(dist, 'factoryceo/library'))) problems.push('factoryceo/library/ is back in the build')
  for (const rel of REMOVED) if (existsSync(join(dist, rel))) problems.push(`${rel} is back in the build`)
  return problems
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'))
  if (!existsSync(dist)) { console.error(`surface-check: no build at ${dist}; run npm run build first`); process.exit(1) }
  const problems = checkSurface(dist)
  if (problems.length) {
    console.error(`surface-check: FAIL — ${problems.length} problem(s):`)
    for (const p of problems) console.error(`  ✗ ${p}`)
    process.exit(1)
  }
  const unlinked = unlinkedFiles(dist)
  if (unlinked.length) {
    console.log(`surface-check: warning — ${unlinked.length} file(s) in the build that no page, script or style names:`)
    for (const f of unlinked) console.log(`  ! ${f}`)
  }
  console.log(`surface-check: clean — ${PUBLIC_ROUTES.length} public routes, ${SHARED_STYLESHEETS.length} shared stylesheets, security.txt and the role mailbox, no personal address or SDK on a public route`)
}
