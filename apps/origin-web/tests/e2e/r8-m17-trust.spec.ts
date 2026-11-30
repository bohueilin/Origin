import { test, expect, type Page, type Route } from '@playwright/test'

// Release 8, M17.8: the /trust scoreboard escapes what it writes, says plainly when the gate
// summary cannot be loaded, and the hero receipt keeps its height when the summary arrives.
// The summary is served by the test; public/trust/gates-summary.json is not edited.

const SUMMARY = {
  generated_at: '2026-11-20T10:00:00Z', commit: 'abc1234', tracked_clean: true, all_green: true, source: 'release',
  run_url: 'https://github.com/bohueilin/Origin/actions/runs/123456789',
  suites: Array.from({ length: 15 }, (_, i) => ({ name: `suite ${i + 1}`, result: 'PASS', detail: 'ok' })),
}

async function blockOthers(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort('blockedbyclient')
  })
}

const FAILURES: [string, (route: Route) => Promise<void>][] = [
  ['aborted', (route) => route.abort('failed')],
  ['500', (route) => route.fulfill({ status: 500, contentType: 'text/plain', body: 'server error' })],
  ['200 HTML', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>404</title>' })],
  ['{}', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })],
]

for (const [name, answer] of FAILURES) {
  test(`/trust: a gate summary answered ${name} gives a could-not-load line`, async ({ page }) => {
    await blockOthers(page)
    await page.route('**/trust/gates-summary.json', answer)
    await page.goto('/trust')
    const board = page.locator('#gates-scoreboard')
    await expect(board).toHaveText('The gate summary could not be loaded just now. Open /trust/gates-summary.json or run make gates-all.')
    await expect(board.getByRole('link', { name: '/trust/gates-summary.json' })).toHaveAttribute('href', '/trust/gates-summary.json')
    await expect(board).not.toContainText('renders here with JavaScript')
  })
}

test('/trust: markup in a suite name or the date is shown as text, never run', async ({ page }) => {
  await blockOthers(page)
  const hostile = {
    ...SUMMARY,
    // The page keeps the first 10 characters of the date, so the markup must fit in them.
    generated_at: '<s>x</s>-11-20T10:00:00Z',
    suites: [{ name: '<img id="inj-name" src="/x.png" onerror="window.__ran = true">', result: 'PASS', detail: 'ok' }, ...SUMMARY.suites],
  }
  await page.route('**/trust/gates-summary.json', (route) => route.fulfill({ json: hostile }))
  await page.goto('/trust')
  const board = page.locator('#gates-scoreboard')
  await expect(board.locator('tbody tr')).toHaveCount(hostile.suites.length)
  await expect(board).toContainText('<img id="inj-name"')
  expect(await page.locator('#inj-name').count()).toBe(0)
  // The date is written into the hero receipt's stamp; escaped, it reads as text.
  await expect(page.locator('[data-gate-receipt-status]')).toContainText('<s>x</s>')
  expect(await page.locator('#gates-scoreboard s, [data-gate-receipt-status] s').count()).toBe(0)
  expect(await page.evaluate(() => (window as unknown as { __ran?: boolean }).__ran)).toBeUndefined()
})

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`/trust at ${viewport.width}px: the hero receipt keeps its height when the summary arrives, and nothing shifts`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await blockOthers(page)
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number }
      w.__cls = 0
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value
      }).observe({ type: 'layout-shift', buffered: true })
    })
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    await page.route('**/trust/gates-summary.json', async (route) => { await held; await route.fulfill({ json: SUMMARY }) })
    await page.goto('/trust')
    const status = page.locator('[data-gate-receipt-status]')
    await expect(status).toContainText('Stamped in')
    const before = await status.evaluate((el) => el.getBoundingClientRect().height)
    const card = await page.locator('#gate-receipt').evaluate((el) => el.getBoundingClientRect().height)
    release()
    await expect(status).toContainText('15 of 15 suites passed')
    expect(await status.evaluate((el) => el.getBoundingClientRect().height)).toBe(before)
    expect(await page.locator('#gate-receipt').evaluate((el) => el.getBoundingClientRect().height)).toBe(card)
    if (viewport.width === 1440) expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0)
  })
}
