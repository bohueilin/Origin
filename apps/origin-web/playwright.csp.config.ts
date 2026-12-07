import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config.ts'

// The script-policy tests (T2C3) run against the BUILT site with dist/_headers applied, not the
// Vite dev server (which applies no headers and adds its own inline scripts). The server command
// builds dist/ first, with the public InsForge test values the suite's dev server gets (read from
// playwright.config.ts), so /auth has its sign-in client. Its own port, and never a server it did
// not start.
const PORT = 5297
const suiteEnv = (Array.isArray(base.webServer) ? base.webServer[0] : base.webServer)?.env ?? {}
const { VITE_INSFORGE_URL, VITE_INSFORGE_ANON_KEY } = suiteEnv
if (!VITE_INSFORGE_URL || !VITE_INSFORGE_ANON_KEY) throw new Error('playwright.config.ts gives its dev server no public InsForge test values.')

export default defineConfig({
  testDir: './tests/csp',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && node tests/csp/server.mjs',
    url: `http://127.0.0.1:${PORT}/docs`,
    env: { PORT: String(PORT), VITE_INSFORGE_URL, VITE_INSFORGE_ANON_KEY },
    reuseExistingServer: false,
    // The start window includes the build (6 to 15 s measured here), so it is about four builds
    // long; no test's own limit changes.
    timeout: 60_000,
  },
})
