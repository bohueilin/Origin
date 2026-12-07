import { test, expect, type Page } from '@playwright/test'

// Release 8, M24.5: the recording player. With preload none, Chromium ignores a click on the
// picture until the recording has loaded, so the tray script plays it on that first click. Space
// or Enter on the focused player still toggles once (the browser's own handling, not doubled). A recording
// that does not load shows one status line in the tray and opens the provenance disclosure.

const RECORDINGS: [route: string, shot: string][] = [['/', 'shot01'], ['/verify', 'shot01'], ['/over-grant', 'shot02'], ['/reference-check', 'shot04']]
const VIEWPORTS: [width: number, height: number][] = [[1280, 800], [375, 812]]

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname.startsWith('/api/')) return route.abort('blockedbyclient')
    return route.continue()
  })
})

const paused = (page: Page, shot: string) => page.locator(`video[poster*="${shot}-"]`).evaluate((el: HTMLVideoElement) => el.paused)

for (const [route, shot] of RECORDINGS) {
  test(`r8 M24.5: on ${route} a click on the picture plays and pauses, and Space and Enter each toggle once`, async ({ page }) => {
    const mp4: string[] = []
    page.on('request', (r) => { if (new URL(r.url()).pathname.endsWith('.mp4')) mp4.push(r.url()) })
    for (const [width, height] of VIEWPORTS) {
      const where = `${route} at ${width}x${height}`
      mp4.length = 0
      await page.setViewportSize({ width, height })
      await page.goto(route)
      const video = page.locator(`video[poster*="${shot}-"]`)
      await video.scrollIntoViewIfNeeded()
      expect(await video.evaluate((el) => getComputedStyle(el).cursor), where).toBe('pointer')
      expect(mp4, `${where}: no recording request before a click`).toEqual([])
      await video.click()
      await expect.poll(() => paused(page, shot), { message: `${where}: first click plays`, timeout: 1000 }).toBe(false)
      await video.click()
      await expect.poll(() => paused(page, shot), { message: `${where}: second click pauses`, timeout: 1000 }).toBe(true)
      await video.focus()
      await page.keyboard.press('Space')
      await page.waitForTimeout(300)
      expect(await paused(page, shot), `${where}: one Space press plays`).toBe(false)
      await page.keyboard.press('Space')
      await page.waitForTimeout(300)
      expect(await paused(page, shot), `${where}: one Space press pauses`).toBe(true)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(300)
      expect(await paused(page, shot), `${where}: one Enter press plays`).toBe(false)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(300)
      expect(await paused(page, shot), `${where}: one Enter press pauses`).toBe(true)
    }
  })

  test(`r8 M24.5: on ${route} a recording that does not load shows one status line and opens the provenance`, async ({ page }) => {
    await page.route('**/*.mp4', (r) => r.fulfill({ status: 404, body: '' }))
    for (const [width, height] of VIEWPORTS) {
      const where = `${route} at ${width}x${height}`
      await page.setViewportSize({ width, height })
      await page.goto(route)
      const video = page.locator(`video[poster*="${shot}-"]`)
      const figure = video.locator('xpath=ancestor::figure')
      const status = figure.locator('[data-caption-tray] [role="status"]')
      await expect(status, where).toHaveCount(1)
      await expect(status, `${where}: empty until a failure`).toHaveText('')
      await video.scrollIntoViewIfNeeded()
      await video.click()
      await expect(status, where).toHaveText('The recording did not load. Its steps and verdicts are written out below.', { timeout: 2000 })
      expect(await figure.locator('details.vband__prov-details').evaluate((el) => (el as HTMLDetailsElement).open), where).toBe(true)
      // One line: the status shows in place of the cues, and no cue shows beside it.
      const shown = await figure.locator('[data-caption-tray]').evaluate((tray) => [...tray.children]
        .filter((el) => getComputedStyle(el).visibility === 'visible' && el.textContent).map((el) => el.textContent))
      expect(shown, where).toEqual(['The recording did not load. Its steps and verdicts are written out below.'])
    }
  })
}
