import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config.ts'
import { APP_ROOT, LEFT_OUT, findDejaVuSans, fontCheckDir, forcedFontFromEnv } from './scripts/forced-font.ts'

// The fallback-font check: `npm run test:e2e:fonts` runs this config twice, once in Verdana and
// once in DejaVu Sans (scripts/forced-font.ts says what the check is and why). It is the
// suite's own config (playwright.config.ts) with a different server, a list of specs, and one
// step in front that asserts the forced font is the one the browser drew.
//
// It is not part of `npm run test:e2e`, `npm run gates`, `make gates-all` or any CI workflow.

const font = forcedFontFromEnv()
// Fail here, before a server starts, if the DejaVu Sans pass has no font to give the page.
if (font.key === 'dejavu') findDejaVuSans()

// ── The spec list. It lives here and nowhere else. ──────────────────────────────────────────
//
// A spec belongs here if it measures layout: sizes, positions, wrapping, overflow, clipping,
// shift, tap targets. A spec that only reads words, digests or network behaviour does not; it
// would pass in any font and only add time.
//
// Every Release 8 spec is in by its name (tests/e2e/r8-*.spec.ts), so a new one needs no edit
// here. To add an older spec, add its file name without `.spec.ts`; a name with no file stops
// the run. Single tests left out by title are in LEFT_OUT (scripts/forced-font.ts), which the
// run script prints on every run.
const SPECS = [
  // the homepage: hero, five-stage walkthrough and its tab strip, recordings
  'r6-p2-hero', 'pass2-p2-home', 'r6-p2-walkthrough', 'r7-home-walkthrough', 'pass2-followup-home',
  'pass2-recordings-home', 'investor-first-release',
  // the tool pages' heroes, /verify, /reference-check, /over-grant and /security
  'r6-p2-tool-heroes-a', 'r6-p2-tool-heroes-b', 'pass2-p2-verify', 'pass2-p2-refcheck-brief',
  'pass2-p2-overgrant-security', 'delegation-reflow',
  // /proof, /trust and Labs
  'pass2-p2-proof', 'r7-subpages', 'pass2-trust-scoreboard', 'r6-p3-proof-brief', 'pass2-labs-proof',
  'pass2-p2-rr-trust-labs', 'r6-p3-labs-trust', 'editorial', 'pass2-app-foundry-brief',
  // recordings and the caption tray
  'r7-caption-tray', 'r6-p3-recordings', 'r6-p3-capture', 'r6-p3-precision',
  // sixteen routes at seven widths: sideways scroll and 44 x 44 tap targets; site-wide sweeps
  'r6-p4-tap-targets', 'design-reflow', 'design-polish', 'release-polish',
  // /proving-ground: editor, playback, 3D
  'r6-p4-pg-3d', 'r6-p4-pg-layout', 'pass2-p3-pg-layout', 'pass2-p3-pg-playback', 'motion',
  'proving-ground-resize', 'proving-ground-map', 'proving-ground-fallback-type',
]
for (const name of SPECS) {
  if (!existsSync(join(APP_ROOT, 'tests/e2e', `${name}.spec.ts`))) throw new Error(`playwright.fonts.config.ts lists "${name}", and tests/e2e/${name}.spec.ts does not exist.`)
}
const testMatch = ['**/r8-*.spec.ts', ...SPECS.map((name) => `**/${name}.spec.ts`)]

const SANITY = 'forced-font-sanity'
const suiteProject = (name: string) => {
  const project = base.projects?.find((p) => p.name === name)
  if (!project) throw new Error(`playwright.config.ts has no project named "${name}".`)
  const leftOut = LEFT_OUT.filter((t) => t.fonts.includes(font.key)).map((t) => t.title)
  return { ...project, testMatch, grepInvert: [/@foundry-local/, ...leftOut], dependencies: [SANITY] }
}
// The suite's own test environment (public test values; see playwright.config.ts).
const suiteServer = Array.isArray(base.webServer) ? base.webServer[0] : base.webServer
const origin = `http://localhost:${font.port}`
const out = fontCheckDir(font)

export default defineConfig({
  ...base,
  outputDir: join(out, 'test-results'),
  reporter: [['list'], ['json', { outputFile: join(out, 'report.json') }]],
  ...(process.env.ORIGIN_E2E_FONTS_WORKERS ? { workers: Number(process.env.ORIGIN_E2E_FONTS_WORKERS) } : {}),
  use: { ...base.use, baseURL: origin },
  projects: [
    // Runs first, and always: a command-line filter does not apply to a dependency.
    { name: SANITY, testMatch: '**/forced-font.setup.ts', use: { ...devices['Desktop Chrome'] } },
    suiteProject('desktop-chromium'),
    suiteProject('mobile-chromium'),
  ],
  webServer: [{
    command: 'npx vite --config vite.fonts.config.ts',
    url: origin,
    env: { ...suiteServer?.env, PORT: String(font.port), ORIGIN_FORCED_FONT: font.key },
    // Never a server that is already there: it could be the other font's.
    reuseExistingServer: false,
    // The server's own lines go to the log, where the run script looks for a restart or reload.
    stdout: 'pipe',
    timeout: 60_000,
  }],
})
