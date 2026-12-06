import { test, expect, type Page } from '@playwright/test'

// Release 8, T2A.10: the eyebrows, the /verify and /security pills and the /admin kicker are at
// least 12 px, nothing named overflows its box, and no page scrolls sideways, at 360 and 375 px.
test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname.startsWith('/api/')) return route.abort('blockedbyclient')
    return route.continue()
  })
})

const NAMED = '.workspace-eyebrow, .vfy-pill, .sec-pill, .ap-kicker'

// What to do on each page before measuring, so its pills are on screen.
const PAGES: [string, (page: Page) => Promise<void>][] = [
  ['/verify', async (page) => {
    await page.getByRole('button', { name: 'Signed browser policy evaluation (untrusted)', exact: true }).click()
    await expect(page.getByLabel('Artifact JSON', { exact: true })).not.toHaveValue('')
    await page.getByRole('button', { name: 'Verify', exact: true }).click()
    await expect(page.locator('.vfy-result .vfy-pill').first()).toBeAttached()
  }],
  ['/reference-check', async () => {}],
  ['/security', async () => {}],
  ['/over-grant', async () => {}],
  ['/admin', async (page) => { await expect(page.locator('.ap-kicker')).toBeVisible() }],
]

test('named small text is at least 12 px and fits at 360 and 375 px', async ({ page }) => {
  for (const width of [360, 375]) {
    await page.setViewportSize({ width, height: 800 })
    for (const [path, prepare] of PAGES) {
      await page.goto(path, { waitUntil: 'networkidle' })
      await expect(page.locator('.skel')).toHaveCount(0)
      await prepare(page)
      const m = await page.evaluate((sel) => ({
        items: [...document.querySelectorAll<HTMLElement>(sel)].map((el) => ({
          cls: el.className, size: parseFloat(getComputedStyle(el).fontSize), over: el.scrollWidth - el.clientWidth,
        })),
        pageOver: document.documentElement.scrollWidth - window.innerWidth,
      }), NAMED)
      const where = `${path} at ${width}`
      expect(m.items.length, where).toBeGreaterThan(0)
      for (const it of m.items) {
        expect(it.size, `${where} ${it.cls}`).toBeGreaterThanOrEqual(12)
        expect(it.over, `${where} ${it.cls}`).toBeLessThanOrEqual(0)
      }
      expect(m.pageOver, where).toBe(0)
    }
  }
})
