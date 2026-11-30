#!/usr/bin/env node
// npm run test:e2e:engines — the core specs in WebKit, then in Firefox (playwright.engines.config.ts).
//
// One engine at a time, each against the suite's own dev servers (5290, 5291), and for each
// it prints how many tests passed, failed and were skipped. Both engines always run.
//   exit 0   both engines clean
//   exit 1   a test failed, or an engine could not be run or read
// Extra arguments go to Playwright after the core list (`npm run test:e2e:engines --
// tests/e2e/r8-w1-x.spec.ts` adds that spec). A missing browser build stops that engine with
// a message; the config says how to point at a cached build. Nothing is downloaded.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// The core cut: the specs of the Release 8 first cut and the older specs it leans on.
const CORE = [
  'backlog', 'editorial', 'investor-ready', 'r6-p1-blue', 'r6-p2-tool-heroes-b', 'r6-p3-recordings',
  'r8-m2-tamper-and-diff', 'r8-m3-foundry-explorer', 'r8-m3-pg-tick', 'r8-m7-lead-dialog', 'r8-m8-arrival',
  'r8-m9-app', 'r8-m9-layout', 'r8-m9-proof', 'r8-m9-stamp', 'r8-release', 'release-polish',
].map((name) => `tests/e2e/${name}.spec.ts`)
for (const spec of CORE) if (!existsSync(join(APP_ROOT, spec))) throw new Error(`scripts/e2e-engines.mjs lists ${spec}, which does not exist.`)

const extra = process.argv.slice(2)

function run(engine) {
  const report = join(APP_ROOT, 'node_modules', '.cache', 'origin-e2e-engines', engine, 'report.json')
  rmSync(report, { force: true })
  console.log(`\n── ${engine} ──`)
  const started = Date.now()
  return new Promise((done) => {
    const child = spawn('npx', ['playwright', 'test', '--config', 'playwright.engines.config.ts', ...CORE, ...extra], {
      cwd: APP_ROOT, env: { ...process.env, ENGINE: engine }, stdio: 'inherit',
    })
    child.on('close', (code) => {
      const result = { engine, code, passed: 0, failed: 0, skipped: 0, seconds: Math.round((Date.now() - started) / 1000), note: '' }
      if (!existsSync(report)) { result.note = `Playwright exited ${code} and wrote no report (a missing browser, or the config or a server failed; see above)`; return done(result) }
      const json = JSON.parse(readFileSync(report, 'utf8'))
      const walk = (suite) => {
        for (const spec of suite.specs ?? []) for (const t of spec.tests) result[t.status === 'expected' ? 'passed' : t.status === 'skipped' ? 'skipped' : 'failed'] += 1
        for (const child of suite.suites ?? []) walk(child)
      }
      for (const suite of json.suites) walk(suite)
      if (json.errors?.length) result.note = `Playwright reported ${json.errors.length} error(s) outside any test`
      else if (code !== 0 && result.failed === 0) result.note = `Playwright exited ${code} with no failed test`
      done(result)
    })
  })
}

const results = []
for (const engine of ['webkit', 'firefox']) results.push(await run(engine))

console.log('\n── Engines check ──')
for (const r of results) {
  console.log(`${r.engine}: ${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped · ${Math.floor(r.seconds / 60)}m ${r.seconds % 60}s`)
  if (r.note) console.log(`  ${r.note}`)
}
if (extra.length) console.log(`Added to the core list: ${extra.join(' ')}`)
const clean = results.every((r) => r.code === 0 && !r.failed && !r.note)
console.log(clean ? 'Both engines clean.' : 'Not clean (exit 1).')
process.exit(clean ? 0 : 1)
