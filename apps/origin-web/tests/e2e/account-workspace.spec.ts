import { test, expect, type Page } from '@playwright/test'
import { axe } from './axe'

// Exercise the real auth provider and account components. Only their network boundary
// is replaced: no session, customer record, or mutation leaves this browser test.
const OWNER = { id: 'fixture-owner', email: 'owner@example.com', name: 'Review operator' }
const LEAD = {
  id: 'fixture-lead', name: 'Sample reviewer', email: 'reviewer@example.com', company: 'Example team',
  blocker: 'Inspect an approval boundary.', intent: 'evidence_review', cta_source: 'fixture',
  page_path: '/', status: 'new', created_at: '2026-09-18T12:00:00.000Z',
}
const TICKET = {
  id: 'fixture-ticket', user_id: 'fixture-user', email: 'reviewer@example.com',
  subject: 'Sample review question', body: 'How can I inspect the receipt?', category: 'general',
  status: 'open', created_at: '2026-09-18T12:00:00.000Z',
}

async function mockAccount(page: Page, options: {
  signedIn?: boolean
  role?: 'user' | 'admin' | 'super_admin'
  roleGate?: Promise<void>
  failRole?: boolean
} = {}) {
  let roleUnavailable = options.failRole ?? false
  // Lets a test hold the role answer, to look at the card while a lookup is in flight.
  let roleHold: Promise<void> | undefined
  if (options.signedIn !== false) {
    await page.addInitScript(() => localStorage.setItem('origin.auth.session', '1'))
  }
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    const json = (body: unknown, status = 200) => route.fulfill({
      status, contentType: 'application/json', body: JSON.stringify(body),
    })
    if (url.pathname.startsWith('/api/auth/')) {
      if (options.signedIn !== false && url.pathname.endsWith('/refresh')) {
        return json({ accessToken: 'fixture-access-token', user: OWNER })
      }
      return json({ message: 'No session in this fixture.' }, 401)
    }
    if (url.pathname.startsWith('/api/database/')) {
      const rpc = url.pathname.split('/rpc/')[1]
      if (rpc === 'ensure_my_role') {
        await options.roleGate
        await roleHold
        if (roleUnavailable) return json({ message: 'Role lookup unavailable.' }, 503)
        return json(options.role ?? 'super_admin')
      }
      if (rpc === 'admin_list_leads') return json([LEAD])
      if (rpc === 'admin_list_tickets') return json([TICKET])
      if (rpc === 'admin_update_lead' || rpc === 'admin_update_ticket') {
        return json({ message: 'Status update unavailable.' }, 503)
      }
      return json([])
    }
    // All unhandled APIs and external origins fail closed, including analytics/fonts.
    if (url.pathname.startsWith('/api/') || !['localhost', '127.0.0.1'].includes(url.hostname)) {
      return route.abort('blockedbyclient')
    }
    return route.continue()
  })
  return {
    recoverRole: () => { roleUnavailable = false },
    holdRole: () => { let release!: () => void; roleHold = new Promise((r) => { release = r }); return () => { roleHold = undefined; release() } },
  }
}

test('paused pilot offers a review and sign-in without collecting unusable signup details', async ({ page }) => {
  await mockAccount(page, { signedIn: false })
  await page.goto('/auth')
  await expect(page.locator('.ap-paused')).toBeVisible()
  await expect(page.getByRole('link', { name: /book an agent evidence review/i })).toBeVisible()
  await expect(page.locator('.ap-fields input')).toHaveCount(0)
  await page.locator('.ap-alt .ap-link').click()
  await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /continue with google/i })).toBeEnabled()
})

test('signed-in admin is a page that stays open on Escape', async ({ page }) => {
  await mockAccount(page)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Account workspace', level: 1 })).toBeVisible()
  await expect(page.getByRole('main')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Origin home' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
})

test('role remains explicitly unresolved until the role service answers', async ({ page }) => {
  let releaseRole!: () => void
  const roleGate = new Promise<void>((resolve) => { releaseRole = resolve })
  await mockAccount(page, { roleGate })
  try {
    await page.goto('/admin')
    await expect(page.getByRole('status').filter({ hasText: /checking.*role/i })).toBeVisible()
    await expect(page.locator('.cset-role-badge')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0)
  } finally {
    releaseRole()
  }
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toBeVisible()
})

// Since Release 8, M17.7 the role is checked before the workspace chunk loads, so a failed
// lookup is reported on the sign-in card and retried from there.
test('a failed role lookup offers retry while keeping staff tools hidden', async ({ page }) => {
  const fixture = await mockAccount(page, { failRole: true })
  await page.goto('/admin')
  const failure = page.locator('.ap-denied')
  await expect(failure).toContainText(/couldn.t confirm your role/i)
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0)
  // The visitor is told they are signed in, so the card offers no sign-in link
  // (/auth would forward straight back here).
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Return to Origin' })).toBeVisible()
  // A retry that fails again keeps the card as it was: same height, focus still on Retry.
  const card = page.locator('.ap-form-card')
  const retry = failure.getByRole('button', { name: 'Retry' })
  const height = await card.evaluate((el) => el.getBoundingClientRect().height)
  const release = fixture.holdRole()
  await retry.focus()
  await page.keyboard.press('Enter')
  await expect(failure.getByRole('status')).toHaveText('Checking…')
  await expect(retry).toHaveAttribute('aria-disabled', 'true')
  expect(await card.evaluate((el) => el.getBoundingClientRect().height)).toBe(height)
  release()
  await expect(failure.getByRole('status')).toHaveText('Still no answer.')
  await expect(retry).toBeFocused()
  await expect(retry).not.toHaveAttribute('aria-disabled', 'true')
  expect(await card.evaluate((el) => el.getBoundingClientRect().height)).toBe(height)
  fixture.recoverRole()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toBeVisible()
  await expect(page.locator('.cset-role-badge')).toHaveText('Super Admin')
})

test('the role-failure Retry is at least 44 x 44 px at 360 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await mockAccount(page, { failRole: true })
  await page.goto('/admin')
  const box = await page.locator('.ap-denied').getByRole('button', { name: 'Retry' }).boundingBox()
  // Rounded to 1/100 px: Firefox reports a 44 px min-height box as 43.99999 (float noise).
  const px = (n = 0) => Math.round(n * 100) / 100
  expect(px(box?.width)).toBeGreaterThanOrEqual(44)
  expect(px(box?.height)).toBeGreaterThanOrEqual(44)
})

// A lazily loaded workspace that cannot be fetched (offline, or an old tab after a deploy)
// says so on the card instead of leaving the page blank.
test('a workspace chunk that fails to load leaves a notice, not a blank page', async ({ page }) => {
  await mockAccount(page)
  await page.route(/\/AccountSettings[^/]*$/, (route) => route.abort('failed'))
  await page.goto('/admin')
  await expect(page.locator('.ap-denied')).toHaveText('The console could not be loaded; reload the page.')
  // Only an admitted, signed-in visitor reaches this notice: no sign-in link.
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0)
})

// Release 8, T2A.11: the workspace's stylesheet failing leaves the same notice. A build names it
// AccountSettings-<hash>.css and preloads it around the import, which is where it used to escape
// (a blank page; shown on a local production build in three engines, recorded in the decision
// record). The dev server serves it as the module src/auth/accountSettings.css; both are blocked.
// This passes on the old shape too; src/auth/adminPortalLazy.test.ts is the test that fails on it.
test('a workspace stylesheet that fails to load leaves a notice, not a blank page', async ({ page }) => {
  await mockAccount(page)
  await page.route((url) => /accountsettings[^/]*\.css$/i.test(url.pathname), (route) => route.abort('failed'))
  await page.goto('/admin')
  await expect(page.locator('.ap-denied')).toHaveText('The console could not be loaded; reload the page.')
  expect(await page.locator('#admin-root').evaluate((el) => el.children.length)).toBeGreaterThan(0)
})

// Since Release 8, M17.4 the server's role answer is the owner gate: any answer but super_admin
// is refused at sign-in, as a non-owner address used to be, and never reaches the workspace.
test('a confirmed regular user never receives staff navigation', async ({ page }) => {
  await mockAccount(page, { role: 'user' })
  await page.goto('/admin')
  await expect(page.locator('.ap-denied')).toContainText(OWNER.email)
  await expect(page.locator('.cset-shell')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0)
  await expect(page.locator('.cset-subnav')).toHaveCount(0)
})

test('failed review-request status update is visible and keeps the original status', async ({ page }) => {
  await mockAccount(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: 'Admin', exact: true }).click()
  const status = page.getByRole('combobox', { name: 'Status for Sample reviewer' })
  await status.selectOption('contacted')
  await expect(page.getByRole('alert').filter({ hasText: /could not update.*review request/i })).toBeVisible()
  await expect(status).toHaveValue('new')
  await expect(status).toBeEnabled()
})

test('failed ticket status update is visible and keeps the original status', async ({ page }) => {
  await mockAccount(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: 'Admin', exact: true }).click()
  await page.getByRole('button', { name: 'Support queue', exact: true }).click()
  const status = page.getByRole('combobox', { name: 'Ticket status' })
  await status.selectOption('resolved')
  await expect(page.getByRole('alert').filter({ hasText: /could not update.*ticket/i })).toBeVisible()
  await expect(status).toHaveValue('open')
  await expect(status).toBeEnabled()
})

test('account overview remains accessible and fits the viewport', async ({ page }, testInfo) => {
  await mockAccount(page)
  await page.goto('/admin')
  await expect(page.locator('.cset-role-badge')).toHaveText('Super Admin')
  await expect(page.locator('.cset-loading')).toHaveCount(0)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(overflow, 'the account workspace should fit without horizontal page scrolling').toBe(false)
  const results = await axe(page).withTags(['wcag2a', 'wcag2aa']).analyze()
  const failures = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(failures.map((v) => `${v.id}: ${v.help}`).join('\n')).toBe('')
  await page.screenshot({ path: testInfo.outputPath('account-overview.png'), fullPage: true })
})

// The hostile `next` values a crafted /auth link could carry. A failed role lookup forwards
// from /auth (Release 8, M17.4), so it must take the same checked destination as an admitted session.
const HOSTILE_NEXT = [
  "javascript:void(document.title='MARK')",
  '//evil.example',
  'https://evil.example',
  '/\\evil.example',
]

test('a failed role lookup on /auth never forwards off this origin or runs a script', async ({ page }) => {
  await mockAccount(page, { failRole: true })
  const offOrigin: string[] = []
  page.on('request', (r) => { if (new URL(r.url()).hostname === 'evil.example') offOrigin.push(r.url()) })
  for (const next of HOSTILE_NEXT) {
    await page.goto('/auth?next=' + encodeURIComponent(next))
    await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/admin$/)
    expect(await page.title(), next).not.toBe('MARK')
  }
  expect(offOrigin).toEqual([])
})
