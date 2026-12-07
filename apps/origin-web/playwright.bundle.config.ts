import { defineConfig, devices } from '@playwright/test'

// Release 8, bundle parity: the minified production build, served by `vite preview` from
// dist/ (the npm script builds it first, so a stale dist/ is never compared), against the terminal
// command, over the whole parity corpus.
// Its own fixed port, and a server already listening there is never reused: the run fails instead.
const PORT = 5296

export default defineConfig({
  testDir: './tests/bundle',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/verify`,
    reuseExistingServer: false,
    // vite preview builds nothing; it served /verify in 0.34 to 0.41 s measured here.
    timeout: 15_000,
  },
})
