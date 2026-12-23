import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

// Outside a git checkout the guard cannot compare with HEAD: it must still fail closed, and say
// so in one line rather than git's usage text and a stack trace.
test('outside a git checkout: exit 1 with a one-line message', () => {
  const dir = mkdtempSync(join(tmpdir(), 'preserved-'))
  try {
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(new URL('./check-preserved-files.mjs', import.meta.url), join(dir, 'scripts', 'check-preserved-files.mjs'))
    const run = spawnSync(process.execPath, [join(dir, 'scripts', 'check-preserved-files.mjs')], { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) } })
    assert.equal(run.status, 1)
    assert.equal(run.stdout, '')
    assert.match(run.stderr, /^check-preserved-files: [^\n]+\n$/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// A throwaway checkout holding the guard, one served page, one 404 page and the OG images, all
// committed; `edit` then changes the working tree before the guard runs.
const PAGE = `<!doctype html>
<html lang="en">
<head>
<title>Origin — test page</title>
<meta name="description" content="A page for the guard's test.">
<link rel="canonical" href="https://originphysicalai.com/verify">
<meta property="og:url" content="https://originphysicalai.com/verify">
<meta property="og:image" content="https://originphysicalai.com/og/verify.jpg">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"https://originphysicalai.com/verify"}</script>
</head>
<body><h1>Verify</h1><p>Body text.</p><svg role="img"><title>Figure</title></svg></body>
</html>
`
function guardIn(edit) {
  const dir = mkdtempSync(join(tmpdir(), 'preserved-'))
  try {
    const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(new URL('./check-preserved-files.mjs', import.meta.url), join(dir, 'scripts', 'check-preserved-files.mjs'))
    put('apps/origin-web/verify.html', PAGE)
    put('apps/origin-web/public/404.html', PAGE)
    put('apps/origin-web/public/og/verify.jpg', 'jpeg bytes')
    put('apps/origin-web/public/og-cover.jpg', 'jpeg bytes')
    const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, stdio: 'ignore' })
    git('init', '-q')
    git('add', '-A')
    git('commit', '-q', '-m', 'fixture')
    edit({ put, read: (path) => readFileSync(join(dir, path), 'utf8') })
    return spawnSync(process.execPath, [join(dir, 'scripts', 'check-preserved-files.mjs')], { cwd: dir, encoding: 'utf8' })
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
const changePage = (path, from, to) => ({ put, read }) => {
  const text = read(path)
  assert.ok(text.includes(from), `fixture holds ${from}`)
  put(path, text.replace(from, to))
}

test('a clean tree: exit 0', () => {
  const run = guardIn(() => {})
  assert.equal(run.status, 0, run.stderr)
})

test('a change to a page body only: exit 0', () => {
  const run = guardIn(changePage('apps/origin-web/verify.html', '<p>Body text.</p>', '<p>New body text.</p>'))
  assert.equal(run.status, 0, run.stderr)
})

// An inline SVG's <title> is body text, not the page title.
test('a change to an SVG title in the body only: exit 0', () => {
  const run = guardIn(changePage('apps/origin-web/verify.html', '<title>Figure</title>', '<title>New figure</title>'))
  assert.equal(run.status, 0, run.stderr)
})

for (const [path, field] of [['apps/origin-web/public/og/verify.jpg', 'OG image'], ['apps/origin-web/public/og-cover.jpg', 'OG image']]) {
  test(`a changed ${field} (${path}): exit 1 naming it`, () => {
    const run = guardIn(({ put }) => put(path, 'other jpeg bytes'))
    assert.equal(run.status, 1)
    assert.match(run.stderr, new RegExp(`^  ${path}$`, 'm'))
  })
}

// A file added beside the preserved ones is a change too, though git diff does not list it.
for (const path of ['apps/origin-web/public/og/new-card.jpg', 'apps/origin-web/public/trust/new-record.json']) {
  test(`an added untracked file (${path}): exit 1 naming it`, () => {
    const run = guardIn(({ put }) => put(path, 'new bytes'))
    assert.equal(run.status, 1)
    assert.match(run.stderr, new RegExp(`^  ${path}$`, 'm'))
  })
}

const HEAD_CHANGES = [
  ['<title>', '<title>Origin — test page</title>', '<title>Origin — a new title</title>'],
  ['meta description', 'content="A page for the guard\'s test."', 'content="Another description."'],
  ['canonical', '<link rel="canonical" href="https://originphysicalai.com/verify">', '<link rel="canonical" href="https://originphysicalai.com/verify/">'],
  ['og:url', '<meta property="og:url" content="https://originphysicalai.com/verify">', '<meta property="og:url" content="https://example.com/verify">'],
  ['og:image', 'content="https://originphysicalai.com/og/verify.jpg"', 'content="https://originphysicalai.com/og/other.jpg"'],
  ['twitter:card', 'content="summary_large_image"', 'content="summary"'],
  ['JSON-LD', '"@type":"WebPage"', '"@type":"AboutPage"'],
]
for (const path of ['apps/origin-web/verify.html', 'apps/origin-web/public/404.html']) {
  for (const [field, from, to] of HEAD_CHANGES) {
    test(`${path}: a changed ${field} exits 1 naming the page and the field`, () => {
      const run = guardIn(changePage(path, from, to))
      assert.equal(run.status, 1)
      assert.match(run.stderr, new RegExp(`^  ${path}: ${field}$`, 'm'))
      assert.equal(run.stderr.match(/^ {2}\S/gm).length, 1, `only that field is named:\n${run.stderr}`)
    })
  }
  test(`${path}: a removed meta description exits 1`, () => {
    const run = guardIn(changePage(path, '<meta name="description" content="A page for the guard\'s test.">\n', ''))
    assert.equal(run.status, 1)
    assert.match(run.stderr, new RegExp(`^  ${path}: meta description$`, 'm'))
  })
}

// Release 8, T2A.12. A tag inside an HTML comment is not served: commenting one out removes it,
// and a tag written inside a comment adds nothing.
for (const path of ['apps/origin-web/verify.html', 'apps/origin-web/public/404.html']) {
  for (const [field, tag] of [
    ['canonical', '<link rel="canonical" href="https://originphysicalai.com/verify">'],
    ['og:image', '<meta property="og:image" content="https://originphysicalai.com/og/verify.jpg">'],
    ['JSON-LD', '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"https://originphysicalai.com/verify"}</script>'],
  ]) {
    test(`${path}: a commented-out ${field} exits 1 naming the page and the field`, () => {
      const run = guardIn(changePage(path, tag, `<!-- ${tag} -->`))
      assert.equal(run.status, 1)
      assert.match(run.stderr, new RegExp(`^  ${path}: ${field}$`, 'm'))
      assert.equal(run.stderr.match(/^ {2}\S/gm).length, 1, `only that field is named:\n${run.stderr}`)
    })
  }
  test(`${path}: a tag written inside a new comment changes nothing: exit 0`, () => {
    const run = guardIn(changePage(path, '</head>', '<!-- <meta name="description" content="Draft."> -->\n</head>'))
    assert.equal(run.status, 0, run.stderr)
  })
}

// Unquoted attribute values are read too (HTML allows them).
const VERIFY = 'apps/origin-web/verify.html'
test('an og:image rewritten unquoted with a new value exits 1 naming og:image', () => {
  const run = guardIn(changePage(VERIFY, '<meta property="og:image" content="https://originphysicalai.com/og/verify.jpg">',
    '<meta property=og:image content=https://originphysicalai.com/og/other.jpg>'))
  assert.equal(run.status, 1)
  assert.match(run.stderr, new RegExp(`^  ${VERIFY}: og:image$`, 'm'))
  assert.equal(run.stderr.match(/^ {2}\S/gm).length, 1, run.stderr)
})
test('a canonical rewritten unquoted with a new value exits 1 naming canonical', () => {
  const run = guardIn(changePage(VERIFY, '<link rel="canonical" href="https://originphysicalai.com/verify">',
    '<link rel=canonical href=https://originphysicalai.com/other>'))
  assert.equal(run.status, 1)
  assert.match(run.stderr, new RegExp(`^  ${VERIFY}: canonical$`, 'm'))
})
test('a tag rewritten unquoted with the same value changes nothing: exit 0', () => {
  const run = guardIn(changePage(VERIFY, '<meta property="og:url" content="https://originphysicalai.com/verify">',
    '<meta property=og:url content=https://originphysicalai.com/verify>'))
  assert.equal(run.status, 0, run.stderr)
})

// A new, untracked served page: its head fields are listed for a reviewer; it fails only when
// its canonical or og:url is already another page's.
const NEW_PAGE = 'apps/origin-web/new-page.html'
test('a new page is listed with its head fields: exit 0', () => {
  const run = guardIn(({ put }) => put(NEW_PAGE, PAGE.replaceAll('https://originphysicalai.com/verify', 'https://originphysicalai.com/new-page')))
  assert.equal(run.status, 0, run.stderr)
  assert.match(run.stdout, new RegExp(`^  ${NEW_PAGE}: canonical https://originphysicalai\\.com/new-page$`, 'm'))
  assert.match(run.stdout, new RegExp(`^  ${NEW_PAGE}: <title> Origin — test page$`, 'm'))
})
test('a new page reusing another page\'s canonical exits 1 naming both', () => {
  const run = guardIn(({ put }) => put(NEW_PAGE, PAGE))
  assert.equal(run.status, 1)
  // The fixture's 404 page carries the same URLs as verify.html; git lists it first.
  assert.match(run.stderr, new RegExp(`^  ${NEW_PAGE}: canonical https://originphysicalai\\.com/verify is also apps/origin-web/public/404\\.html's$`, 'm'))
})
