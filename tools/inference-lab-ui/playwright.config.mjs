// Browser checks for the viewer, with the Playwright and axe the repository already installs.
// The spec starts its own servers on free loopback ports, so it shares nothing with the site's
// e2e ports, and results go to the system temp directory so a run leaves no file in the tree.
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './test',
  testMatch: 'browser.spec.mjs',
  outputDir: join(tmpdir(), 'inference-lab-ui-browser'),
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  timeout: 120_000,
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
})
