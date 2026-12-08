// node --test scripts/docs-commands.test.mjs (Release 8, T2B3.2): every command /docs shows is run
// verbatim, and every output block it prints equals a real run. The copy is the files in this
// repository's index (git ls-files --cached; untracked files are left out, so a needed file that was
// never added fails here), read from the working tree: in a clean checkout, what git archive HEAD
// gives. It sits in a temporary folder outside any checkout with no node_modules, as a fresh clone would be. Two
// network steps are stood in for, and only those: `git clone` by that copy, and `curl` to
// originphysicalai.com by a local server that answers with the headers public/_headers sets and the
// files under public/. The one normalisation is the commit on the first line of verify-record's
// output: /docs shows <commit>, and outside a checkout the command prints "unknown".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(APP, '../..')
const HTML = readFileSync(join(APP, 'docs.html'), 'utf8')
const SITE = 'https://originphysicalai.com'
const execFileP = promisify(execFile)

const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#10;/g, '\n').replace(/&amp;/g, '&')
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}(?:="([^"]*)")?[\\s>/]`)); return m ? decode(m[1] ?? '') : null }

// [id, command text, stated exit] for every element marked data-run, in page order.
const COMMANDS = [...HTML.matchAll(/(<code\b[^>]*\sdata-run\b[^>]*>)([\s\S]*?)<\/code>/g)].map(([, tag, body]) => ({ id: attr(tag, 'id'), text: decode(body), exit: Number(attr(tag, 'data-exit') ?? 0) }))
const OUTPUTS = Object.fromEntries([...HTML.matchAll(/<pre\b[^>]*\sdata-output-of="([^"]+)"[^>]*>([\s\S]*?)<\/pre>/g)].map(([, id, body]) => [id, decode(body)]))
const byId = (id) => COMMANDS.find((c) => c.id === id)

// The header names public/_headers sets for one path. Pages applies every matching rule, `*`
// matching anything (as cacheControl() in surface-check.mjs reads them).
function headersFor(path) {
  const names = []
  let applies = false
  for (const line of readFileSync(join(APP, 'public/_headers'), 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) { applies = new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(path); continue }
    if (applies) names.push(line.trim().split(':')[0])
  }
  return names
}

// The files in the index, copied as they stand; deleted ones are skipped.
function copyOfTree() {
  const dir = mkdtempSync(join(tmpdir(), 'docs-commands-'))
  const files = execFileSync('git', ['ls-files', '-z', '--cached'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean)
  for (const file of new Set(files)) {
    const [from, to] = [join(ROOT, file), join(dir, file)]
    if (!existsSync(from) || file.includes('node_modules/')) continue
    mkdirSync(dirname(to), { recursive: true })
    if (lstatSync(from).isSymbolicLink()) symlinkSync(readlinkSync(from), to) // a link stays a link, as in a clone
    else copyFileSync(from, to)
  }
  return dir
}

// Runs one command line in a shell; a non-zero exit is a result, not an error.
async function sh(command, cwd) {
  try {
    const { stdout } = await execFileP('/bin/sh', ['-c', command], { cwd, env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, NO_COLOR: '1', HOME: cwd }, maxBuffer: 1 << 24 })
    return { code: 0, stdout }
  } catch (e) {
    if (typeof e.code !== 'number') throw e
    return { code: e.code, stdout: e.stdout }
  }
}

test('/docs shows the commands this test runs, in order, and nothing else is marked to run', async () => {
  assert.deepEqual(COMMANDS.map((c) => c.id), ['cmd-clone', 'cmd-recheck', 'cmd-example', 'cmd-battery', 'cmd-shasum', 'cmd-headers', 'cmd-securitytxt'])
  // The clone and re-check lines are the block the record pages copy (a local build names no
  // commit). That module is TypeScript, which Node reads from 22.18 on.
  if (process.features.typescript) {
    const { recheckCommand } = await import('../src/shared/recheck.ts')
    assert.equal(`${byId('cmd-clone').text}\n${byId('cmd-recheck').text}`, recheckCommand(null))
  }
  // Each copy control copies exactly the commands it stands beside.
  for (const [, tag] of HTML.matchAll(/(<button\b[^>]*\sdata-copy-of="[^"]*"[^>]*>)/g)) {
    assert.equal(attr(tag, 'data-copy'), attr(tag, 'data-copy-of').split(' ').map((id) => byId(id).text).join('\n'))
  }
})

// Until the owner approves /docs's head text by name, it has a title, a description and noindex
// only: no canonical, Open Graph, Twitter or JSON-LD, and no analytics tag.
test('/docs has the smallest head: no canonical, og, twitter, JSON-LD or analytics', () => {
  const head = HTML.split('</head>')[0]
  assert.match(head, /<title>Evaluator guide \| Origin<\/title>/)
  assert.match(head, /<meta name="robots" content="noindex" \/>/)
  assert.doesNotMatch(head, /rel="canonical"|property="og:|name="twitter:|application\/ld\+json/)
  assert.doesNotMatch(HTML, /googletagmanager|gtag\(/)
  assert.equal(HTML.match(/<h1\b/g).length, 1)
})

test('the /verify link opens the committed edited fixture, and its copy is the same link on the site', () => {
  const tag = HTML.match(/<a id="verify-edited" href="([^"]+)"/)
  const fixture = JSON.parse(readFileSync(join(APP, 'src/verify/fixtures/break/record-decision-edited.json'), 'utf8'))
  // The fragment is base64url of the record's JSON (src/shared/shareLink.ts).
  assert.deepEqual(JSON.parse(Buffer.from(tag[1].replace('/verify#a=', ''), 'base64url').toString('utf8')), fixture)
  assert.ok(HTML.includes(`data-copy="${SITE}${tag[1]}"`))
})

test('every /docs command runs verbatim in a copy with no install, and every output block is a real run', { timeout: 120_000 }, async () => {
  const dir = copyOfTree()
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    const file = path === '/verify' ? join(dir, 'apps/origin-web/verify.html') : join(dir, 'apps/origin-web/public', path)
    if (!existsSync(file)) { res.writeHead(404); return res.end() }
    for (const name of headersFor(path)) res.setHeader(name, 'set by public/_headers')
    res.end(readFileSync(file))
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const local = `http://127.0.0.1:${server.address().port}`
  try {
    assert.equal(existsSync(join(dir, 'node_modules')), false)
    // record.json is the step-2 edit: the committed fixture with one decision changed, not re-signed.
    copyFileSync(join(dir, 'apps/origin-web/src/verify/fixtures/break/record-decision-edited.json'), join(dir, 'record.json'))
    const outputs = {}
    for (const { id, text, exit } of COMMANDS) {
      if (id === 'cmd-clone') continue // the copy stands in for the clone
      const r = await sh(text.replaceAll(SITE, local), dir)
      assert.equal(r.code, exit, `${text} exited ${r.code}`)
      outputs[id] = r.stdout
    }
    assert.match(outputs['cmd-recheck'], /\nVOID · /)
    for (const [id, block] of Object.entries(OUTPUTS)) {
      assert.equal(block, outputs[id].replace(/^verify-record unknown /, 'verify-record <commit> '), `output of ${id}`)
    }
    assert.deepEqual(Object.keys(OUTPUTS).sort(), ['cmd-example', 'cmd-shasum'])
    // The battery hash is the environment digest the edited record states.
    const record = JSON.parse(readFileSync(join(dir, 'record.json'), 'utf8'))
    assert.equal(outputs['cmd-shasum'].split(' ')[0], record.subject.environment_digest)
    // The header names /docs lists are the ones public/_headers sets for /verify, and the run shows them.
    const listed = [...HTML.match(/<ul data-header-names="cmd-headers">([\s\S]*?)<\/ul>/)[1].matchAll(/<code>([^<]+)<\/code>/g)].map((m) => m[1])
    assert.deepEqual(listed, headersFor('/verify'))
    for (const name of listed) assert.match(outputs['cmd-headers'], new RegExp(`^${name}:`, 'im'))
    assert.equal(outputs['cmd-securitytxt'], readFileSync(join(APP, 'public/.well-known/security.txt'), 'utf8'))
    assert.match(outputs['cmd-securitytxt'], /^Contact: /m)
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// Release 8, re-signing cases: each edit step 2 lists reads as the break fixture that makes that edit, with the
// verdict the page names and the check it says fails. Re-signing does not always give VOID.
test('step 2 names, for each edit, the verdict and failed check its break fixture gives', async () => {
  const { checkRecord, firstFailed } = await import('./verify-record.mjs')
  const FIXTURE_OF = ['record-decision-edited.json', 'record-matched-edited-resigned.json', 'record-resigned-new-key.json', 'record-policy-changed-resigned.json']
  const items = [...HTML.match(/<h2 id="step-break">[\s\S]*?<ul>([\s\S]*?)<\/ul>/)[1].matchAll(/<li><b>([^<]+)<\/b> ([A-Z]+)[;,]([^<]*)<\/li>/g)]
  assert.equal(items.length, FIXTURE_OF.length)
  assert.match(HTML, /Four edits, and what/)
  for (const [i, [, edit, verdict, rest]] of items.entries()) {
    const result = await checkRecord(readFileSync(join(APP, 'src/verify/fixtures/break', FIXTURE_OF[i])), { clock: { iso: '2026-11-20T13:00:00.000Z' } })
    assert.equal(verdict, result.verdict, edit)
    assert.equal(rest.match(/the (\w+) check fails/)?.[1] ?? null, firstFailed(result.report), edit)
  }
  assert.ok(items.some(([, edit, verdict]) => /re-sign it/.test(edit) && verdict === 'UNTRUSTED'))
})

// Battery step: what the hash shows, and what it does not.
test('step 3 says what the battery hash shows and what it does not', () => {
  const step = HTML.match(/<p>The battery is the 12 synthetic requests[^\n]*<\/p>/)[0]
  assert.match(step, /the hash equals the record's <code>subject\.environment_digest<\/code>/)
  assert.match(step, /This shows that the record names this battery\. It does not show more: hashing a downloaded file is not recomputing the record's signed canonical digest, and is not an independent check of the verifier or the oracle\./)
})
