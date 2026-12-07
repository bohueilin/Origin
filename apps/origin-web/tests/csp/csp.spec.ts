import { test, expect, type Page } from '@playwright/test'

// T2C3 on the BUILT site with dist/_headers applied (playwright.csp.config.ts, tests/csp/server.mjs).
// On /verify, /reference-check, /docs, /auth and /passport: one script policy with no unsafe
// keyword; each page's main control works with 0 policy violations and 0 page errors; a harmless
// inline script added by the test is blocked AND reported (zero errors alone does not pass); the
// page's own hashed inline scripts still run; and no request goes to an analytics or tag-manager host.

const INSFORGE = 'https://82fs5fqk.us-west.insforge.app'
const ANALYTICS = /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|gstatic\.com)$/

type Seen = { requests: URL[]; violations: string[]; errors: string[] }

async function watch(page: Page): Promise<Seen> {
  const seen: Seen = { requests: [], violations: [], errors: [] }
  page.on('request', (request) => seen.requests.push(new URL(request.url())))
  page.on('pageerror', (error) => seen.errors.push(error.message))
  await page.exposeFunction('__cspViolation', (line: string) => { seen.violations.push(line) })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __cspViolation: (line: string) => void }).__cspViolation(`${e.effectiveDirective} ${e.blockedURI} ${e.sample} ${e.sourceFile}:${e.lineNumber}`)
    })
  })
  // Nothing leaves the machine. The sign-in host is answered by a stub; Google's sign-in page,
  // reached only by the top-level navigation after the press, by a blank page.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    if (url.origin === INSFORGE && url.pathname === '/api/auth/oauth/google') {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?stub=1' }) })
    }
    if (url.hostname === 'accounts.google.com' && route.request().isNavigationRequest()) return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>stub</p>' })
    return route.abort('blockedbyclient')
  })
  return seen
}

const PAGES: { path: string; press: (page: Page) => Promise<void> }[] = [
  {
    path: '/verify',
    press: async (page) => {
      await page.getByRole('button', { name: 'Load the published TR-A002 trace', exact: true }).click()
      await page.getByRole('button', { name: 'Verify', exact: true }).click()
      await expect(page.getByRole('status').locator('.vfy-verdict b')).toHaveText(/\S/)
    },
  },
  {
    path: '/reference-check',
    press: async (page) => {
      await page.getByLabel('Reference check', { exact: true }).getByRole('button', { name: 'Run the reference check', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Copy the signed record' })).toBeVisible()
    },
  },
  {
    path: '/docs',
    press: async (page) => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.getByRole('button', { name: 'Copy the re-check command', exact: true }).click()
      await expect(page.locator('#terminal [data-copy-status]').first()).toHaveText('Command copied')
    },
  },
  {
    path: '/auth',
    press: async (page) => {
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      const google = page.waitForRequest((request) => new URL(request.url()).hostname === 'accounts.google.com')
      await page.getByRole('button', { name: 'Continue with Google' }).click()
      expect((await google).isNavigationRequest()).toBe(true)
    },
  },
  {
    path: '/passport',
    press: async (page) => {
      // Signed out, the scenario controls are owner-only and disabled; the example arrows work.
      await expect(page.locator('#passport-root')).not.toBeEmpty()
      await page.getByRole('button', { name: 'Next examples' }).click()
      await page.getByRole('button', { name: 'Previous examples' }).click()
    },
  },
]

for (const { path, press } of PAGES) {
  test(`${path}: one script policy, the main control works with 0 violations and 0 page errors, and an injected inline script is blocked and reported`, async ({ page }) => {
    const seen = await watch(page)
    const response = await page.goto(path)
    const policies = (await response!.headersArray()).filter((h) => h.name.toLowerCase() === 'content-security-policy')
    expect(policies).toHaveLength(1)
    expect(policies[0].value).not.toMatch(/,/)
    expect(policies[0].value.split(';').find((d) => d.trim().startsWith('script-src '))).toMatch(/^ ?script-src 'self'( 'sha256-[A-Za-z0-9+/]+=*')*$/)
    await page.waitForLoadState('load')
    await press(page)
    if (path === '/auth') {
      // The page left for the sign-in host; what was recorded on /auth is checked below.
      expect(seen.violations).toEqual([])
      expect(seen.errors).toEqual([])
      return
    }
    expect(seen.violations).toEqual([])
    expect(seen.errors).toEqual([])

    // The blocked-script control: an inline script the policy does not name must not run, and the
    // browser must report the block.
    await page.evaluate(() => {
      const script = document.createElement('script')
      script.textContent = 'window.__cspRan = 1'
      document.head.append(script)
    })
    await expect.poll(() => seen.violations.length).toBe(1)
    expect(seen.violations[0]).toMatch(/^script-src-elem inline /)
    expect(await page.evaluate(() => (window as unknown as { __cspRan?: number }).__cspRan)).toBeUndefined()
    expect(seen.errors).toEqual([])
  })
}

test('/auth: the blocked-script control holds before the sign-in press', async ({ page }) => {
  const seen = await watch(page)
  await page.goto('/auth')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'window.__cspRan = 1'
    document.head.append(script)
  })
  await expect.poll(() => seen.violations.length).toBe(1)
  expect(seen.violations[0]).toMatch(/^script-src-elem inline /)
  expect(await page.evaluate(() => (window as unknown as { __cspRan?: number }).__cspRan)).toBeUndefined()
  expect(seen.errors).toEqual([])
})

test('the pages\' own hashed inline scripts run under the policy', async ({ page }) => {
  const seen = await watch(page)
  await page.goto('/verify#a=x')
  await expect(page.locator('html')).toHaveClass(/\bvfy-link\b/)
  await page.goto('/passport')
  await expect(page.locator('html')).toHaveClass(/\blab-ready\b/)
  expect(seen.violations).toEqual([])
})

test('no request from the five pages goes to an analytics or tag-manager host', async ({ page }) => {
  const seen = await watch(page)
  for (const path of ['/verify', '/reference-check', '/docs', '/auth', '/passport']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
  }
  expect(seen.requests.filter((url) => ANALYTICS.test(url.hostname)).map(String)).toEqual([])
  expect(seen.requests.filter((url) => url.hostname !== '127.0.0.1').map(String)).toEqual([])
})

test('other spellings of the five pages, and the redirects they get, carry one strict script policy', async ({ request }) => {
  for (const page of ['/verify', '/reference-check', '/docs', '/auth', '/passport']) {
    for (const form of [`${page}.html`, `${page}/`, `/%${page.charCodeAt(1).toString(16)}${page.slice(2)}`, `${page}%2ehtml`]) {
      const response = await request.get(form, { maxRedirects: 0 })
      expect([200, 308], form).toContain(response.status())
      const policies = response.headersArray().filter((h) => h.name.toLowerCase() === 'content-security-policy')
      expect(policies, form).toHaveLength(1)
      expect(policies[0].value.split(';').find((d) => d.trim().startsWith('script-src ')), form).toMatch(/^ ?script-src 'self'( 'sha256-[A-Za-z0-9+/]+=*')*$/)
    }
  }
})

test('/.well-known/security.txt is served as text', async ({ request }) => {
  const response = await request.get('/.well-known/security.txt')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8')
})
