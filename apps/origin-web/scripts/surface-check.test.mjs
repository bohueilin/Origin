// Release 8, M17: the build checks fail on each regression they exist for.
//   node --test scripts/surface-check.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROVING_GROUND_MAX_BYTES, PUBLIC_ROUTES, SECURITY_POLICY, SHARED_STYLESHEETS, checkSurface, unlinkedFiles } from './surface-check.mjs'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')
const NOW = Date.parse('2026-11-30T12:00:00Z')
const DAY = 86_400_000
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 8)

/** A minimal build: the real _headers and security.txt, one clean chunk per route, versioned links,
 * and the real /trust report line. */
function fixture() {
  const dist = mkdtempSync(join(tmpdir(), 'surface-'))
  mkdirSync(join(dist, 'assets'))
  mkdirSync(join(dist, '.well-known'))
  copyFileSync(join(WEB, 'public/_headers'), join(dist, '_headers'))
  copyFileSync(join(WEB, 'public/.well-known/security.txt'), join(dist, '.well-known/security.txt'))
  copyFileSync(join(WEB, 'public/lab-shell.css'), join(dist, 'lab-shell.css'))
  writeFileSync(join(dist, 'assets/page-a1.js'), 'console.log("page")')
  const link = `<link rel="stylesheet" href="/lab-shell.css?v=${hash(join(dist, 'lab-shell.css'))}" />`
  for (const route of PUBLIC_ROUTES) writeFileSync(join(dist, `${route}.html`), `<head>${link}<script type="module" src="/assets/page-a1.js"></script></head>`)
  appendFileSync(join(dist, 'trust.html'), readFileSync(join(WEB, 'trust.html'), 'utf8').match(/<p\b[^>]*id="report-a-flaw"[^>]*>[\s\S]*?<\/p>/)[0])
  return dist
}
// The shipped Expires sits between 30 days and a year after the fixture's build date.
const expiresIn = (days) => new Date(NOW + days * DAY).toISOString()
const setExpires = (dist, iso) => {
  const path = join(dist, '.well-known/security.txt')
  writeFileSync(path, readFileSync(path, 'utf8').replace(/^Expires: .*$/m, `Expires: ${iso}`))
}

test('a clean fixture passes', () => {
  assert.deepEqual(checkSurface(fixture(), NOW), [])
})

test('a personal address in a built script fails', () => {
  const dist = fixture()
  writeFileSync(join(dist, 'assets/auth-b2.js'), 'const OWNER = "someone@gmail.com"')
  assert.match(checkSurface(dist, NOW).join('\n'), /auth-b2\.js names a @gmail\.com address/)
})

// Release 8, T2A.13: every text file is read, and any common personal mail domain is caught as a
// whole address; a bare token such as "@me" in bundled code is not an address.
test('a personal address in a page or under another personal domain fails', () => {
  let dist = fixture()
  writeFileSync(join(dist, 'trust.html'), readFileSync(join(dist, 'trust.html'), 'utf8') + '<p>someone@gmail.com</p>')
  assert.match(checkSurface(dist, NOW).join('\n'), /trust\.html names a @gmail\.com address/)
  dist = fixture()
  writeFileSync(join(dist, 'assets/page-a1.js'), 'const to = "someone@hotmail.com"')
  assert.match(checkSurface(dist, NOW).join('\n'), /assets\/page-a1\.js names a @hotmail\.com address/)
  dist = fixture()
  writeFileSync(join(dist, 'data.json'), '{"contact":"a.b+c@proton.me"}')
  assert.match(checkSurface(dist, NOW).join('\n'), /data\.json names a @proton\.me address/)
})

test('bundled tokens that are not addresses, and the site\'s own address, pass', () => {
  const dist = fixture()
  writeFileSync(join(dist, 'assets/page-a1.js'), 'x.on("@me");y["@live"];z="@media";w="security@originphysicalai.com"')
  writeFileSync(join(dist, 'logo.png'), 'binary someone@gmail.com is skipped')
  assert.deepEqual(checkSurface(dist, NOW), [])
})

test('a file no page, script or style names is listed as unlinked, as a warning only', () => {
  const dist = fixture()
  writeFileSync(join(dist, 'assets/orphan-z9.js'), 'console.log(1)')
  assert.deepEqual(checkSurface(dist, NOW), [])
  assert.ok(unlinkedFiles(dist).includes('assets/orphan-z9.js'))
  assert.ok(!unlinkedFiles(dist).includes('assets/page-a1.js'))
})

test('a public route that preloads the sign-in SDK fails', () => {
  const dist = fixture()
  writeFileSync(join(dist, 'assets/insforge-c3.js'), 'fetch(base + "/api/auth/sessions/current")')
  writeFileSync(join(dist, 'proving-ground.html'), '<link rel="modulepreload" href="/assets/insforge-c3.js">')
  assert.match(checkSurface(dist, NOW).join('\n'), /proving-ground\.html loads assets\/insforge-c3\.js/)
})

test('a /proving-ground whose initial scripts grow past the ceiling fails', () => {
  const dist = fixture()
  writeFileSync(join(dist, 'assets/big-d4.js'), 'x'.repeat(PROVING_GROUND_MAX_BYTES))
  writeFileSync(join(dist, 'proving-ground.html'), '<script type="module" src="/assets/page-a1.js"></script><link rel="modulepreload" href="/assets/big-d4.js">')
  assert.match(checkSurface(dist, NOW).join('\n'), /proving-ground\.html loads \d+ bytes of script, over 887383/)
})

test('a shared stylesheet linked without its content version fails', () => {
  const dist = fixture()
  writeFileSync(join(dist, 'foundry.html'), '<link rel="stylesheet" href="/lab-shell.css" />')
  assert.match(checkSurface(dist, NOW).join('\n'), /foundry\.html links \/lab-shell\.css with \?v=\(none\)/)
})

test('_headers gives each shared stylesheet one immutable value; a second rule fails', () => {
  const dist = fixture()
  appendFileSync(join(dist, '_headers'), '\n/*.css\n  Cache-Control: public, max-age=14400\n')
  const problems = checkSurface(dist, NOW).join('\n')
  for (const name of SHARED_STYLESHEETS) assert.match(problems, new RegExp(`/${name}\\.css Cache-Control`))
})

test('security.txt: Expires within 30 days, a year out, or a missing field fails', () => {
  let dist = fixture()
  setExpires(dist, expiresIn(29))
  assert.match(checkSurface(dist, NOW).join('\n'), /within 30 days/)
  dist = fixture()
  setExpires(dist, expiresIn(366))
  assert.match(checkSurface(dist, NOW).join('\n'), /a year or more ahead/)
  dist = fixture()
  setExpires(dist, expiresIn(200))
  assert.deepEqual(checkSurface(dist, NOW), [])
  const path = join(dist, '.well-known/security.txt')
  writeFileSync(path, readFileSync(path, 'utf8').replace(/^Canonical: .*\n/m, ''))
  assert.match(checkSurface(dist, NOW).join('\n'), /no Canonical field/)
})

// Release 8, M17.3: one role mailbox in security.txt, on /trust and in SECURITY.md, and a Policy line
// naming the repository's SECURITY.md.
const edit = (path, from, to) => writeFileSync(path, readFileSync(path, 'utf8').replace(from, to))
const PERSONAL_BOX = 'someone@originphysicalai.com'

test('security.txt without the Policy line, or with another Policy, fails', () => {
  let dist = fixture()
  edit(join(dist, '.well-known/security.txt'), /^Policy: .*\n/m, '')
  assert.match(checkSurface(dist, NOW).join('\n'), /security\.txt has no "Policy: https:\/\/github\.com\/bohueilin\/Origin\/blob\/main\/SECURITY\.md" line/)
  dist = fixture()
  edit(join(dist, '.well-known/security.txt'), SECURITY_POLICY, 'https://example.com/policy')
  assert.match(checkSurface(dist, NOW).join('\n'), /has no "Policy: /)
})

test('a non-role mailbox in security.txt, on /trust or in SECURITY.md fails', () => {
  let dist = fixture()
  edit(join(dist, '.well-known/security.txt'), 'security@', 'someone@')
  let problems = checkSurface(dist, NOW).join('\n')
  assert.match(problems, /has no "Contact: mailto:security@originphysicalai\.com" line/)
  assert.match(problems, /security\.txt names someone@originphysicalai\.com, not the role mailbox/)
  dist = fixture()
  edit(join(dist, 'trust.html'), />security@originphysicalai\.com</, `>${PERSONAL_BOX}<`)
  assert.match(checkSurface(dist, NOW).join('\n'), /the \/trust report line names someone@originphysicalai\.com, not the role mailbox/)
  dist = fixture()
  edit(join(dist, 'trust.html'), /<p\b[^>]*id="report-a-flaw"[\s\S]*$/, '')
  assert.match(checkSurface(dist, NOW).join('\n'), /trust\.html has no #report-a-flaw line/)
  const repo = mkdtempSync(join(tmpdir(), 'surface-repo-'))
  dist = fixture()
  assert.match(checkSurface(dist, NOW, repo).join('\n'), /SECURITY\.md is missing/)
  writeFileSync(join(repo, 'SECURITY.md'), readFileSync(join(WEB, '../../SECURITY.md'), 'utf8').replace('security@', 'someone@'))
  assert.match(checkSurface(dist, NOW, repo).join('\n'), /SECURITY\.md names someone@originphysicalai\.com, not the role mailbox/)
})

test('the unlinked /factoryceo files coming back fails', () => {
  const dist = fixture()
  mkdirSync(join(dist, 'factoryceo/library'), { recursive: true })
  writeFileSync(join(dist, 'factoryceo/run.json'), '{}')
  const problems = checkSurface(dist, NOW).join('\n')
  assert.match(problems, /factoryceo\/library\/ is back/)
  assert.match(problems, /factoryceo\/run\.json is back/)
})

test('css:version fails when the Labs shell or simulation workspace stylesheet changes without its links', () => {
  for (const name of ['lab-shell', 'simulation-workspace']) {
    const root = mkdtempSync(join(tmpdir(), 'cssver-'))
    mkdirSync(join(root, 'scripts'))
    mkdirSync(join(root, 'public'))
    copyFileSync(join(WEB, 'scripts/css-version-lint.mjs'), join(root, 'scripts/css-version-lint.mjs'))
    for (const sheet of SHARED_STYLESHEETS) copyFileSync(join(WEB, `public/${sheet}.css`), join(root, `public/${sheet}.css`))
    writeFileSync(join(root, 'page.html'), `<link rel="stylesheet" href="/${name}.css?v=${hash(join(root, `public/${name}.css`))}" />`)
    const lint = () => spawnSync(process.execPath, [join(root, 'scripts/css-version-lint.mjs')], { encoding: 'utf8' })
    assert.equal(lint().status, 0, `${name}: the matching link passes`)
    appendFileSync(join(root, `public/${name}.css`), '\n.changed { color: inherit; }\n')
    const after = lint()
    assert.equal(after.status, 1, `${name}: a changed stylesheet with an old link fails`)
    assert.match(after.stderr, new RegExp(`${name}\\.css needs \\?v=`))
  }
})
