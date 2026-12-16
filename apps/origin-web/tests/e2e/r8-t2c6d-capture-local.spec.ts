import { test, expect } from '@playwright/test'

// T2C6d: the browser tests build /capture without VITE_CAPTURE_BACKEND_CALLS, as the public
// build does. Adding floor-plan images sends nothing to /api/*, no voice control shows, and the
// page says nothing leaves the browser.
test('T2C6d: /capture without the build flag makes no parse or voice request and shows no voice control', async ({ page }) => {
  const apiRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.startsWith('/api/')) apiRequests.push(url.pathname)
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
  await page.goto('/capture')
  await expect(page.locator('.trust-note')).toContainText('Nothing you add leaves this browser')
  await expect(page.locator('.voice')).toHaveCount(0)
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'floor-plan.png', mimeType: 'image/png', buffer: Buffer.from('not-a-real-png') },
    { name: 'sitemap.png', mimeType: 'image/png', buffer: Buffer.from('not-a-real-png') },
  ])
  await expect(page.getByText('The floor-plan parser is off on this build, so nothing was sent.').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(apiRequests).toEqual([])
  expect(await page.locator('body').innerText()).not.toContain('Allow mic access')
})
