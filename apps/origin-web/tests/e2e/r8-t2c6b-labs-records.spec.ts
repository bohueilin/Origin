import { test, expect } from '@playwright/test'

// T2C6b: a record signed on /operations or /simulation states its lane, mode and grants, and
// /verify shows them beside a code 0 verdict.
test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

for (const [route, sign] of [
  ['/operations', 'Sign synthetic shift evidence'],
  ['/simulation', 'Sign this run → Origin Attestation'],
] as const) {
  test(`T2C6b: /verify shows the lane, mode and grants of a record signed on ${route}`, async ({ page }) => {
    await page.goto(route)
    await page.getByRole('button', { name: sign, exact: true }).click()
    await page.getByRole('link', { name: /^Re-verify it on \/verify/ }).click()
    await page.waitForURL('**/verify')
    await page.getByRole('button', { name: 'Verify this record', exact: true }).click()
    await expect(page.locator('.vfy-verdict')).toContainText('code 0')
    const notes = page.locator('details.vfy-group', { has: page.locator('summary', { hasText: 'Not checked, and notes' }) })
    await notes.locator('summary').click()
    await expect(notes.locator('li', { hasText: 'payload states' }))
      .toContainText('evidence_lane: synthetic-demo · execution_mode: simulated · grants: none')
  })
}
