import { test, expect } from '@playwright/test'

// Release 8, M4.3 (owner decision O16, 2026-12-05), bar B4: one press on Book opens the booking
// dialog from /reference-check, /brief, /trust, /proof and /app. Each link goes to /?book;
// the home script opens the dialog on arrival and drops the marker from the address. The
// dialog's fields compute to 16 px (an iPhone zooms into a focused field set smaller).
// The phone project measures 375 x 812 and the desktop project 1280 x 800, each with and
// without reduced motion (set here: the project setting is not applied by this Playwright).

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
})

const sizeFor = (project: string) => project.startsWith('mobile') ? { width: 375, height: 812 } : { width: 1280, height: 800 }
const ROUTES = ['/reference-check', '/brief', '/trust', '/proof', '/app']

for (const motion of ['reduce', 'no-preference'] as const) for (const route of ROUTES) {
  test(`B4: one press on Book opens the booking dialog from ${route} (motion ${motion})`, async ({ page, baseURL }, info) => {
    await page.emulateMedia({ reducedMotion: motion })
    await page.setViewportSize(sizeFor(info.project.name))
    await page.goto(route)
    const book = page.getByRole('link', { name: 'Book an Agent Evidence Review', exact: true }).filter({ visible: true })
    await expect(book).toHaveCount(1)
    await expect(book).toHaveAttribute('href', '/?book')
    await book.click()
    const dialog = page.locator('#lead-modal')
    await expect(dialog).toHaveAttribute('open', '')
    await expect(dialog.locator('#lead-title')).toHaveText('Book an Agent Evidence Review')
    await expect(page.locator('#lead-name')).toBeFocused()
    // The marker leaves the address; nothing personal was ever in it.
    await expect(page).toHaveURL(`${baseURL}/`)
  })
}

test('B4: the dialog fields compute to 16 px, and a reload of the booking address does not reopen it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/?book')
  await expect(page.locator('#lead-modal')).toHaveAttribute('open', '')
  const sizes = await page.locator('#lead-form').evaluate((form) =>
    [...form.querySelectorAll<HTMLElement>('.field input, .field textarea, .field select')].map((el) => [el.id, getComputedStyle(el).fontSize]))
  expect(sizes).toEqual([['lead-name', '16px'], ['lead-email', '16px'], ['lead-company', '16px'], ['lead-blocker', '16px']])
  await page.reload()
  await expect(page.locator('#offer [data-open-lead]')).toBeVisible()
  await expect(page.locator('#lead-modal')).not.toHaveAttribute('open', '')
})

// While the dialog is open the page behind it does not scroll; once it closes, the same wheel does.
test('B4: the page behind the open booking dialog does not scroll', async ({ page }, info) => {
  await page.setViewportSize(sizeFor(info.project.name))
  await page.goto('/?book')
  await expect(page.locator('#lead-modal')).toHaveAttribute('open', '')
  const scrollY = () => page.evaluate(() => window.scrollY)
  await page.mouse.move(10, 400)
  await page.mouse.wheel(0, 600)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  expect(await scrollY()).toBe(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('#lead-modal')).not.toHaveAttribute('open', '')
  const before = await scrollY()
  await page.mouse.wheel(0, 600)
  await expect.poll(scrollY).not.toBe(before)
})
