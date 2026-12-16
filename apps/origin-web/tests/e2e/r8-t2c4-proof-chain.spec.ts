import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Release 8, T2C4 (M23.1): below 641 px the /proof chain is a compact list built from the same
// trace: each event's number, action, tool, verdict and first 8 hash characters, with no
// sideways scroll from 360 to 430 px, and Event 11 marked in words and by a heavier frame, not
// by colour alone. From 641 px the drawing is back.
const trace = JSON.parse(readFileSync(new URL('../../public/proof/tr-a002.json', import.meta.url), 'utf8')) as { events: { seq: number; action: string; tool: string | null; verdict: string | null; event_hash: string }[] }
const expected = trace.events.map((e) => [`Event ${e.seq}`, e.action, e.tool || 'No tool', e.verdict || 'No verdict', e.event_hash.slice(0, 8)])

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (r) => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort())
})

test('from 360 to 430 px every event reads in the compact list with no sideways scroll; at 641 px the drawing returns', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  for (const width of [360, 375, 390, 414, 430, 640, 641]) {
    await page.setViewportSize({ width, height: 812 })
    await page.goto('/proof')
    await expect(page.locator('[data-trace-step]')).toBeVisible()
    const read = await page.evaluate(() => {
      const list = document.querySelector('.trace-list')!
      const items = [...list.querySelectorAll('li')]
      const eleven = list.querySelector<HTMLElement>('li[data-seq="11"]')!
      const mark = eleven.querySelector('.trace-list__mark')
      return {
        sideways: document.documentElement.scrollWidth - innerWidth,
        listShown: list.getClientRects().length > 0,
        svgShown: [...document.querySelectorAll('[data-diagram="trace"] svg')].filter((s) => s.getClientRects().length).length,
        stepAbove: document.querySelector('[data-trace-step]')!.getBoundingClientRect().bottom <= list.getBoundingClientRect().top,
        fields: items.map((li) => [...li.querySelectorAll('.trace-list__n, .trace-list__a, .trace-list__m > span')].map((s) => s.textContent)),
        outside: items.flatMap((li) => [li, ...li.querySelectorAll('span')]).filter((el) => { const b = el.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth }).length,
        smallest: Math.min(...items.flatMap((li) => [...li.querySelectorAll('span')]).map((s) => parseFloat(getComputedStyle(s).fontSize))),
        mark: mark && mark.getClientRects().length ? mark.textContent : null,
        marks: list.querySelectorAll('.trace-list__mark').length,
        elevenBorder: getComputedStyle(eleven).borderTopWidth,
        otherBorder: getComputedStyle(items[0]).borderTopWidth,
      }
    })
    expect(read.sideways, `${width}px page scrolls sideways`).toBeLessThanOrEqual(0)
    if (width > 640) {
      expect(read.listShown, `${width}px: list hidden`).toBe(false)
      expect(read.svgShown, `${width}px: one drawing`).toBe(1)
      continue
    }
    expect(read.listShown, `${width}px: list shown`).toBe(true)
    expect(read.svgShown, `${width}px: no drawing`).toBe(0)
    expect(read.stepAbove, `${width}px: step control above the list`).toBe(true)
    expect(read.fields, `${width}px fields`).toEqual(expected)
    expect(read.outside, `${width}px: boxes past the edge`).toBe(0)
    expect(read.smallest, `${width}px smallest text`).toBeGreaterThanOrEqual(12)
    expect(read.mark).toBe('Event 11 · turning point (scripted block in chain)')
    expect(read.marks).toBe(1)
    expect(parseFloat(read.elevenBorder)).toBeGreaterThan(parseFloat(read.otherBorder))
  }
})

test('stepping through the chain marks the current event in the phone list', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'desktop-chromium') await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/proof')
  const step = page.locator('[data-trace-step]')
  await step.click()
  await step.click()
  await expect(page.locator('.trace-list li.is-current')).toHaveAttribute('data-seq', '2')
  await expect(page.locator('[data-trace-detail]')).toContainText(`Event 2: ${trace.events[1].action}`)
  for (let i = 2; i < trace.events.length; i++) await step.click()
  await expect(step).toHaveText('Reset')
  await step.click()
  await expect(page.locator('.trace-list li.is-current')).toHaveCount(0)
})
