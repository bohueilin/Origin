import { test, expect } from '@playwright/test'

// Release 8, T2A.3: a /passport?approve=<id> link selects the pending approval and focuses its
// Approve button; only the owner's press approves it. Network: the owner session and role
// answer are stubbed; every other API call and off-site request is refused.
test('an approve link selects the approval; only a press approves it', async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
  await page.route('**/api/database/rpc/ensure_my_role', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '"super_admin"' }))
  await page.route('**/api/auth/refresh**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ accessToken: 'stub-access-token', user: { id: 'owner-1', email: 'owner@example.com' } }),
  }))
  await page.addInitScript(() => { window.localStorage.setItem('origin.auth.session', '1') })

  await page.goto('/passport?approve=appr_001')
  await page.locator('.pp-example-card').first().click()
  // The speed applies to the next run, so pick Instant and replay (ids restart at appr_001).
  await page.getByRole('button', { name: /Instant/ }).click()
  await page.getByRole('button', { name: /Replay/ }).click()
  const card = page.locator('[data-approval-id="appr_001"]')
  await expect(card).toHaveClass(/pp-approval-pending/, { timeout: 15_000 })
  const approve = card.locator('.pp-btn-approve')
  await expect(approve).toBeFocused()
  await expect(page).not.toHaveURL(/approve=/)
  await page.waitForTimeout(2_000) // a link must not approve on its own, however long it waits
  await expect(card).toHaveClass(/pp-approval-pending/)
  await approve.click()
  await expect(card).not.toHaveClass(/pp-approval-pending/)
})
