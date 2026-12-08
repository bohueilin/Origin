// node --test scripts/verify-record-runtime.test.mjs: what verify-record needs from the Node it runs
// on. The resolve hook (package boundary, traversal, pass-through), the capability check, a clone
// with no install run from another folder, and an import that must not install the hook. No test
// here skips, and no child process runs with warnings suppressed: npm run record:runtime runs this
// file on each Node a CI matrix names (scripts/record-runtime.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { resolve as workspaceResolve } from './lib/workspace-resolve.mjs'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(APP, '../..')
const CLI = join(APP, 'scripts/verify-record.mjs')
const MANIFEST = JSON.parse(readFileSync(join(APP, 'src/verify/fixtures/break/manifest.json'), 'utf8'))
const PACKAGES = pathToFileURL(join(ROOT, 'packages')).href + '/'
const MISSING_API = 'verify-record needs module.registerHooks, which this Node does not provide.\n'

// Children get no NODE_NO_WARNINGS and no NODE_OPTIONS, so nothing hides a warning on stderr.
const { NODE_NO_WARNINGS, NODE_OPTIONS, ...ENV } = process.env
const execFileP = promisify(execFile)
async function run(args, { cwd = ROOT } = {}) {
  try {
    const { stdout, stderr } = await execFileP(process.execPath, args, { cwd, env: { ...ENV, NO_COLOR: '1' }, maxBuffer: 1 << 24 })
    return { code: 0, stdout, stderr }
  } catch (e) {
    if (typeof e.code !== 'number') throw e
    return { code: e.code, stdout: e.stdout, stderr: e.stderr }
  }
}
const firstFailed = (report) => report.failed?.check ?? report.lines?.find((line) => line.tone === 'bad')?.label ?? null
// A preload module, written to a scratch folder, that runs before the CLI.
async function withPreload(source, body) {
  const dir = mkdtempSync(join(tmpdir(), 'verify-record-runtime-'))
  try {
    writeFileSync(join(dir, 'preload.mjs'), source)
    return await body(join(dir, 'preload.mjs'), dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('the hook maps each workspace name to a file inside its own package', () => {
  const next = () => assert.fail('a workspace name must not reach the default resolver')
  for (const [specifier, file] of [['@origin/evidence/env-evidence', 'evidence/env-evidence.mjs'], ['@origin/verifier-core/supportGym', 'verifier-core/supportGym.mjs'], ['@origin/evidence/nope', 'evidence/nope.mjs']]) {
    assert.deepEqual(workspaceResolve(specifier, {}, next), { url: PACKAGES + file, shortCircuit: true }, specifier)
  }
  // Dots and encoded characters stay inside the package: the file name ends in .mjs, in packages/evidence/.
  for (const specifier of ['@origin/evidence/..', '@origin/evidence/%2e%2e', '@origin/evidence/..%2f..%2fsecret', '@origin/verifier-core/.']) {
    const { url } = workspaceResolve(specifier, {}, next)
    assert.ok(url.startsWith(`${PACKAGES}${specifier.split('/')[1]}/`), specifier)
    assert.doesNotMatch(url.slice(PACKAGES.length), /\/.*\//, specifier)
  }
})

test('the hook refuses a workspace name that would resolve outside its package', () => {
  const next = () => assert.fail('a refused name must not reach the default resolver')
  for (const specifier of ['@origin/evidence/..\\..\\secret', '@origin/evidence/..\\x', '@origin/verifier-core/\\x']) {
    const pkg = specifier.split('/')[1]
    assert.throws(() => workspaceResolve(specifier, {}, next), { message: `refused ${specifier}: it resolves outside packages/${pkg}/` }, specifier)
  }
})

test('the hook passes every other specifier to the next resolver unchanged', () => {
  const context = { conditions: ['node', 'import'], parentURL: pathToFileURL(CLI).href }
  for (const specifier of ['node:crypto', './lib/verdictTerms.mjs', pathToFileURL(CLI).href, 'react', '@origin/janus/x', '@origin/evidence/a/b', '@origin/evidence']) {
    const seen = []
    const result = workspaceResolve(specifier, context, (s, c) => (seen.push([s, c]), { url: 'next:' + s }))
    assert.deepEqual(result, { url: 'next:' + specifier }, specifier)
    assert.equal(seen.length, 1, specifier)
    assert.equal(seen[0][0], specifier, specifier)
    assert.equal(seen[0][1], context, specifier)
  }
})

test('without module.registerHooks the CLI prints one line about that API and exits 64', async () => {
  await withPreload("import module from 'node:module'\ndelete module.registerHooks\n", async (preload) => {
    const r = await run(['--import', preload, CLI, join(APP, 'src/verify/fixtures/break/record-moderate-fresh.json')])
    assert.deepEqual([r.code, r.stdout, r.stderr], [64, '', MISSING_API])
    assert.doesNotMatch(r.stderr, /older|newer|too old|version/i)
  })
})

test('without module.register the CLI runs as usual: that API is not what it needs', async () => {
  await withPreload("import module from 'node:module'\ndelete module.register\n", async (preload) => {
    const r = await run(['--import', preload, CLI, join(APP, 'src/verify/fixtures/break/record-moderate-fresh.json'), '--now', '2026-11-20T13:00:00Z'])
    assert.equal(r.stderr, '')
    assert.equal(r.code, 4)
    assert.match(r.stdout, /\nUNTRUSTED · /)
  })
})

test('importing the CLI as a module installs no hook; running it installs one', async () => {
  const count = "import module from 'node:module'\nconst own = module.registerHooks\nglobalThis.hooks = 0\nmodule.registerHooks = (h) => (globalThis.hooks++, own(h))\nprocess.on('exit', () => process.stderr.write(`hooks ${globalThis.hooks}\\n`))\n"
  await withPreload(count, async (preload, dir) => {
    writeFileSync(join(dir, 'importer.mjs'), `await import(${JSON.stringify(pathToFileURL(CLI).href)})\n`)
    const imported = await run(['--import', preload, join(dir, 'importer.mjs')])
    assert.deepEqual([imported.code, imported.stdout, imported.stderr], [0, '', 'hooks 0\n'])
    const ran = await run(['--import', preload, CLI, '--help'])
    assert.deepEqual([ran.code, ran.stderr], [0, 'hooks 1\n'])
  })
})

// A clone of this checkout's HEAD, with the working tree's edits to tracked files laid over it (so
// the code under test is what runs) and no node_modules anywhere. The CLI is run by absolute path
// from a folder outside the clone, then once from the clone's root as the README shows.
test('from a clone with no install, run from another folder, every break fixture gives its manifest outcome', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'verify-record-clone-'))
  try {
    const clone = join(dir, 'clone')
    execFileSync('git', ['clone', '--quiet', '--no-local', ROOT, clone], { stdio: ['ignore', 'ignore', 'inherit'] })
    for (const rel of execFileSync('git', ['diff', '--name-only', '-z', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean)) {
      if (existsSync(join(ROOT, rel))) {
        mkdirSync(dirname(join(clone, rel)), { recursive: true })
        cpSync(join(ROOT, rel), join(clone, rel))
      } else rmSync(join(clone, rel), { force: true })
    }
    for (const where of ['', 'packages/evidence', 'packages/verifier-core', 'apps/origin-web']) assert.equal(existsSync(join(clone, where, 'node_modules')), false, where)
    const cli = join(clone, 'apps/origin-web/scripts/verify-record.mjs')
    const fixture = (name) => join(clone, 'apps/origin-web/src/verify/fixtures/break', name)
    const elsewhere = join(dir, 'elsewhere')
    mkdirSync(elsewhere)

    const results = await Promise.all(MANIFEST.fixtures.map(async (entry) => {
      const flags = [...(entry.strict ? ['--strict'] : []), ...(entry.accept_untrusted ? ['--accept-untrusted'] : [])]
      return { entry, flags, r: await run([cli, fixture(entry.file), '--json', '--now', entry.now, ...flags], { cwd: elsewhere }) }
    }))
    for (const { entry, flags, r } of results) {
      const label = `${entry.file} ${flags.join(' ')} at ${entry.now}`
      assert.equal(r.stderr, '', label)
      const { report } = JSON.parse(r.stdout)
      assert.deepEqual([report.verdict, firstFailed(report), r.code], [entry.verdict, entry.first_failed, entry.exit], label)
    }

    const published = await run([cli, join(clone, 'apps/origin-web/public/proof/tr-a002.json'), '--now', '2026-11-20T13:00:00Z'], { cwd: elsewhere })
    assert.deepEqual([published.code, published.stderr], [0, ''])
    assert.match(published.stdout, /\nVALID · Episode trace code 0: intact · /)
    const fromRoot = await run(['apps/origin-web/scripts/verify-record.mjs', fixture('record-decision-edited.json'), '--now', '2026-11-20T13:00:00Z'], { cwd: clone })
    assert.deepEqual([fromRoot.code, fromRoot.stderr], [1, ''])
    assert.match(fromRoot.stdout, /\nFAIL {2}digest — /)
    const battery = await run([cli, '--battery', 'support-gym-v1'], { cwd: elsewhere })
    assert.deepEqual([battery.code, battery.stderr], [0, ''])
    assert.match(battery.stdout, /^support-gym-v1 · sha256 [0-9a-f]{64} · 1895 bytes\n$/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
