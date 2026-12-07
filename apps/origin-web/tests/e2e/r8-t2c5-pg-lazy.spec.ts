import { test, expect, type Page } from '@playwright/test'

// Release 8, T2C5 (M18.2): /proving-ground does not request its 3D code (three.js and the 3D
// view) on first load. An empty frame of the canvas's size holds the view's place; the view
// mounts, paused at tick 0, when its section comes within one viewport of the visible area.
// The size ceiling is the owner's decision, so this asserts only when the code is requested.

const is3D = (url: string) => /\/ProvingGround3D[.-]|\/three(\.module)?[.-]|\/three\.js|three_examples/.test(new URL(url).pathname)

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort('blockedbyclient')
  })
  // The 3D view is the default only with motion allowed; the phone project asks for reduced motion.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
})

/** Scrolls so the playback section's top sits `screens` viewport heights below the top of the visible area. */
async function placeSection(page: Page, screens: number) {
  await page.evaluate((n) => {
    const top = document.getElementById('pg-playback')!.getBoundingClientRect().top + scrollY
    window.scrollTo({ top: top - n * innerHeight, behavior: 'instant' })
  }, screens)
  // Two frames for the observer to report.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

test('the 3D code loads only when its section nears the viewport, into the box held for it', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => { if (is3D(request.url())) requested.push(request.url()) })
  await page.goto('/proving-ground')
  const webgl = await page.evaluate(() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')) } catch { return false }
  })
  test.skip(!webgl, 'This runner has no WebGL, so the proving ground opens in 2D and never asks for 3D.')
  await expect(page.locator('.pg3d .pg3d-held')).toHaveCount(1)
  await page.waitForLoadState('networkidle')

  const held = await page.evaluate(() => ({
    sectionScreens: document.getElementById('pg-playback')!.getBoundingClientRect().top / innerHeight,
    box: document.querySelector('.pg3d-held')!.getBoundingClientRect().height,
    canvases: document.querySelectorAll('.pg3d-canvas canvas').length,
  }))
  expect(held.sectionScreens, 'the section starts more than two viewports down').toBeGreaterThan(2)
  expect(held.canvases).toBe(0)
  expect(held.box, 'the held frame has the canvas height').toBeGreaterThan(200)
  expect(requested, 'no 3D code before scrolling').toEqual([])

  // Still a viewport and a half away: nothing loads.
  await placeSection(page, 2.5)
  await page.waitForTimeout(300)
  expect(requested, 'no 3D code a viewport and a half away').toEqual([])

  // Half a viewport below the visible area: the view loads and mounts, out of sight.
  await placeSection(page, 1.5)
  await expect(page.locator('.pg3d-canvas canvas')).toBeAttached()
  expect(requested.length, '3D code requested once near').toBeGreaterThan(0)
  const mounted = await page.evaluate(() => ({
    box: document.querySelector('.pg3d-canvas')!.getBoundingClientRect().height,
    inView: document.getElementById('pg-playback')!.getBoundingClientRect().top < innerHeight,
  }))
  expect(mounted.inView, 'mounted before the section is in view').toBe(false)
  expect(mounted.box, 'the canvas keeps the held height').toBeCloseTo(held.box, 0)

  // In view, it opens paused at tick 0.
  await page.locator('.pg3d-canvas').scrollIntoViewIfNeeded()
  await expect(page.locator('.pg3d-controls').getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect(page.locator('.pg3d-canvas')).toHaveAttribute('data-tick', '0')
})
