import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, devices, firefox, webkit } from '@playwright/test'
import base from './playwright.config.ts'

// The suite's own config (playwright.config.ts) with one desktop project in WebKit or Firefox.
// `npm run test:e2e:engines` (scripts/e2e-engines.mjs) runs it for both engines and reports.
// By hand, from apps/origin-web:  ENGINE=webkit npx playwright test --config playwright.engines.config.ts <specs>
//
// The browser is the build Playwright itself expects (`npx playwright install webkit firefox`).
// To use a build already in the local cache instead, point ORIGIN_WEBKIT_EXECUTABLE or
// ORIGIN_FIREFOX_EXECUTABLE at its executable (for WebKit, the build's pw_run.sh). Nothing here
// downloads a browser: a missing build stops the run with a message.
const ENGINES = {
  webkit: { label: 'WebKit', type: webkit, device: devices['Desktop Safari'], override: 'ORIGIN_WEBKIT_EXECUTABLE' },
  firefox: { label: 'Firefox', type: firefox, device: devices['Desktop Firefox'], override: 'ORIGIN_FIREFOX_EXECUTABLE' },
} as const

const engine = ENGINES[process.env.ENGINE as keyof typeof ENGINES]
if (!engine) throw new Error('playwright.engines.config.ts: set ENGINE=webkit or ENGINE=firefox.')
const override = process.env[engine.override]
const executablePath = override || engine.type.executablePath()
if (!existsSync(executablePath)) {
  throw new Error(override
    ? `${engine.override} is ${override}, and no file is there.`
    : `${engine.label} is not installed where Playwright looks (${executablePath}). Install it with "npx playwright install ${process.env.ENGINE}", or set ${engine.override} to a cached build's executable. This run downloads nothing.`)
}

export default defineConfig({
  ...base,
  outputDir: join('node_modules', '.cache', 'origin-e2e-engines', String(process.env.ENGINE), 'test-results'),
  reporter: [['list'], ['json', { outputFile: join('node_modules', '.cache', 'origin-e2e-engines', String(process.env.ENGINE), 'report.json') }]],
  // Named desktop-chromium, with that project's settings (no @foundry-local, motion not reduced),
  // so the many tests that skip unless `testInfo.project.name === 'desktop-chromium'` run here
  // too. Only the label is borrowed: the browser is WebKit or Firefox.
  projects: [{
    name: 'desktop-chromium',
    grepInvert: /@foundry-local/,
    use: { ...engine.device, reducedMotion: 'no-preference', ...(override ? { launchOptions: { executablePath } } : {}) },
  }],
})
