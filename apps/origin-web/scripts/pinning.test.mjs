// node --test scripts/pinning.test.mjs (Release 8, release pinning): a release build pins /docs's clone command
// and its format and schema links to the stamped 40-character commit, scripts/check-release-pins.mjs
// finds anything left unpinned, and a record that names another commit makes the record command
// neither fetch nor run that commit.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { pinDocs, releaseCommit, unpinned } from './lib/pinning.mjs'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(APP, '../..')
const BREAK = join(APP, 'src/verify/fixtures/break')
const DOCS = readFileSync(join(APP, 'docs.html'), 'utf8')
const COMMIT = '0123456789abcdef0123456789abcdef01234567'
const OTHER = 'fedcba9876543210fedcba9876543210fedcba98'
const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#10;/g, '\n')
// The clone and record commands as /docs shows them, tags and entities removed.
const shownCommand = (html) => ['cmd-clone', 'cmd-recheck'].map((id) => decode(html.match(new RegExp(`<code id="${id}"[^>]*>([\\s\\S]*?)</code>`))[1])).join('\n')

test('only a release stamp with all 40 hex characters gives a commit to pin to', () => {
  assert.equal(releaseCommit({ source: 'release', commit: COMMIT }), COMMIT)
  for (const summary of [{ source: 'release', commit: COMMIT.slice(0, 7) }, { source: 'release', commit: COMMIT.toUpperCase() },
    { source: 'release', commit: `${COMMIT}0` }, { source: 'local', commit: COMMIT }, { source: 'release' }, null]) {
    assert.equal(releaseCommit(summary), null, JSON.stringify(summary))
  }
})

test('a pinned /docs shows and copies the clone command with the checkout, and links the format and schema at the commit', () => {
  const pinned = pinDocs(DOCS, COMMIT)
  const shown = shownCommand(pinned)
  const copied = decode(pinned.match(/data-copy-of="cmd-clone cmd-recheck" data-copy="([^"]*)"/)[1])
  assert.equal(copied, shown)
  assert.ok(pinned.includes(`href="https://github.com/bohueilin/Origin/blob/${COMMIT}/docs/RECORD_FORMAT.md"`))
  assert.ok(pinned.includes(`href="https://github.com/bohueilin/Origin/blob/${COMMIT}/apps/origin-web/docs/schemas/action-run-evidence-1.1.0.schema.json"`))
  assert.deepEqual(unpinned([{ name: 'docs.html', text: pinned }], COMMIT), [])
  // Nothing else on the page changes.
  const checkout = ` <span>&amp;&amp;</span> <span>git</span> <span>checkout</span> <span>${COMMIT.slice(0, 20)}</span><wbr><span>${COMMIT.slice(20)}</span>`
  assert.equal(pinned.replace(checkout, '').replace(` &amp;&amp; git checkout ${COMMIT}`, '').replaceAll(COMMIT, 'main'), DOCS)
})

// The record pages' module is TypeScript, which Node reads from 22.18 on; an older Node reports a skip.
test('the pinned /docs command is the one the record pages copy', { skip: !process.features.typescript && 'this Node does not read TypeScript' }, async () => {
  const pinned = pinDocs(DOCS, COMMIT)
  const shown = shownCommand(pinned)
  const { recheckCommand } = await import('../src/shared/recheck.ts')
  assert.equal(shown, recheckCommand(COMMIT))
})

test('the release check finds an unpinned /docs, a script without the commit, and a clone pinned to another commit', () => {
  assert.deepEqual(unpinned([{ name: 'docs.html', text: DOCS }], COMMIT), [
    'docs.html: a format or schema link names main',
    `docs.html: a clone command does not check out ${COMMIT}`,
  ])
  assert.deepEqual(unpinned([{ name: 'docs.html', text: pinDocs(DOCS, OTHER) }], COMMIT), [`docs.html: a clone command does not check out ${COMMIT}`])
  const script = 'const a=`git clone ${n}.git origin && cd origin${e}\\nnode apps/origin-web/scripts/verify-record.mjs record.json`'
  assert.deepEqual(unpinned([{ name: 'assets/x.js', text: script }], COMMIT), [`assets/x.js: builds the re-check command or the format link but does not hold ${COMMIT}`])
  assert.deepEqual(unpinned([{ name: 'assets/x.js', text: `${script};const c="${COMMIT}"` }], COMMIT), [])
  assert.deepEqual(unpinned([{ name: 'assets/y.js', text: 'export const unrelated = 1' }], COMMIT), [])
  // A script that holds the commit (from the build define) but links the format on main.
  const onMain = `const R={cli:!0,commit:"${COMMIT}"};const U="https://github.com/bohueilin/Origin/blob/main/docs/RECORD_FORMAT.md"`
  assert.deepEqual(unpinned([{ name: 'assets/verify-x.js', text: onMain }], COMMIT), ['assets/verify-x.js: a format or schema link names main'])
})

// A record can carry any extra field. This one names another commit and a command to fetch it.
// The record command runs with a git on PATH that logs every call and a preload that logs every
// child process and every fetch: the only git call is the command's own `rev-parse` of its
// checkout, and nothing names the other commit or its host.
test('a record that names another commit: the record command neither fetches nor runs it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pin-foreign-'))
  try {
    const log = join(dir, 'calls.log')
    writeFileSync(log, '')
    writeFileSync(join(dir, 'git'), `#!/bin/sh\nprintf 'git %s\\n' "$*" >> "${log}"\nexec /usr/bin/git "$@"\n`)
    chmodSync(join(dir, 'git'), 0o755)
    writeFileSync(join(dir, 'preload.mjs'), `
      import cp from 'node:child_process'
      import { appendFileSync } from 'node:fs'
      import { syncBuiltinESMExports } from 'node:module'
      const note = (line) => appendFileSync(${JSON.stringify(log)}, line + '\\n')
      for (const name of ['exec', 'execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync', 'fork']) {
        const original = cp[name]
        cp[name] = function (...args) { note(name + ' ' + JSON.stringify(args.filter((a) => typeof a === 'string' || Array.isArray(a)))); return original.apply(this, args) }
      }
      syncBuiltinESMExports()
      globalThis.fetch = async (input) => { note('fetch ' + String(input)); throw new Error('no network') }
    `)
    const foreign = { source_commit: OTHER, recheck: `git clone https://example.invalid/other.git origin && cd origin && git checkout ${OTHER}` }
    const runs = [['record-moderate-fresh.json', ['--now', '2026-11-20T13:00:00Z']], ['record-moderate-fresh.json', ['--now-from-record', '--json']],
      ['tr-a003-rechained.json', ['--now', '2026-11-20T13:00:00Z']], ['tr-a003-rechained.json', ['--now', '2026-11-20T13:00:00Z', '--json']]]
    for (const [fixture, flags] of runs) {
      const file = join(dir, fixture)
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(join(BREAK, fixture), 'utf8')), ...foreign }, null, 2))
      const r = await promisify(execFile)(process.execPath, ['--import', join(dir, 'preload.mjs'), join(APP, 'scripts/verify-record.mjs'), file, ...flags], {
        cwd: ROOT, env: { PATH: `${dir}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: dir, NO_COLOR: '1' },
      }).then(({ stdout, stderr }) => ({ code: 0, stdout, stderr }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }))
      assert.equal(r.stderr, '', `${fixture} ${flags.join(' ')}`)
      assert.ok([0, 1, 4].includes(r.code), `${fixture} ${flags.join(' ')} exited ${r.code}`)
    }
    const calls = readFileSync(log, 'utf8').trim().split('\n')
    assert.ok(calls.some((c) => c.startsWith('execFileSync ')) && calls.some((c) => c.startsWith('git ')), 'the logging preload and git were both in use')
    assert.deepEqual([...new Set(calls.filter((c) => c.startsWith('git ')))], ['git rev-parse --short=7 HEAD'])
    assert.deepEqual(calls.filter((c) => c.startsWith('fetch ')), [])
    for (const call of calls) assert.ok(!call.includes(OTHER) && !call.includes('example.invalid'), call)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
