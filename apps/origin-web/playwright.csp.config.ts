import { defineConfig, devices } from '@playwright/test'

// The script-policy tests (T2C3) run against the BUILT site with dist/_headers applied, not the
// Vite dev server (which applies no headers and adds its own inline scripts). Build first, with the
// public InsForge test values so /auth has its sign-in client:
//   VITE_INSFORGE_URL=https://82fs5fqk.us-west.insforge.app VITE_INSFORGE_ANON_KEY=anon_public_test_fixture_only npm run build
// Its own port, and never a server it did not start.
const PORT = 5297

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
    command: 'node tests/csp/server.mjs',
    url: `http://127.0.0.1:${PORT}/docs`,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 10_000,
  },
})
