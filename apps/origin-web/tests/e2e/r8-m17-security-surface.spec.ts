import { test, expect, type Page } from '@playwright/test'

// Release 8, M17 (M17.3, M17.4, M17.7): what a security reviewer finds in the first minutes.
// The role report address in /.well-known/security.txt and on /trust, and security.txt's Policy
// link; no sign-in SDK on a signed-out /proving-ground; no admin workspace chunk on a signed-out
// /admin. Every request that would leave the machine is refused by the test.

async function localOnly(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
}

test('security.txt answers as text with the role mailbox, the Policy link and an Expires under a year ahead', async ({ request }) => {
  const res = await request.get('/.well-known/security.txt')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toMatch(/^text\/plain/)
  const text = await res.text()
  expect(text).toMatch(/^Contact: mailto:security@originphysicalai\.com$/m)
  expect(text).toMatch(/^Policy: https:\/\/github\.com\/bohueilin\/Origin\/blob\/main\/SECURITY\.md$/m)
  expect(text).toMatch(/^Canonical: https:\/\/originphysicalai\.com\/\.well-known\/security\.txt$/m)
  expect(text).toMatch(/^Preferred-Languages: en$/m)
  const expires = Date.parse(text.match(/^Expires: (\S+)$/m)?.[1] ?? '')
  const days = (expires - Date.now()) / 86_400_000
  expect(days).toBeGreaterThan(30)
  expect(days).toBeLessThan(365)
})

test('/trust section 05 says where to report a security flaw', async ({ page }) => {
  await localOnly(page)
  await page.goto('/trust')
  const line = page.locator('#packet #report-a-flaw')
  await expect(line).toHaveText('To report a security flaw in this site or its verifier code, email security@originphysicalai.com; no bug bounty is offered.')
  await expect(line.getByRole('link', { name: 'security@originphysicalai.com' })).toHaveAttribute('href', 'mailto:security@originphysicalai.com?subject=Security%20report')
})

/** Every script the page fetched, with its body. */
function collectScripts(page: Page) {
  const scripts: { url: string; body: Promise<string> }[] = []
  page.on('response', (res) => {
    if (res.request().resourceType() === 'script') scripts.push({ url: res.url(), body: res.text().catch(() => '') })
  })
  return scripts
}

test('a signed-out /proving-ground never fetches the sign-in SDK or the auth provider', async ({ page }) => {
  await localOnly(page)
  const scripts = collectScripts(page)
  const api: string[] = []
  page.on('request', (req) => { if (new URL(req.url()).pathname.startsWith('/api/')) api.push(req.url()) })
  await page.goto('/proving-ground', { waitUntil: 'networkidle' })
  await expect(page.locator('.smp-sync-note')).toContainText('Saved in this browser only')
  expect(scripts.length).toBeGreaterThan(5)
  expect(scripts.map((s) => s.url).filter((u) => /AuthProvider|insforge/i.test(u))).toEqual([])
  // By content too, so the SDK merged into a chunk with another name is still caught.
  const bodies = await Promise.all(scripts.map(async (s) => ({ url: s.url, body: await s.body })))
  expect(bodies.filter((s) => s.body.includes('/api/auth/')).map((s) => s.url)).toEqual([])
  expect(api).toEqual([])
})

test('with a session hint, /proving-ground loads the provider and the account save still appears', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('origin.auth.session', '1'))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname.endsWith('/api/auth/refresh')) return json({ accessToken: 'fixture-access-token', user: { id: 'fixture-owner', email: 'owner@example.com' } })
    if (url.pathname.endsWith('/rpc/ensure_my_role')) return json('super_admin')
    if (url.pathname.includes('/api/database/records/floor_plans')) return json([])
    if (url.pathname.startsWith('/api/') || !['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort('blockedbyclient')
    return route.continue()
  })
  const scripts = collectScripts(page)
  await page.goto('/proving-ground')
  await expect(page.locator('.smp-sync-note')).toContainText('Synced to your account')
  expect(scripts.some((s) => /AuthProvider/.test(s.url))).toBe(true)
})

test('with a session hint, an account store that cannot load shows the save-failed notice', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('origin.auth.session', '1'))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname.endsWith('/api/auth/refresh')) return json({ accessToken: 'fixture-access-token', user: { id: 'fixture-owner', email: 'owner@example.com' } })
    if (url.pathname.endsWith('/rpc/ensure_my_role')) return json('super_admin')
    // The lazily loaded account store fails to arrive, as after a deploy or offline.
    if (/cloudFloorPlans/.test(url.pathname)) return route.abort('failed')
    if (url.pathname.startsWith('/api/') || !['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort('blockedbyclient')
    return route.continue()
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => void d.accept('Fixture plan'))
  await page.goto('/proving-ground')
  await expect(page.locator('.smp-sync-note')).toContainText('Synced to your account')
  await page.locator('.smp-save-btn').click()
  await expect(page.locator('.smp-plans-notice')).toHaveText('Couldn’t save — nothing was stored. Try again.')
  expect(errors).toEqual([])
})

test('a signed-out /admin fetches no admin workspace code and its card names only what the console does', async ({ page }) => {
  await localOnly(page)
  const scripts = collectScripts(page)
  await page.goto('/admin', { waitUntil: 'networkidle' })
  const card = page.locator('.ap-form-card')
  await expect(card.getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expect(card.locator('.ap-owner-note')).toHaveText('Owner console: review requests and audit log.')
  await expect(card).not.toContainText(/manage accounts|support queue/i)
  const bodies = await Promise.all(scripts.map(async (s) => ({ url: s.url, body: await s.body })))
  expect(bodies.length).toBeGreaterThan(3)
  expect(bodies.filter((s) => s.body.includes('admin_list_accounts')).map((s) => s.url)).toEqual([])
})
