import { test, expect, type Page } from '@playwright/test'

// Release 8, M24.5: the recording player. With preload none, Chromium ignores a click on the
// picture until the recording has loaded, so the tray script plays it on that first click. A
// recording that does not load shows one status line and opens the provenance disclosure.
// Keys on the focused player are each browser's own handling (the same on a bare video element
// with no script); the page adds none, so a press toggles once where the browser handles the key.
const BROWSER_TOGGLES: Record<string, string[]> = { chromium: ['Space', 'Enter'], firefox: ['Space'], webkit: [] }
type Counted = HTMLVideoElement & { toggles?: number }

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
  test(`r8 M24.5: on ${route} a click on the picture plays and pauses, and a key toggles once where the browser handles it`, async ({ page, browserName }) => {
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
      await video.evaluate((el: Counted) => {
        el.toggles = 0
        for (const type of ['play', 'pause']) el.addEventListener(type, () => { el.toggles! += 1 })
      })
      const toggles = () => video.evaluate((el: Counted) => el.toggles)
      await video.click()
      await expect.poll(() => paused(page, shot), { message: `${where}: first click plays`, timeout: 1000 }).toBe(false)
      // The second click waits until the recording has played for a second: the file has loaded
      // and Firefox's own play button has faded out. Not covered: a click during loading (Chromium
      // and WebKit ignore it and the recording goes on to play) and a click across the end of
      // that 0.4 s fade (Firefox drops it).
      await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { message: `${where}: the recording has played for a second` }).toBeGreaterThanOrEqual(1)
      await video.click()
      await expect.poll(() => paused(page, shot), { message: `${where}: second click pauses`, timeout: 1000 }).toBe(true)
      let events = 2
      await expect.poll(toggles, { message: `${where}: the two clicks made one play and one pause`, timeout: 1000 }).toBe(events)
      await video.focus()
      for (const key of ['Space', 'Enter']) {
        const handled = BROWSER_TOGGLES[browserName].includes(key)
        for (const press of [1, 2]) {
          await page.keyboard.press(key)
          await page.waitForTimeout(300)
          if (handled) events += 1
          expect(await toggles(), `${where}: ${key} press ${press}, play and pause events so far`).toBe(events)
          expect(await paused(page, shot), `${where}: ${key} press ${press}`).toBe(handled ? press === 2 : true)
        }
      }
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
