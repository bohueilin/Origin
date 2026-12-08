import { test, expect, type Page } from '@playwright/test'

// Release 8, T2C5 (M18.2): /proving-ground does not request its 3D scene code (three.js and
// ProvingGround3DScene) on first load. The view's frame, controls, readout and legend render
// with the page around an empty canvas box; the scene loads, paused at tick 0, when the canvas
// comes within one viewport of the visible area, and nothing on the page moves when it does.
// The size ceiling is the owner's decision, so this asserts only when the code is requested.

const is3D = (url: string) => /\/ProvingGround3DScene[.-]|\/three(\.module)?[.-]|\/three\.js|three_examples/.test(new URL(url).pathname)

/** The view's frame and the results card below it, in page coordinates. */
const layout = (page: Page) => page.evaluate(() => ({
  frame: document.querySelector('#pg-playback .pg3d')!.getBoundingClientRect().height,
  box: document.querySelector('.pg3d-canvas')!.getBoundingClientRect().height,
  results: document.getElementById('pg-results')!.getBoundingClientRect().top + scrollY,
  canvases: document.querySelectorAll('.pg3d-canvas canvas').length,
}))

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

test('the 3D code loads only when its section nears the viewport, and nothing moves when it mounts', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => { if (is3D(request.url())) requested.push(request.url()) })
  await page.goto('/proving-ground')
  const webgl = await page.evaluate(() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')) } catch { return false }
  })
  test.skip(!webgl, 'This runner has no WebGL, so the proving ground opens in 2D and never asks for 3D.')
  await expect(page.locator('.pg3d .pg3d-legend')).toHaveCount(1)
  await page.waitForLoadState('networkidle')

  const sectionScreens = await page.evaluate(() => document.getElementById('pg-playback')!.getBoundingClientRect().top / innerHeight)
  expect(sectionScreens, 'the section starts more than two viewports down').toBeGreaterThan(2)
  const held = await layout(page)
  expect(held.canvases).toBe(0)
  expect(held.box, 'the empty canvas box keeps its height').toBeGreaterThan(200)
  expect(requested, 'no 3D code before scrolling').toEqual([])

  // Still a viewport and a half away: nothing loads.
  await placeSection(page, 2.5)
  await page.waitForTimeout(300)
  expect(requested, 'no 3D code a viewport and a half away').toEqual([])

  // Half a viewport below the visible area: the view loads and mounts, out of sight.
  await placeSection(page, 1.5)
  await expect(page.locator('.pg3d-canvas canvas')).toBeAttached()
  expect(requested.length, '3D code requested once near').toBeGreaterThan(0)
  expect(await page.evaluate(() => document.getElementById('pg-playback')!.getBoundingClientRect().top < innerHeight), 'mounted before the section is in view').toBe(false)
  const mounted = await layout(page)
  expect(mounted.canvases).toBe(1)
  expect({ frame: mounted.frame, box: mounted.box, results: mounted.results }, 'the frame, the canvas box and the results card stay put')
    .toEqual({ frame: held.frame, box: held.box, results: held.results })

  // In view, it opens paused at tick 0.
  await page.locator('.pg3d-canvas').scrollIntoViewIfNeeded()
  await expect(page.locator('.pg3d-controls').getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect(page.locator('.pg3d-canvas')).toHaveAttribute('data-tick', '0')
})

test('when the 3D scene code fails to load, the canvas box says so and keeps its size', async ({ page }) => {
  await page.route(/\/ProvingGround3DScene[.-]/, (route) => route.abort('failed'))
  await page.goto('/proving-ground')
  const webgl = await page.evaluate(() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')) } catch { return false }
  })
  test.skip(!webgl, 'This runner has no WebGL, so the proving ground opens in 2D and never asks for 3D.')
  await page.waitForLoadState('networkidle')
  const before = await layout(page)
  await page.locator('#pg-playback').scrollIntoViewIfNeeded()
  await expect(page.locator('.pg3d-canvas')).toContainText('The 3D view did not load. Reload the page, or use the 2D toggle.')
  const after = await layout(page)
  expect(after.canvases).toBe(0)
  expect({ frame: after.frame, box: after.box, results: after.results }).toEqual({ frame: before.frame, box: before.box, results: before.results })
})
