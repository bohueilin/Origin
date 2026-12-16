#!/usr/bin/env node
// npm run test:e2e:fonts — the fallback-font check (scripts/forced-font.ts says what it is).
//
// Runs the layout-sensitive specs twice, in Verdana and then in DejaVu Sans, each against its
// own dev server with the one font rule added to every page, and prints for each font how many
// tests passed, failed and were skipped. Both passes always run, so one command reports both.
//
//   exit 0   both passes clean
//   exit 1   a test failed, or a pass could not be run or read
//   exit 2   a font is missing or was not the font the browser drew
//   exit 3   a font server restarted or reloaded a page during its pass; that pass's result is
//            not a layout result, whatever it says
//
// Extra arguments go to Playwright (`npm run test:e2e:fonts -- r6-p2-hero`); such a run is
// reported as not the full check. ORIGIN_E2E_FONTS_WORKERS caps Playwright's workers without
// that; beside another Playwright run give it 3 (the default was not seen to pass under that
// load; see the decision record). One font by hand: ORIGIN_FORCED_FONT=verdana npx playwright test --config
// playwright.fonts.config.ts.
//
// It imports a TypeScript module directly, as scripts/verifyServerEvidence.mjs does: Node
// 22.18 or newer. Not part of `npm run gates`, `make gates-all` or CI.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

const { APP_ROOT, FORCED_FONTS, LEFT_OUT, MIN_GLYPH_SHARE, findDejaVuSans, fontCheckDir } = await import('./forced-font.ts').catch((error) => {
  console.error(`test:e2e:fonts could not load scripts/forced-font.ts (${error.code ?? error.message}). It needs Node 22.18 or newer; this is ${process.version}.`)
  process.exit(1)
})

const SANITY = 'forced-font-sanity'
// What Vite 8 prints when its dev server restarts or tells a page to reload.
const RESTART = /restarting server|server restarted|page reload|optimized dependencies changed\. reloading/
const extra = process.argv.slice(2)

/** Runs Playwright for one font, passing its output through, and returns what the server said. */
function playwright(font) {
  return new Promise((done) => {
    const child = spawn('npx', ['playwright', 'test', '--config', 'playwright.fonts.config.ts', ...extra], {
      cwd: APP_ROOT, env: { ...process.env, ORIGIN_FORCED_FONT: font.key }, stdio: ['inherit', 'pipe', 'pipe'],
    })
    const restarts = []
    let tail = ''
    const scan = (chunk) => {
      const lines = (tail + chunk).split('\n')
      tail = lines.pop()
      for (const raw of lines) {
        const line = stripVTControlCharacters(raw)
        // The server's own lines only; a line it relays from a page's console is not one.
        if (line.includes('[WebServer]') && !line.includes('[console.') && RESTART.test(line)) restarts.push(line.trim())
      }
    }
    child.stdout.on('data', (chunk) => { process.stdout.write(chunk); scan(String(chunk)) })
    child.stderr.on('data', (chunk) => { process.stderr.write(chunk); scan(String(chunk)) })
    child.on('close', (code) => done({ code, restarts }))
  })
}

/** Every test in the JSON report, with the project it ran in. */
function* tests(suite) {
  for (const spec of suite.specs ?? []) yield* spec.tests
  for (const child of suite.suites ?? []) yield* tests(child)
}

async function pass(font) {
  const result = { font, missing: '', restarts: [], specs: { passed: 0, failed: 0, skipped: 0 }, sanity: { passed: 0, notDrawn: 0, errored: 0, lowest: '' }, seconds: 0, note: '' }
  if (font.key === 'dejavu') {
    try { result.source = findDejaVuSans() } catch (error) { result.missing = error.message; return result }
  }
  const report = join(fontCheckDir(font), 'report.json')
  mkdirSync(fontCheckDir(font), { recursive: true })
  rmSync(report, { force: true })
  const started = Date.now()
  console.log(`\n── ${font.label} · http://localhost:${font.port} ──`)
  const { code, restarts } = await playwright(font)
  result.seconds = Math.round((Date.now() - started) / 1000)
  result.restarts = restarts
  if (!existsSync(report)) { result.note = `Playwright exited ${code} and wrote no report (the server did not start, or the config failed to load)`; return result }
  const json = JSON.parse(readFileSync(report, 'utf8'))
  const shares = []
  for (const suite of json.suites) for (const t of tests(suite)) {
    const outcome = t.status === 'expected' ? 'passed' : t.status === 'skipped' ? 'skipped' : 'failed'
    if (t.projectName !== SANITY) { result.specs[outcome] += 1; continue }
    // A font check that measured a share under the threshold: the font was not the one drawn.
    // One that failed any other way is a fault of the check, not a missing font.
    const measured = t.annotations.filter((a) => a.type === 'glyph-share').map((a) => ({ where: a.description.slice(0, a.description.lastIndexOf(' ')), share: Number(a.description.slice(a.description.lastIndexOf(' ') + 1)) }))
    shares.push(...measured)
    if (outcome === 'passed') result.sanity.passed += 1
    else if (outcome === 'failed') result.sanity[measured.some((m) => m.share <= 100 * MIN_GLYPH_SHARE) ? 'notDrawn' : 'errored'] += 1
  }
  const lowest = shares.sort((a, b) => a.share - b.share)[0]
  if (lowest) result.sanity.lowest = `lowest share ${lowest.share.toFixed(2)}% on ${lowest.where}`
  const failures = result.specs.failed + result.sanity.notDrawn + result.sanity.errored
  if (json.errors?.length) result.note = `Playwright reported ${json.errors.length} error(s) outside any test`
  else if (code !== 0 && failures === 0) result.note = `Playwright exited ${code} with no failed test`
  else if (failures === 0 && result.specs.passed === 0) result.note = 'no spec ran'
  return result
}

const results = []
for (const font of FORCED_FONTS) results.push(await pass(font))

console.log('\n── Fallback-font check ──')
for (const r of results) {
  if (r.missing) { console.log(`${r.font.label}: NOT RUN, the font is missing.\n${r.missing}`); continue }
  const took = `${Math.floor(r.seconds / 60)}m ${r.seconds % 60}s`
  if (r.sanity.notDrawn) console.log(`${r.font.label}: NOT RUN, the font was not the one drawn on ${r.sanity.notDrawn} of the pages checked (above), so none of the ${r.specs.skipped} spec tests ran · ${took}`)
  else if (r.sanity.errored) console.log(`${r.font.label}: NOT RUN, the font step itself failed (${r.sanity.errored} error(s), above) before it could say which font was drawn, so none of the ${r.specs.skipped} spec tests ran · ${took}`)
  else console.log(`${r.font.label}: ${r.specs.passed} passed, ${r.specs.failed} failed, ${r.specs.skipped} skipped · font drawn: ${r.sanity.passed} checks passed, ${r.sanity.lowest || 'no page measured'} · server restarts or reloads: ${r.restarts.length} · ${took}`)
  if (r.source) console.log(`  DejaVu Sans from ${r.source.dir} (${r.source.from})`)
  for (const line of r.restarts) console.log(`  server: ${line}`)
  if (r.note) console.log(`  ${r.note}`)
}
for (const t of LEFT_OUT) console.log(`Left out (${t.fonts.map((key) => FORCED_FONTS.find((f) => f.key === key).label).join(', ')}): ${t.why}.`)
if (extra.length) console.log(`Filtered run (${extra.join(' ')}): this is not the full check.`)

const fontMissing = results.some((r) => r.missing || r.sanity.notDrawn)
const restarted = results.some((r) => r.restarts.length)
const failed = results.some((r) => r.specs.failed || r.sanity.errored || r.note)
const exit = fontMissing ? 2 : restarted ? 3 : failed ? 1 : 0
console.log(exit === 0 ? 'Both fonts clean.' : `Not clean (exit ${exit}).`)
process.exit(exit)
